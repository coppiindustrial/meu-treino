import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ActionMenu, MenuGroup, MenuItem } from '../components/ActionMenu';
import { useDialogs } from '../components/Dialogs';
import { Icon } from '../components/Icon';
import { BackButton, EmptyState, LoadingScreen, TopBar } from '../components/Layout';
import { ExerciseThumb } from '../components/Media';
import { MuscleBadge } from '../components/MuscleBadge';
import { IntervalConfigButtons, intervalTotal } from '../components/Intervals';
import { LogPills } from '../components/LogPills';
import { PlannedSetRow, RepModeSheet, RestSheet, SetTypeSheet, UniChip, ViewSetRow } from '../components/SetRow';
import { SwipeRow } from '../components/SwipeRow';
import { LongPressSort } from '../components/LongPressSort';
import { useCachedLiveQuery } from '../lib/liveCache';
import { formatDuration, isCardio, logTypeName } from '../lib/cardio';
import { Sheet } from '../components/Sheet';
import { db } from '../lib/db';
import { setLabels } from '../lib/equipment';
import { exerciseOrMissing, useExercises, type ExerciseView } from '../lib/exercises';
import {
  deleteWorkout,
  duplicateWorkout,
  restoreWorkout,
  sameWorkout,
  snapshotWorkout,
  type WorkoutSnapshot,
  getActiveSession,
  lastDoneFor,
  prevSetsFor,
  itemsOf,
  editPlannedSets,
  setItemDistUnit,
  setItemLogType,
  propagatePlanned,
  removeWorkoutItem,
  reorderWorkoutItems,
  startSession,
  toggleSuperset,
  updateWorkout,
  updateWorkoutItem,
} from '../lib/repo';
import type { PlannedSet, RepMode, Workout, WorkoutItem } from '../lib/types';
import { clearAdded, useSlideNavigate, wasAdded, withTransition } from '../lib/nav';
import { duration, num } from '../lib/format';
import { workoutHistory, type WorkoutRun } from '../lib/stats';
import { TrendSummary, type TrendMetric } from '../components/TrendSummary';
import { groupSupersets, itemSummary, plannedSetCount, plannedSummary, restText } from '../lib/workout';

export { groupSupersets, plannedSummary };

// Como a rotina estava ao começar a editar (para o "Cancelar" desfazer). Sobrevive à ida ao seletor de exercícios.
const snapKey = (id: string) => `mt.edit.${id}`;
function readSnap(id: string): WorkoutSnapshot | null {
  try {
    const raw = sessionStorage.getItem(snapKey(id));
    return raw ? (JSON.parse(raw) as WorkoutSnapshot) : null;
  } catch {
    return null;
  }
}
function writeSnap(id: string, snap: WorkoutSnapshot | null): void {
  try {
    if (snap) sessionStorage.setItem(snapKey(id), JSON.stringify(snap));
    else sessionStorage.removeItem(snapKey(id));
  } catch {
    // sem armazenamento: o Cancelar só sai da edição
  }
}

const VIEW_KEY = 'mt.wkView';
function readView(): string | null {
  try {
    return localStorage.getItem(VIEW_KEY);
  } catch {
    return null;
  }
}
function saveView(v: string): void {
  try {
    localStorage.setItem(VIEW_KEY, v);
  } catch {
    // sem armazenamento: vale só nesta visita
  }
}

function repModeOf(item: WorkoutItem): RepMode {
  return item.repMode ?? (item.sets.some((s) => s.reps.includes('-')) ? 'faixa' : 'fixa');
}

/** Converte as repetições das séries ao trocar entre fixas e faixa. */
function convertReps(sets: PlannedSet[], mode: RepMode): PlannedSet[] {
  return sets.map((s) => {
    const [a, b] = s.reps.split('-').map((x) => x.trim());
    if (mode === 'fixa') return { ...s, reps: a || '10' };
    if (b) return s;
    const n = Number(a);
    return { ...s, reps: Number.isFinite(n) && n > 0 ? `${Math.max(1, n - 2)}-${n + 2}` : '8-12' };
  });
}

/** Tira um exercício da rotina e mostra "Desfazer" por alguns segundos. */
function useRemoveItem() {
  const { toast } = useDialogs();
  return async (item: WorkoutItem) => {
    const snap = await snapshotWorkout(item.workoutId);
    await removeWorkoutItem(item.id);
    toast('Exercício removido', {
      action: {
        label: 'Desfazer',
        onClick: () => {
          if (snap) void restoreWorkout(snap);
        },
      },
    });
  };
}

/** Letras que aparecem para escolher ao editar o treino. */
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];

export function WorkoutDetail() {
  const { workoutId = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const editing = params.get('editar') === '1';
  const go = useSlideNavigate();
  const { confirm, toast } = useDialogs();
  const removeItem = useRemoveItem();
  const [menuOpen, setMenuOpen] = useState(false);
  const [itemMenu, setItemMenu] = useState<string | null>(null);
  const { map } = useExercises();
  const bottomRef = useRef<HTMLDivElement>(null);

  const data = useCachedLiveQuery(`treino:${workoutId}`, async () => {
    const workout = await db.workouts.get(workoutId);
    const program = workout ? await db.programs.get(workout.programId) : undefined;
    const items = await itemsOf(workoutId);
    const runs = await workoutHistory(workoutId);
    return { workout, program, items, runs };
  }, [workoutId]);

  const [view, setView] = useState<'lista' | 'series'>(() => (readView() === 'series' ? 'series' : 'lista'));
  // A lista nova aparece subindo um pouco só depois de tocar na chave (ao abrir a tela, não).
  const [swapped, setSwapped] = useState(false);
  const pickView = (v: 'lista' | 'series') => {
    setView(v);
    saveView(v);
    setSwapped(true);
  };
  const [name, setName] = useState('');
  const [letter, setLetter] = useState('');
  // Bolinhas das letras, abertas ao tocar no quadradinho da letra.
  const [lettersOpen, setLettersOpen] = useState(false);
  useEffect(() => {
    if (data?.workout) {
      setName(data.workout.name);
      setLetter(data.workout.letter);
    }
  }, [data?.workout?.id, editing]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ao entrar na edição, guarda como a rotina estava. Fora da edição, descarta alguma foto velha
  // (ex.: app fechado no meio de uma edição), para o "Cancelar" não voltar a um estado antigo.
  useEffect(() => {
    if (!workoutId) return;
    if (!editing) return writeSnap(workoutId, null);
    if (readSnap(workoutId)) return;
    void snapshotWorkout(workoutId).then((snap) => snap && writeSnap(workoutId, snap));
  }, [editing, workoutId]);

  // A tela de editar abre no topo; ao sair dela, a tela do treino volta ao ponto onde estava.
  const backY = useRef<number | null>(null);
  const wasEditing = useRef(editing);
  useLayoutEffect(() => {
    if (wasEditing.current && !editing && backY.current !== null) window.scrollTo(0, backY.current);
    if (!editing) backY.current = null;
    wasEditing.current = editing;
  }, [editing]);

  // Depois de adicionar exercícios (volta do seletor com o aviso, ou ?novo=1), abre em edição e
  // rola até o fim para mostrar os novos.
  const [cameBack] = useState(() => wasAdded(workoutId));
  const justAdded = params.get('novo') === '1' || cameBack;
  const addHandled = useRef(false);
  useEffect(() => {
    if (!justAdded || !data || addHandled.current) return;
    addHandled.current = true;
    clearAdded();
    setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }), 250);
    const next = new URLSearchParams(params);
    next.delete('novo');
    next.set('editar', '1');
    setParams(next, { replace: true });
  }, [justAdded, data]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data) return <LoadingScreen back="/treinos" />;
  const { workout, program, items, runs } = data;
  if (!workout || workout.deleted) {
    return (
      <main className="screen no-tabs">
        <TopBar left={<BackButton to="/treinos" label="Treinos" />} />
        <EmptyState title="Treino não encontrado" action={{ label: 'Ver treinos', to: '/treinos' }} />
      </main>
    );
  }

  // A tela de editar sobe de baixo cobrindo a do treino, que fica parada e escurece atrás; ao sair, desce.
  const setEditing = (on: boolean) => {
    const next = new URLSearchParams(params);
    if (on) next.set('editar', '1');
    else next.delete('editar');
    if (on) backY.current = window.scrollY;
    withTransition(
      on ? 'up' : 'down',
      () => {
        setParams(next, { replace: true });
        if (on) window.scrollTo(0, 0);
      },
      undefined,
      () => !!document.querySelector('main[data-editing]') === on,
    );
  };

  const saveMeta = async (newLetter = letter) => {
    await updateWorkout(workout.id, {
      name: name.trim() || workout.name,
      letter: (newLetter.trim() || workout.letter).slice(0, 2).toUpperCase(),
    });
  };

  const pickLetter = (l: string) => {
    setLetter(l);
    void saveMeta(l);
    setTimeout(() => setLettersOpen(false), 180);
  };
  const shownLetter = (letter.trim() || workout.letter).toUpperCase();
  const letterChoices = LETTERS.includes(shownLetter) ? LETTERS : [...LETTERS, shownLetter];

  const finishEditing = async () => {
    (document.activeElement as HTMLElement | null)?.blur();
    await saveMeta();
    writeSnap(workout.id, null);
    setEditing(false);
  };

  const cancelEditing = async () => {
    (document.activeElement as HTMLElement | null)?.blur();
    const before = readSnap(workout.id);
    const now = await snapshotWorkout(workout.id);
    if (before && now && !sameWorkout(before, now)) {
      const ok = await confirm({
        title: 'Descartar as alterações?',
        message: 'O treino volta a ficar como estava antes de você começar a editar.',
        confirmLabel: 'Descartar',
        danger: true,
      });
      if (!ok) return;
      await restoreWorkout(before);
    }
    writeSnap(workout.id, null);
    setEditing(false);
  };

  const duplicate = async () => {
    const ok = await confirm({
      title: 'Duplicar treino?',
      message: `Uma cópia de "${workout.name}" será criada${program ? ' nesta rotina' : ''}.`,
      confirmLabel: 'Duplicar',
    });
    if (!ok) return;
    const id = await duplicateWorkout(workout.id);
    toast('Treino duplicado');
    go(`/treino/${id}`);
  };

  const start = async () => {
    const active = await getActiveSession();
    if (active && active.workoutId !== workout.id) {
      const ok = await confirm({
        title: 'Você já tem um treino em andamento',
        message: `"${active.title}" ainda não foi finalizado. Quer continuar nele?`,
        confirmLabel: 'Continuar esse treino',
      });
      if (ok) go('/sessao');
      return;
    }
    await startSession(workout.id);
    go('/sessao');
  };

  const removeWorkout = async () => {
    const ok = await confirm({
      title: `Excluir ${program ? `o treino ${workout.letter}` : workout.name}?`,
      message: 'Os exercícios montados nele serão apagados. O histórico do que você já fez continua guardado.',
      confirmLabel: 'Excluir treino',
      danger: true,
    });
    if (!ok) return;
    await deleteWorkout(workout.id);
    go(program ? `/ficha/${program.id}` : '/treinos?ver=todos', { dir: 'back', replace: true });
  };

  const menuItem = itemMenu ? items.find((x) => x.id === itemMenu) : undefined;
  const groups = groupSupersets(items);
  const inSuperset = new Set(groups.filter((g) => g.length > 1).flat().map((it) => it.id));
  const exOf = (i: number) => exerciseOrMissing(map, items[i].exerciseId);
  const setCount = plannedSetCount(items, (i) => exOf(i).logType);
  // Duração: a média das vezes em que o treino foi feito.
  const timed = runs.filter((r) => r.minutes !== null);
  const avgMinutes = timed.length ? timed.reduce((sum, r) => sum + (r.minutes ?? 0), 0) / timed.length : null;

  return (
    <main className={`screen no-tabs ${!editing && items.length > 0 ? 'with-dock' : ''}`} data-editing={editing ? '' : undefined}>
      {editing ? (
        <TopBar
          left={
            <button type="button" className="glass pill accent-text" onClick={cancelEditing}>
              Cancelar
            </button>
          }
          title="Editar treino"
          right={
            <button type="button" className="pill-primary" onClick={finishEditing}>
              Atualizar
            </button>
          }
        />
      ) : (
        /* Faixa cinza presa no topo (a mesma do treino concluído): voltar, o nome do treino e a rotina à esquerda,
           + e ⋯ à direita; embaixo, as abas Lista | Séries de fora a fora. */
        <header className="tab-head tabs-head band-head sum-head" style={items.length > 0 ? undefined : { paddingBottom: 8 }}>
          <BackButton to={program ? `/ficha/${program.id}` : '/treinos?ver=todos'} />
          <div className="sum-head-title">
            <h1>{workout.name}</h1>
            <span>
              {program ? `Treino ${workout.letter} · ${program.name}` : 'Sem rotina'}
            </span>
          </div>
          <div className="head-actions">
            <Link to={`/treino/${workout.id}/adicionar`} className="glass circle" aria-label="Adicionar exercício">
              <Icon name="plus" size={22} stroke={2.4} />
            </Link>
            <button type="button" className="glass circle" aria-label="Opções do treino" onClick={() => setMenuOpen(true)}>
              <Icon name="more" size={22} />
            </button>
          </div>
          {items.length > 0 && (
            <div className="line-tabs" role="tablist" aria-label="Ver os exercícios em">
              <button type="button" role="tab" aria-selected={view === 'lista'} className={view === 'lista' ? 'on' : ''} onClick={() => pickView('lista')}>
                Lista
              </button>
              <button type="button" role="tab" aria-selected={view === 'series'} className={view === 'series' ? 'on' : ''} onClick={() => pickView('series')}>
                Séries
              </button>
              <span className="line-tabs-bar" aria-hidden="true" style={{ transform: view === 'series' ? 'translateX(100%)' : 'none' }} />
            </div>
          )}
        </header>
      )}

      {!editing ? (
        <div className="stack">
          <WorkoutTrend runs={runs} />
          {items.length > 0 && (
            <span className="small muted routine-totals">
              <b>{items.length}</b> {items.length === 1 ? 'exercício' : 'exercícios'} · <b>{setCount}</b> {setCount === 1 ? 'série' : 'séries'}
              {avgMinutes !== null && (
                <>
                  {' '}
                  · <b>~{duration(avgMinutes)}</b>
                </>
              )}
            </span>
          )}
        </div>
      ) : (
        // Letra num quadradinho azul e o nome grande ao lado, sem caixas; tocar na letra abre as outras.
        <div>
          <div className="wk-edit-row">
            {/* Sem rotina, o treino não tem letra. */}
            {program && (
              <button type="button" className="wk-letter" aria-label={`Letra do treino: ${shownLetter}`} aria-expanded={lettersOpen} onClick={() => setLettersOpen((o) => !o)}>
                {shownLetter}
              </button>
            )}
            <input
              className="wk-name-input"
              value={name}
              placeholder="Nome do treino"
              aria-label="Nome do treino"
              enterKeyHint="done"
              onChange={(e) => setName(e.target.value)}
              onBlur={() => void saveMeta()}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            />
          </div>
          <div className={`wk-letters ${lettersOpen ? 'open' : ''}`} aria-hidden={!lettersOpen}>
            {letterChoices.map((l, i) => (
              <button key={l} type="button" style={{ '--i': i } as CSSProperties} className={l === shownLetter ? 'on' : ''} tabIndex={lettersOpen ? 0 : -1} aria-pressed={l === shownLetter} onClick={() => pickLetter(l)}>
                {l}
              </button>
            ))}
          </div>
        </div>
      )}

      {items.length === 0 && (
        <EmptyState
          title="Nenhum exercício ainda"
          text="Adicione os exercícios deste treino."
          action={editing ? undefined : { label: 'Adicionar exercício', to: `/treino/${workout.id}/adicionar` }}
        />
      )}

      {!editing ? (
        <div className="routine-rows">
          {view === 'series' ? (
            <div className={`view-cards ${swapped ? 'view-swap' : ''}`}>
              {items.map((it) => (
                <ViewCard key={it.id} item={it} workout={workout} ex={exerciseOrMissing(map, it.exerciseId)} superset={inSuperset.has(it.id)} onMenu={() => setItemMenu(it.id)} />
              ))}
            </div>
          ) : (
            /* Segurar e arrastar muda a ordem; deslizar para o lado remove. Superset: faixa roxa na linha. */
            <LongPressSort className={`tight ${swapped ? 'view-swap' : ''}`} ids={items.map((it) => it.id)} onReorder={(ids) => void reorderWorkoutItems(workout.id, ids)}>
              {(id) => {
                const it = items.find((x) => x.id === id)!;
                const ex = exerciseOrMissing(map, it.exerciseId);
                const ss = inSuperset.has(it.id);
                return (
                  <SwipeRow label="Remover" onDelete={() => removeItem(it)}>
                    <div className={`ex-row ${ss ? 'ss' : ''}`}>
                      {/* Foto e nome abrem o exercício; o ⋮ abre o mesmo menu do Editar. */}
                      <Link to={`/exercicio/${it.exerciseId}`} className="ex-row-link" draggable={false}>
                        <span className="ex-photo">
                          <ExerciseThumb exercise={ex} />
                          <MuscleBadge primary={ex.primary} secondary={ex.secondary} />
                        </span>
                        <span className="col grow" style={{ minWidth: 0 }}>
                          <span className="ex-row-name">
                            {ex.name}
                            {ss && <span className="ss-tag">Superset</span>}
                          </span>
                          <span className="small muted">
                            {itemSummary(it, ex.logType, ex.unit)}
                            {(it.logType ?? ex.logType) !== 'tiros' ? ` · descanso ${restText(it.restSeconds ?? workout.restSeconds)}` : ''}
                          </span>
                          {it.note ? <span className="chip method">{it.note}</span> : null}
                        </span>
                      </Link>
                      <button type="button" className="ex-row-more" aria-label={`Opções de ${ex.name}`} onClick={() => setItemMenu(it.id)}>
                        <Icon name="moreV" size={22} />
                      </button>
                    </div>
                  </SwipeRow>
                );
              }}
            </LongPressSort>
          )}
          {items.length > 0 && (
            <div className="dock">
              <button type="button" className="btn primary block" onClick={start}>
                <Icon name="play" /> Iniciar treino
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="stack-lg">
          {groups.map((g) => {
            const cards = g.map((it) => (
              <EditorCard
                key={it.id}
                item={it}
                index={items.indexOf(it)}
                total={items.length}
                workout={workout}
                ex={exerciseOrMissing(map, it.exerciseId)}
              />
            ));
            if (g.length === 1) return cards;
            return (
              <div key={g[0].id} className="ss-group">
                <span className="ss-label">Superset</span>
                {cards}
              </div>
            );
          })}
          <Link to={`/treino/${workout.id}/adicionar`} className="btn small primary block">
            <Icon name="plus" /> Adicionar exercício
          </Link>
        </div>
      )}
      <div ref={bottomRef} />

      {menuItem && (
        <ItemMenuSheet
          open
          onClose={() => setItemMenu(null)}
          item={menuItem}
          ex={exerciseOrMissing(map, menuItem.exerciseId)}
          workout={workout}
          index={items.indexOf(menuItem)}
          total={items.length}
        />
      )}

      <ActionMenu
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        title={workout.name}
        actions={[
          { icon: 'sort', label: 'Reordenar exercícios', hidden: items.length < 2, onClick: () => go(`/treino/${workout.id}/reordenar`) },
          { icon: 'pencil', label: 'Editar treino', onClick: () => setEditing(true) },
          { icon: 'copy', label: 'Duplicar treino', onClick: duplicate },
          { icon: 'x', label: 'Excluir treino', danger: true, onClick: removeWorkout },
        ]}
      />

    </main>
  );
}

/** Um exercício na visão "Séries" da tela do treino: foto, nome, descanso e as séries, só para ver. */
function ViewCard({ item, workout, ex, superset, onMenu }: { item: WorkoutItem; workout: Workout; ex: ExerciseView; superset: boolean; onMenu: () => void }) {
  const mode = repModeOf(item);
  const labels = setLabels(item.sets.map((s) => s.type));
  const unitLabel = ex.unit === 'placa' ? 'Placa' : ex.unit;
  const logType = item.logType ?? ex.logType;
  const distUnit = item.distUnit ?? ex.distUnit;
  const cardio = isCardio(logType);
  const lastItem = useLiveQuery(() => lastDoneFor(item.exerciseId), [item.exerciseId]);
  const prevs = prevSetsFor(item.sets, lastItem);
  return (
    <section className="view-card">
      <div className="view-head">
        <Link to={`/exercicio/${item.exerciseId}`} className="view-head-link">
          <span className="ex-avatar">
            <ExerciseThumb exercise={ex} />
          </span>
          <span className="col grow" style={{ minWidth: 0, gap: 2 }}>
            <span className="view-name">
              {ex.name}
              {superset && <span className="ss-tag">Superset</span>}
            </span>
            <span className="small muted view-sub">
              {logType === 'tiros' ? (
                itemSummary(item, ex.logType, ex.unit)
              ) : (
                <>
                  <Icon name="timer" size={14} /> Descanso {restText(item.restSeconds ?? workout.restSeconds)}
                </>
              )}
            </span>
          </span>
        </Link>
        <button type="button" className="icon-btn ghost" aria-label={`Opções de ${ex.name}`} onClick={onMenu}>
          <Icon name="more" />
        </button>
      </div>
      {item.note ? <span className="chip method">{item.note}</span> : null}
      {logType !== 'tiros' && item.sets.length > 0 && (
        <div className="sets">
          {cardio ? (
            <div className={`set-row head plan ${logType === 'tempo' ? 'c-t' : 'c-tk'}`}>
              <span style={{ textAlign: 'center' }}>Série</span>
              <span style={{ textAlign: 'center' }}>Anterior</span>
              {logType === 'tempo_km' && <span style={{ textAlign: 'center' }}>Meta {distUnit}</span>}
              <span style={{ textAlign: 'center' }}>Meta tempo</span>
            </div>
          ) : (
            <div className="set-row head plan">
              <span style={{ textAlign: 'center' }}>Série</span>
              <span style={{ textAlign: 'center' }}>Anterior</span>
              <span style={{ textAlign: 'center' }}>{unitLabel}</span>
              <span style={{ textAlign: 'center' }}>Reps</span>
            </div>
          )}
          {item.sets.map((s, i) => (
            <ViewSetRow key={i} label={labels[i]} set={s} prev={prevs[i]} unit={ex.unit} repMode={mode} logType={logType} distUnit={distUnit} />
          ))}
        </div>
      )}
    </section>
  );
}

function EditorCard({ item, index, total, workout, ex }: { item: WorkoutItem; index: number; total: number; workout: Workout; ex: ExerciseView }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [restOpen, setRestOpen] = useState(false);
  const [modeOpen, setModeOpen] = useState(false);
  const [typeIdx, setTypeIdx] = useState<number | null>(null);

  const mode = repModeOf(item);
  const labels = setLabels(item.sets.map((s) => s.type));
  const unitLabel = ex.unit === 'placa' ? 'Placa' : ex.unit;
  const save = (change: (sets: PlannedSet[]) => PlannedSet[]) => editPlannedSets(item.id, change);
  const logType = item.logType ?? ex.logType;
  const distUnit = item.distUnit ?? ex.distUnit;
  const cardio = isCardio(logType);

  // "Anterior": o que foi feito da última vez em cada série (mesma regra do treino).
  const lastItem = useLiveQuery(() => lastDoneFor(item.exerciseId), [item.exerciseId]);
  const prevs = prevSetsFor(item.sets, lastItem);

  return (
    <section className="ex-card">
      <div className="ex-head">
        <span className="ex-title">
          <span className="ex-avatar">
            <ExerciseThumb exercise={ex} />
          </span>
          <span className="ex-name">{ex.name}</span>
        </span>
        <button type="button" className="icon-btn ghost" aria-label={`Opções de ${ex.name}`} onClick={() => setMenuOpen(true)}>
          <Icon name="more" />
        </button>
      </div>
      <div className="chip-row">
        {cardio && (
            <span className="log-tag">
              {logType === 'tiros' && <Icon name="bolt" size={15} />}
              {logTypeName(logType)}
            </span>
          )}
          {logType === 'tiros' && (
            <span className="log-tag">
              <Icon name="timer" size={15} /> Total: {formatDuration(intervalTotal(item.interval))}
            </span>
          )}
        {logType !== 'tiros' && (
          <button type="button" className="rest-link" onClick={() => setRestOpen(true)}>
            <Icon name="timer" size={16} /> Descanso: {restText(item.restSeconds ?? workout.restSeconds)}
          </button>
        )}
        {!cardio && <UniChip sets={item.sets} />}
      </div>
      {logType === 'tiros' ? (
        <IntervalConfigButtons value={item.interval} onChange={(interval) => updateWorkoutItem(item.id, { interval })} />
      ) : (
        <div className="sets">
          {cardio ? (
            <div className={`set-row head plan ${logType === 'tempo' ? 'c-t' : 'c-tk'}`}>
              <span style={{ textAlign: 'center' }}>Série</span>
              <span style={{ textAlign: 'center' }}>Anterior</span>
              {logType === 'tempo_km' && <span style={{ textAlign: 'center' }}>Meta {distUnit}</span>}
              <span style={{ textAlign: 'center' }}>Meta tempo</span>
            </div>
          ) : (
            <div className="set-row head plan">
              <span style={{ textAlign: 'center' }}>Série</span>
              <span style={{ textAlign: 'center' }}>Anterior</span>
              <span style={{ textAlign: 'center' }}>{unitLabel}</span>
              <span style={{ display: 'flex', justifyContent: 'center' }}>
                <button type="button" className="unit-toggle" onClick={() => setModeOpen(true)} aria-label="Escolher repetições fixas ou faixa">
                  {mode === 'faixa' ? 'Faixa de reps' : 'Reps'}
                  <Icon name="down" size={12} stroke={2.5} />
                </button>
              </span>
            </div>
          )}
          {item.sets.map((s, i) => (
            <SwipeRow key={i} onDelete={() => save((sets) => sets.filter((_, j) => j !== i))}>
              <PlannedSetRow
                label={labels[i]}
                set={s}
                hint={i > 0 ? item.sets[i - 1] : undefined}
                prev={prevs[i]}
                unit={ex.unit}
                name={ex.name}
                repMode={mode}
                logType={logType}
                distUnit={distUnit}
                onOpenMenu={() => setTypeIdx(i)}
                onChange={(changes) => save((sets) => propagatePlanned(sets, i, changes))}
              />
            </SwipeRow>
          ))}
          <button
            type="button"
            className="btn soft small block"
            onClick={() => {
              void save((sets) => {
                const last = sets[sets.length - 1];
                const next: PlannedSet = last
                  ? { ...last, type: last.type === 'A' ? 'N' : last.type }
                  : cardio
                    ? { type: 'N', reps: '', load: null, secs: logType === 'tempo' ? 60 : null, dist: null }
                    : { type: 'N', reps: mode === 'faixa' ? '8-12' : '10', load: null };
                return [...sets, next];
              });
            }}
          >
            <Icon name="plus" /> Adicionar série
          </button>
        </div>
      )}

      <SetTypeSheet
        open={typeIdx !== null}
        onClose={() => setTypeIdx(null)}
        current={typeIdx !== null ? item.sets[typeIdx]?.type : undefined}
        subtitle={ex.name}
        uni={typeIdx !== null ? item.sets[typeIdx]?.uni : undefined}
        onPick={async (t) => {
          if (typeIdx !== null) await save((sets) => sets.map((s, i) => (i === typeIdx ? { ...s, type: t } : s)));
          setTypeIdx(null);
        }}
        onUni={cardio ? undefined : (uni) => typeIdx !== null && save((sets) => sets.map((s, i) => (i === typeIdx ? { ...s, uni } : s)))}
        onRemove={async () => {
          if (typeIdx !== null) await save((sets) => sets.filter((_, i) => i !== typeIdx));
          setTypeIdx(null);
        }}
      />
      <RestSheet
        open={restOpen}
        onClose={() => setRestOpen(false)}
        value={item.restSeconds ?? workout.restSeconds}
        onPick={async (s) => {
          await updateWorkoutItem(item.id, { restSeconds: s });
          setRestOpen(false);
        }}
      />
      <RepModeSheet
        open={modeOpen}
        onClose={() => setModeOpen(false)}
        value={mode}
        onPick={async (m) => {
          await updateWorkoutItem(item.id, { repMode: m, sets: convertReps(item.sets, m) });
          setModeOpen(false);
        }}
      />
      <ItemMenuSheet
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        item={item}
        ex={ex}
        workout={workout}
        index={index}
        total={total}
        showView
      />
    </section>
  );
}

/**
 * Menu de um exercício do treino: tipo de registro, reordenar, substituir, superset e remover.
 * O mesmo no Editar e no ⋮ da lista (lá sem "Ver exercício", porque tocar na linha já abre o exercício).
 */
function ItemMenuSheet({
  open,
  onClose,
  item,
  ex,
  workout,
  index,
  total,
  showView = false,
}: {
  open: boolean;
  onClose: () => void;
  item: WorkoutItem;
  ex: ExerciseView;
  workout: Workout;
  index: number;
  total: number;
  showView?: boolean;
}) {
  const removeItem = useRemoveItem();
  const logType = item.logType ?? ex.logType;
  const distUnit = item.distUnit ?? ex.distUnit;
  return (
    <Sheet open={open} onClose={onClose} title={ex.name}>
      <LogPills
        logType={logType}
        distUnit={distUnit}
        onType={async (t) => {
          await setItemLogType('workoutItems', item.id, item.exerciseId, t);
          // Cardio sem séries ganha uma linha para as metas (os tiros usam só a configuração).
          if (t !== 'tiros' && t !== 'carga' && item.sets.length === 0) {
            await editPlannedSets(item.id, () => [{ type: 'N', reps: '', load: null, secs: t === 'tempo' ? 60 : null, dist: null }]);
          }
        }}
        onDistUnit={(u) => setItemDistUnit('workoutItems', item.id, item.exerciseId, u)}
      />
      <MenuGroup>
        <MenuItem icon="swap" label="Substituir exercício" to={`/treino/${workout.id}/substituir/${item.id}`} />
        {total > 1 && <MenuItem icon="sort" label="Reordenar exercícios" to={`/treino/${workout.id}/reordenar`} />}
        {index < total - 1 && (
          <MenuItem
            icon="link"
            label={item.supersetNext ? 'Tirar do superset' : 'Adicionar ao superset'}
            sub={item.supersetNext ? undefined : 'Junta com o próximo exercício'}
            onClick={async () => {
              await toggleSuperset(item.id);
              onClose();
            }}
          />
        )}
        {showView && <MenuItem icon="chart" label="Ver exercício e progresso" to={`/exercicio/${item.exerciseId}`} />}
      </MenuGroup>
      <MenuGroup>
        <MenuItem
          icon="x"
          label="Remover exercício"
          danger
          onClick={() => {
            onClose();
            void removeItem(item);
          }}
        />
      </MenuGroup>
    </Sheet>
  );
}

const RUN_METRICS: (TrendMetric & { value: (r: WorkoutRun) => number | null })[] = [
  { name: 'Volume', value: (r) => r.volume || null, show: (v) => `${num(v, 0)} kg` },
  { name: 'Repetições', value: (r) => r.reps || null, show: (v) => `${num(v, 0)} reps` },
  { name: 'Séries', value: (r) => r.sets || null, show: (v) => `${num(v, 0)} ${v === 1 ? 'série' : 'séries'}` },
  { name: 'Duração', value: (r) => (r.minutes !== null ? Math.round(r.minutes) : null), show: (v) => duration(v) },
];

/** Gráfico do progresso deste treino (as vezes em que foi feito), compacto, com a escolha da métrica embaixo. */
function WorkoutTrend({ runs }: { runs: WorkoutRun[] }) {
  const [metricName, setMetricName] = useState('Volume');
  // Só as métricas com algum valor; nunca feito, todas (o gráfico aparece vazio, com "Ainda sem dados").
  const withData = RUN_METRICS.filter((m) => runs.some((r) => m.value(r) !== null));
  const metrics = withData.length ? withData : RUN_METRICS;
  const metric = metrics.find((m) => m.name === metricName) ?? metrics[0];
  const points = runs.flatMap((r) => {
    const v = metric.value(r);
    return v === null ? [] : [{ date: r.date, value: v }];
  });
  return (
    <div className="stack workout-trend" style={{ gap: 6 }}>
      <TrendSummary key={metric.name} metric={metric} points={points} compact />
      <div className="chips-scroll">
        {metrics.map((m) => (
          <button key={m.name} type="button" className={`ex-chip metric ${m === metric ? 'on' : ''}`} onClick={() => setMetricName(m.name)}>
            <span>{m.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
