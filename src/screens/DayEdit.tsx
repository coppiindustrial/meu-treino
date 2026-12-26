import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useSlideNavigate } from '../lib/nav';
import { useDialogs } from '../components/Dialogs';
import { DatePopover, GlassMenu } from '../components/Glass';
import { Icon } from '../components/Icon';
import { BackButton, LoadingScreen, TopBar } from '../components/Layout';
import { ExerciseThumb } from '../components/Media';
import { SetWheelSheet } from '../components/SetWheel';
import { Sheet } from '../components/Sheet';
import { isCardio } from '../lib/cardio';
import { db } from '../lib/db';
import { exerciseOrMissing, useExercises, type ExerciseView } from '../lib/exercises';
import { combineDateTime, dayMonth, duration, num, parseNum, timeHM, todayISO, weekDayMonth } from '../lib/format';
import { ExercisePicker } from './ExercisePicker';
import {
  createManualSession,
  deleteSession,
  itemsOf,
  replaceSessionItemExercise,
  sessionItemsOf,
  updateSession,
  updateSessionItem,
  type ManualSet,
  workoutTitle,
} from '../lib/repo';
import type { DoneSet, LoadUnit, PlannedSet, Program } from '../lib/types';
import { NO_PROGRAM } from '../lib/workoutList';
import { repsText } from '../lib/workout';

const OTHER = '__outro__';

/** Uma série na tela: o que foi digitado (texto) e a sugestão em cinza. */
interface SetDraft {
  load: string;
  reps: string;
  hintLoad: string;
  hintReps: string;
}

/** Um exercício da lista "Exercícios feitos". */
interface Row {
  key: string;
  ex: ExerciseView;
  unit: LoadUnit;
  summary: string;
  /** Séries como estão (planejadas, ou as do treino ao editar). */
  base: DoneSet[] | PlannedSet[];
  /** Exercício original (do treino ou do dia salvo), para desfazer a troca. */
  origId: string;
}

const textOf = (n: number | null | undefined) => (n === null || n === undefined ? '' : num(n, 2));

/** "3 × 8–12" a partir das séries planejadas. */
function plannedSummary(sets: PlannedSet[]): string {
  if (sets.length === 0) return '';
  const reps = [...new Set(sets.map((s) => s.reps).filter(Boolean))];
  return `${sets.length} × ${reps.length ? reps.map(repsText).join('/') : '—'}`;
}

/** "3 × 10/8 · 25 kg" a partir das séries feitas. */
function doneSummary(sets: DoneSet[], unit: LoadUnit): string {
  const done = sets.filter((s) => s.done && s.type !== 'A');
  if (done.length === 0) return `${sets.length} ${sets.length === 1 ? 'série' : 'séries'}`;
  const reps = [...new Set(done.map((s) => s.reps ?? 0))].join('/');
  const best = Math.max(...done.map((s) => s.load ?? 0));
  return `${done.length} × ${reps}${best > 0 ? ` · ${unit === 'placa' ? `placa ${num(best)}` : `${num(best)} ${unit}`}` : ''}`;
}

/** Cardio: "20 min" pela meta (ou pelo que foi feito). */
function cardioSummary(sets: { secs?: number | null }[]): string {
  const secs = sets.reduce((sum, s) => sum + (s.secs ?? 0), 0);
  return secs > 0 ? `${Math.round(secs / 60)} min` : 'Cardio';
}

export function DayEdit() {
  const { sessionId } = useParams();
  const [params] = useSearchParams();
  const go = useSlideNavigate();
  const { confirm, prompt, toast } = useDialogs();
  const { map } = useExercises();
  const isNew = !sessionId;

  const data = useLiveQuery(async () => {
    // Ativa, depois as prontas para usar, depois as encerradas (mais novas primeiro).
    const rank = (s: string) => (s === 'active' ? 0 : s === 'ready' ? 1 : 2);
    const programs = (await db.programs.filter((p) => !p.deleted).toArray()).sort(
      (a, b) => rank(a.status) - rank(b.status) || b.createdAt - a.createdAt,
    );
    const workouts = await db.workouts.filter((w) => !w.deleted).toArray();
    const session = sessionId ? await db.sessions.get(sessionId) : undefined;
    const items = sessionId ? await sessionItemsOf(sessionId) : [];
    // Última vez de cada treino (para o menu "Qual treino você fez?").
    const lastByWorkout: Record<string, string> = {};
    // Dias com treino feito: pontinho verde no calendário da data.
    const doneDates = new Set<string>();
    for (const s of await db.sessions.filter((x) => !x.deleted && x.status === 'done').toArray()) {
      if (s.id !== sessionId) doneDates.add(s.date);
      if (!s.workoutId) continue;
      const id = s.workoutId;
      if (!lastByWorkout[id] || s.date > lastByWorkout[id]) lastByWorkout[id] = s.date;
    }
    return { programs, workouts, session, items, lastByWorkout, doneDates };
  }, [sessionId]);

  const [date, setDate] = useState(params.get('data') ?? todayISO());
  const [workoutId, setWorkoutId] = useState<string>('');
  const [title, setTitle] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [note, setNote] = useState('');
  const [done, setDone] = useState<Record<string, boolean>>({});
  const [drafts, setDrafts] = useState<Record<string, SetDraft[]>>({});
  const [openKey, setOpenKey] = useState<string | null>(null);
  // Série aberta na roleta de carga e repetições (a mesma do treino normal).
  const [wheel, setWheel] = useState<{ key: string; index: number } | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [openPrograms, setOpenPrograms] = useState<Set<string>>(new Set());
  const [loaded, setLoaded] = useState(false);
  // Linha da data, de onde nasce o calendário de vidro (null = fechado).
  const [dateAnchor, setDateAnchor] = useState<HTMLElement | null>(null);
  // Exercícios trocados só neste dia (linha → exercício novo); vale ao salvar.
  const [swaps, setSwaps] = useState<Record<string, string>>({});
  const [exMenu, setExMenu] = useState<{ key: string; el: HTMLElement } | null>(null);
  // Lista de exercícios por cima da tela (sem sair dela e perder o que já foi preenchido).
  const [swapFor, setSwapFor] = useState<string | null>(null);
  const [layerOut, setLayerOut] = useState(false);

  // Preenche o formulário ao editar um dia existente.
  useEffect(() => {
    if (!data || loaded) return;
    if (data.session) {
      const s = data.session;
      setDate(s.date);
      setWorkoutId(s.workoutId ?? OTHER);
      setTitle(s.title);
      setStart(s.startedAt ? timeHM(s.startedAt) : '');
      setEnd(s.endedAt ? timeHM(s.endedAt) : '');
      setNote(s.note ?? '');
      setDone(Object.fromEntries(data.items.map((i) => [i.id, i.done || i.sets.some((x) => x.done)])));
    }
    // Dia novo começa sem treino escolhido: você escolhe na linha "Treino".
    setLoaded(true);
  }, [data, loaded, isNew]);

  // Para um dia novo, lista os exercícios do treino escolhido (todos marcados como feitos).
  const plannedItems = useLiveQuery(
    async () => (isNew && workoutId && workoutId !== OTHER ? itemsOf(workoutId) : []),
    [isNew, workoutId],
  );
  useEffect(() => {
    if (!isNew || !plannedItems) return;
    setDone(Object.fromEntries(plannedItems.map((i) => [i.exerciseId, true])));
    setDrafts({});
    setSwaps({});
    setOpenKey(null);
  }, [isNew, plannedItems]);

  const workoutGroups = useMemo(() => {
    if (!data) return [];
    // Os treinos sem rotina entram num cartão próprio, no fim.
    const loose: Program = { id: NO_PROGRAM, name: 'Sem rotina', status: 'ready', createdAt: 0, updatedAt: 0 };
    return [...data.programs, loose]
      .map((p) => ({ program: p, workouts: data.workouts.filter((w) => w.programId === p.id).sort((a, b) => a.position - b.position) }))
      .filter((g) => g.workouts.length > 0);
  }, [data]);

  if (!data) return <LoadingScreen back="/calendario" />;
  if (!isNew && !data.session) {
    return (
      <main className="screen no-tabs">
        <TopBar left={<BackButton />} />
        <p className="muted">Esse treino não existe mais.</p>
      </main>
    );
  }

  const startMs = start ? combineDateTime(date, start) : null;
  let endMs = end ? combineDateTime(date, end) : null;
  if (startMs && endMs && endMs <= startMs) endMs += 24 * 60 * 60 * 1000;
  const minutes = startMs && endMs ? (endMs - startMs) / 60000 : null;

  const selectedWorkout = data.workouts.find((w) => w.id === workoutId);
  const derivedTitle = workoutId === OTHER ? title.trim() || 'Outra atividade' : selectedWorkout ? workoutTitle(selectedWorkout) : title;

  const rows: Row[] = isNew
    ? (plannedItems ?? []).map((i) => {
        const ex = exerciseOrMissing(map, swaps[i.exerciseId] ?? i.exerciseId);
        return { key: i.exerciseId, ex, unit: ex.unit, summary: isCardio(ex.logType) ? cardioSummary(i.sets) : plannedSummary(i.sets), base: i.sets, origId: i.exerciseId };
      })
    : data.items.map((i) => {
        const ex = exerciseOrMissing(map, swaps[i.id] ?? i.exerciseId);
        return {
          key: i.id,
          ex,
          unit: swaps[i.id] ? ex.unit : i.unit,
          summary: isCardio(ex.logType) ? cardioSummary(i.sets) : doneSummary(i.sets, i.unit),
          base: i.sets,
          origId: i.exerciseId,
        };
      });
  const doneCount = rows.filter((r) => done[r.key]).length;
  const allDone = rows.length > 0 && doneCount === rows.length;

  /** Rascunho das séries de um exercício: o que já foi feito (ao editar) ou vazio com a sugestão. */
  const draftFor = (r: Row): SetDraft[] =>
    drafts[r.key] ??
    r.base.map((s) => {
      const doneSet = 'done' in s ? (s as DoneSet) : null;
      const filled = !!doneSet?.done;
      return {
        load: filled ? textOf(doneSet!.load) : '',
        reps: filled ? textOf(doneSet!.reps) : '',
        hintLoad: textOf(doneSet ? doneSet.load ?? doneSet.prevLoad : (s as PlannedSet).load),
        hintReps: doneSet ? textOf(doneSet.prevReps) || repsText(doneSet.target ?? '') : repsText((s as PlannedSet).reps ?? ''),
      };
    });

  const addSetRow = (r: Row) => {
    const cur = draftFor(r);
    const last = cur[cur.length - 1];
    setDrafts((all) => ({ ...all, [r.key]: [...cur, { load: '', reps: '', hintLoad: last?.load || last?.hintLoad || '', hintReps: last?.reps || last?.hintReps || '' }] }));
  };
  // A roleta guarda carga e repetições juntas; anotar uma série marca o exercício como feito.
  const saveWheel = (r: Row, index: number, load: number | null, reps: number | null) => {
    const next = draftFor(r).map((d, i) => (i === index ? { ...d, load: textOf(load), reps: textOf(reps) } : d));
    setDrafts((all) => ({ ...all, [r.key]: next }));
    if (load !== null || reps !== null) setDone((d) => ({ ...d, [r.key]: true }));
  };
  /** Troca o exercício da linha (só neste dia). Se o novo anota de outro jeito, as séries anotadas saem. */
  const swapRow = (r: Row, exerciseId: string) => {
    const next = exerciseOrMissing(map, exerciseId);
    setSwaps((all) => {
      const copy = { ...all };
      if (exerciseId === r.origId) delete copy[r.key];
      else copy[r.key] = exerciseId;
      return copy;
    });
    if (next.logType !== r.ex.logType) {
      setDrafts((all) => {
        const copy = { ...all };
        delete copy[r.key];
        return copy;
      });
      if (openKey === r.key) setOpenKey(null);
    }
    toast(exerciseId === r.origId ? `Voltou para ${next.name}` : `Trocado por ${next.name}`);
  };
  const closeLayer = () => {
    setLayerOut(true);
    setTimeout(() => {
      setSwapFor(null);
      setLayerOut(false);
    }, 280);
  };
  const typedOf = (r: Row): ManualSet[] => draftFor(r).map((d) => ({ load: parseNum(d.load), reps: parseNum(d.reps) }));

  const save = async () => {
    if (isNew && !workoutId) {
      toast('Escolha o treino');
      openPicker();
      return;
    }
    if (isNew) {
      const doneIds = Object.entries(done)
        .filter(([, v]) => v)
        .map(([k]) => k);
      const setsByExercise: Record<string, ManualSet[]> = {};
      for (const r of rows) if (drafts[r.key]) setsByExercise[r.key] = typedOf(r);
      await createManualSession({
        date,
        workoutId: workoutId && workoutId !== OTHER ? workoutId : null,
        title: derivedTitle,
        startedAt: startMs,
        endedAt: endMs,
        note: note.trim(),
        doneExerciseIds: doneIds,
        setsByExercise,
        swaps,
      });
      toast('Treino adicionado');
      go(-1);
      return;
    }
    const s = data.session!;
    await updateSession(s.id, {
      date,
      title: title.trim() || s.title,
      startedAt: startMs,
      endedAt: endMs,
      note: note.trim(),
    });
    for (const orig of data.items) {
      const r = rows.find((x) => x.key === orig.id)!;
      // Trocado: grava o exercício novo (mantendo as séries feitas quando anota do mesmo jeito) e segue com ele.
      let it = orig;
      if (swaps[orig.id] && swaps[orig.id] !== orig.exerciseId) {
        await replaceSessionItemExercise(orig.id, swaps[orig.id], true);
        it = (await db.sessionItems.get(orig.id)) ?? orig;
      }
      const wasDone = it.done || it.sets.some((x) => x.done);
      const changes: { done?: boolean; sets?: DoneSet[] } = {};
      if (drafts[it.id]) {
        // Séries anotadas: preenchidas viram feitas; as vazias ficam como não feitas.
        changes.sets = typedOf(r).map((t, i) => {
          const old = it.sets[i];
          const filled = t.load !== null || t.reps !== null;
          return old
            ? { ...old, load: filled ? t.load : old.load, reps: filled ? t.reps : null, done: filled }
            : { type: 'N' as const, load: t.load, reps: t.reps, done: filled, extra: true };
        });
      }
      if (done[it.id] !== undefined && done[it.id] !== wasDone) changes.done = done[it.id];
      if (changes.sets || changes.done !== undefined) await updateSessionItem(it.id, changes);
    }
    toast('Treino atualizado');
    go(-1);
  };

  const remove = async () => {
    if (!data.session) return;
    const ok = await confirm({
      title: 'Apagar este treino?',
      message: 'Ele sai do calendário e do histórico.',
      confirmLabel: 'Apagar',
      danger: true,
    });
    if (!ok) return;
    await deleteSession(data.session.id);
    go('/calendario', { dir: 'back', replace: true });
  };

  const openPicker = () => {
    const current = data.workouts.find((w) => w.id === workoutId)?.programId ?? data.programs.find((p) => p.status === 'active')?.id;
    setOpenPrograms(new Set(current ? [current] : []));
    setPickerOpen(true);
  };

  const unitHead = (u: LoadUnit) => (u === 'placa' ? 'Placa' : u);

  const wheelRow = wheel ? rows.find((r) => r.key === wheel.key) : undefined;
  const wheelSet = wheelRow && wheel ? draftFor(wheelRow)[wheel.index] : undefined;

  return (
    <main className="screen no-tabs day-edit">
      {/* Ilha de vidro solta no topo, como a do calendário: X, título e Salvar; data e treino viram os
          dois botões (ao editar um dia, o segundo é o nome, que abre a janela para renomear). */}
      <header className="day-top">
        <div className="glass-island">
          <div className="island-row">
            <button type="button" className="glass circle" aria-label="Cancelar" onClick={() => go(-1)}>
              <Icon name="x" size={20} />
            </button>
            <h1 className="island-title">{isNew ? 'Adicionar treino' : 'Editar treino'}</h1>
            <button type="button" className="pill-primary" onClick={save}>
              Salvar
            </button>
          </div>
          {/* O calendário da data abre da largura da faixa toda (não só da metade tocada). */}
          <div className="island-seg">
            <button type="button" className="island-seg-btn" aria-label="Data" aria-expanded={!!dateAnchor} onClick={(e) => setDateAnchor(e.currentTarget.parentElement)}>
              <Icon name="calendar" size={15} color="var(--muted)" />
              <span>{weekDayMonth(date)}</span>
              <Icon name="next" size={12} stroke={2.6} color="var(--muted)" />
            </button>
            {isNew ? (
              <button type="button" className={`island-seg-btn ${pickerOpen ? 'open' : ''}`} aria-label="Treino" aria-expanded={pickerOpen} onClick={openPicker}>
                {workoutId === OTHER ? (
                  <span className="form-tag other">
                    <Icon name="heart" size={12} />
                  </span>
                ) : (
                  selectedWorkout?.programId && <span className="form-tag">{selectedWorkout.letter}</span>
                )}
                <span style={workoutId ? undefined : { color: 'var(--accent)' }}>
                  {workoutId === OTHER ? 'Outra atividade' : selectedWorkout?.name || derivedTitle || 'Escolher treino'}
                </span>
                <span className="caret">
                  <Icon name="down" size={12} stroke={2.6} color="var(--muted)" />
                </span>
              </button>
            ) : (
              <button
                type="button"
                className="island-seg-btn"
                aria-label="Nome do treino"
                onClick={async () => {
                  const name = await prompt({ title: 'Nome do treino', initial: title, placeholder: 'Ex.: Peito e tríceps', confirmLabel: 'Salvar' });
                  if (name !== null && name.trim()) setTitle(name.trim());
                }}
              >
                <Icon name="pencil" size={14} color="var(--muted)" />
                <span>{title || 'Sem nome'}</span>
              </button>
            )}
          </div>
        </div>
      </header>
      <DatePopover open={!!dateAnchor} anchor={dateAnchor} onClose={() => setDateAnchor(null)} value={date} onChange={setDate} max={todayISO()} marked={data.doneDates} />

      {/* Horário (e o nome da atividade, em "Outra atividade") em linhas soltas no preto, logo abaixo da ilha. */}
      <div className="form-group day-fields">
        {isNew && workoutId === OTHER && (
          <label className="form-row">
            <span className="form-key">Qual atividade?</span>
            <input className="form-input" value={title} placeholder="Corrida na esteira" onChange={(e) => setTitle(e.target.value)} />
          </label>
        )}
        <div className="form-row">
          <span className="form-key">Horário</span>
          {/* "Início"/"Fim" em cinza quando vazio (o iPhone deixa o campo de hora em branco); o relógio do sistema abre por cima. */}
          <label className={`form-time ${start ? '' : 'empty'}`}>
            {start || 'Início'}
            <input className="form-overlay" type="time" value={start} aria-label="Início" onChange={(e) => setStart(e.target.value)} />
          </label>
          <span className="muted">–</span>
          <label className={`form-time ${end ? '' : 'empty'}`}>
            {end || 'Fim'}
            <input className="form-overlay" type="time" value={end} aria-label="Fim" onChange={(e) => setEnd(e.target.value)} />
          </label>
          {minutes !== null && <span className="small muted form-dur">{duration(minutes)}</span>}
        </div>
      </div>

      {rows.length > 0 && (
        <section className="day-section">
          <div className="day-section-head">
            <span>
              Exercícios feitos · {doneCount} de {rows.length}
            </span>
            <button type="button" onClick={() => setDone(Object.fromEntries(rows.map((r) => [r.key, !allDone])))}>
              {allDone ? 'Desmarcar todos' : 'Marcar todos'}
            </button>
          </div>
          {/* Cada exercício numa linha fina: o chevron abre as séries deslizando, o círculo marca como feito. */}
          <div className="done-list">
            {rows.map((r) => {
              const cardio = isCardio(r.ex.logType);
              const open = openKey === r.key;
              return (
                <div key={r.key} className="done-ex">
                  <div className="done-ex-row">
                    {/* Tocar no exercício abre o menu de vidro com "Substituir exercício". */}
                    <button
                      type="button"
                      className="done-ex-main"
                      aria-expanded={exMenu?.key === r.key}
                      aria-label={`Opções de ${r.ex.name}`}
                      onClick={(e) => setExMenu({ key: r.key, el: e.currentTarget })}
                    >
                      <span className="done-ex-thumb">
                        <ExerciseThumb exercise={r.ex} />
                      </span>
                      <span className="col grow done-ex-text">
                        <span className="ellipsis done-ex-name">{r.ex.name}</span>
                        <span className="done-ex-sub">
                          {r.ex.id !== r.origId && <span className="done-ex-swapped">Trocado</span>}
                          {r.summary}
                        </span>
                      </span>
                    </button>
                    {cardio ? (
                      <span className="done-ex-gap" />
                    ) : (
                      <button
                        type="button"
                        className={`done-ex-chev ${open ? 'open' : ''}`}
                        aria-expanded={open}
                        aria-label={`${open ? 'Fechar' : isNew ? 'Anotar' : 'Ver'} as séries de ${r.ex.name}`}
                        onClick={() => setOpenKey(open ? null : r.key)}
                      >
                        <Icon name="down" size={18} stroke={2.4} />
                      </button>
                    )}
                    <button
                      type="button"
                      className={`done-check ${done[r.key] ? 'on' : ''}`}
                      aria-pressed={!!done[r.key]}
                      aria-label={done[r.key] ? `Desmarcar ${r.ex.name}` : `Marcar ${r.ex.name} como feito`}
                      onClick={() => setDone((d) => ({ ...d, [r.key]: !d[r.key] }))}
                    >
                      <Icon name="check" size={15} stroke={3.2} />
                    </button>
                  </div>
                  {/* Fechadas continuam na tela (altura zero) para abrir e fechar deslizando; "inert" tira do toque. */}
                  {!cardio && (
                    <div className={`done-sets-wrap ${open ? 'open' : ''}`} inert={!open}>
                      <div>
                        <div className="done-sets">
                          <span className="done-sets-head">Série</span>
                          <span className="done-sets-head">{unitHead(r.unit)}</span>
                          <span className="done-sets-head">Reps</span>
                          {draftFor(r).map((d, i) => (
                            <div key={i} className="done-sets-line">
                              <span className="done-sets-num">{i + 1}</span>
                              {/* Carga e repetições abrem a roleta, como no treino normal. */}
                              <button
                                type="button"
                                className={`done-sets-input${d.load ? '' : ' blank'}`}
                                aria-label={`${unitHead(r.unit)} da série ${i + 1}`}
                                onClick={() => setWheel({ key: r.key, index: i })}
                              >
                                {d.load || d.hintLoad}
                              </button>
                              <button
                                type="button"
                                className={`done-sets-input${d.reps ? '' : ' blank'}`}
                                aria-label={`Repetições da série ${i + 1}`}
                                onClick={() => setWheel({ key: r.key, index: i })}
                              >
                                {d.reps || d.hintReps}
                              </button>
                            </div>
                          ))}
                          <button type="button" className="done-sets-add" onClick={() => addSetRow(r)}>
                            + Adicionar série
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <span className="tiny muted day-hint">
            {isNew
              ? 'Toque no exercício para trocar e na setinha para anotar as cargas (opcional: só entram as séries que você preencher).'
              : 'Toque no exercício para trocar. Séries vazias ficam como não feitas.'}
          </span>
        </section>
      )}

      <label className="field day-note">
        <span className="label">Observação</span>
        <textarea className="textarea" value={note} placeholder="Como foi o treino?" onChange={(e) => setNote(e.target.value)} />
      </label>

      {!isNew && (
        <button type="button" className="text-danger-btn" onClick={remove}>
          Apagar este treino
        </button>
      )}

      {(() => {
        const r = rows.find((x) => x.key === exMenu?.key);
        const swapped = r && r.ex.id !== r.origId;
        return (
          <GlassMenu
            open={!!exMenu && !!r}
            anchor={exMenu?.el ?? null}
            onClose={() => setExMenu(null)}
            align="left"
            width={290}
            label={r?.ex.name}
            options={[
              { key: 'swap', icon: 'swap', label: 'Substituir exercício', sub: 'Só neste dia', onSelect: () => r && setSwapFor(r.key) },
              ...(swapped
                ? [{ key: 'undo', icon: 'back' as const, label: `Voltar para ${exerciseOrMissing(map, r.origId).name}`, onSelect: () => swapRow(r, r.origId) }]
                : []),
            ]}
          />
        );
      })()}
      {swapFor &&
        (() => {
          const r = rows.find((x) => x.key === swapFor);
          if (!r) return null;
          return (
            <div className={`pick-layer ${layerOut ? 'out' : ''}`}>
              <ExercisePicker
                mode="pick"
                pick={{
                  currentId: r.ex.id,
                  note: 'Só muda este dia; a rotina continua igual.',
                  onPick: (id) => {
                    swapRow(r, id);
                    closeLayer();
                  },
                  onClose: closeLayer,
                }}
              />
            </div>
          );
        })()}

      <Sheet open={pickerOpen} onClose={() => setPickerOpen(false)} title="Qual treino você fez?">
        {/* Cada rotina num cartão: a do treino escolhido (ou a ativa) vem aberta, as outras abrem deslizando no chevron. */}
        <div className="pick-list">
          {workoutGroups.map(({ program, workouts }) => {
            const open = openPrograms.has(program.id);
            return (
              <div key={program.id} className="pick-card">
                <button
                  type="button"
                  className={`pick-head ${open ? 'open' : ''}`}
                  aria-expanded={open}
                  onClick={() =>
                    setOpenPrograms((cur) => {
                      const next = new Set(cur);
                      if (open) next.delete(program.id);
                      else next.add(program.id);
                      return next;
                    })
                  }
                >
                  <span className="col grow" style={{ gap: 2, minWidth: 0 }}>
                    <span className="row" style={{ gap: 8 }}>
                      <span className="ellipsis pick-name">{program.name}</span>
                      {program.status === 'active' && <span className="chip soft-accent">ativa</span>}
                    </span>
                    <span className="pick-sub">
                      {workouts.length} {workouts.length === 1 ? 'treino' : 'treinos'}
                      {!program.id ? '' : program.status === 'ready' ? ' · pronta' : program.status === 'active' ? '' : ' · encerrada'}
                    </span>
                  </span>
                  <span className="pick-chev">
                    <Icon name="down" size={18} stroke={2.4} />
                  </span>
                </button>
                {/* Fechada continua na tela (altura zero) para poder abrir e fechar animada; "inert" tira do toque e do leitor de tela. */}
                <div className={`pick-body ${open ? 'open' : ''}`} inert={!open}>
                  <div>
                    {workouts.map((w) => {
                      const on = workoutId === w.id;
                      return (
                        <button
                          key={w.id}
                          type="button"
                          className={`pick-row ${on ? 'on' : ''}`}
                          aria-pressed={on}
                          onClick={() => {
                            setWorkoutId(w.id);
                            setPickerOpen(false);
                          }}
                        >
                          <span className="pick-tile">{w.programId ? w.letter : <Icon name="dumbbell" size={16} />}</span>
                          <span className="pick-text">
                            <span className="col grow" style={{ gap: 2, minWidth: 0 }}>
                              <span className="ellipsis pick-title">{w.name}</span>
                              <span className="pick-sub">{data.lastByWorkout[w.id] ? `Feito em ${dayMonth(data.lastByWorkout[w.id])}` : 'Ainda não feito'}</span>
                            </span>
                            {on && <Icon name="check" size={20} stroke={2.8} color="var(--accent)" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })}
          <button
            type="button"
            className={`pick-card pick-row pick-other ${workoutId === OTHER ? 'on' : ''}`}
            aria-pressed={workoutId === OTHER}
            onClick={() => {
              setWorkoutId(OTHER);
              setPickerOpen(false);
            }}
          >
            <span className="pick-tile">
              <Icon name="heart" size={18} />
            </span>
            <span className="pick-text">
              <span className="col grow" style={{ gap: 2, minWidth: 0 }}>
                <span className="pick-title">Outra atividade</span>
                <span className="pick-sub">Cardio, aula ou esporte</span>
              </span>
              {workoutId === OTHER && <Icon name="check" size={20} stroke={2.8} color="var(--accent)" />}
            </span>
          </button>
        </div>
      </Sheet>
      {wheelRow && wheelSet && wheel && (
        <SetWheelSheet
          onClose={() => setWheel(null)}
          title={wheelRow.ex.name}
          subtitle={`Série ${wheel.index + 1}`}
          unit={wheelRow.unit}
          load={parseNum(wheelSet.load)}
          loadStart={parseNum(wheelSet.hintLoad)}
          reps={[parseNum(wheelSet.reps) ?? (Number(/\d+/.exec(wheelSet.hintReps)?.[0]) || 10)]}
          range={false}
          canClear={!!(wheelSet.load || wheelSet.reps)}
          onSave={(load, [reps]) => saveWheel(wheelRow, wheel.index, load, reps ?? null)}
          onClear={() => saveWheel(wheelRow, wheel.index, null, null)}
        />
      )}
    </main>
  );
}
