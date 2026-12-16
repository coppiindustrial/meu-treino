import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useLayoutEffect, useState } from 'react';
import { Link, Navigate, useNavigationType, useParams } from 'react-router-dom';
import { useSlideNavigate } from '../lib/nav';
import { Duration } from '../components/Duration';
import { Icon } from '../components/Icon';
import { useDialogs } from '../components/Dialogs';
import { BackButton, EmptyState, LoadingScreen, TopBar } from '../components/Layout';
import { ExerciseThumb } from '../components/Media';
import { MuscleBadge } from '../components/MuscleBadge';
import { prevSetText, UniMark } from '../components/SetRow';
import { db } from '../lib/db';
import { loadText, setLabels } from '../lib/equipment';
import { exerciseOrMissing, useExercises, type ExerciseView } from '../lib/exercises';
import { num, plural, sessionMinutes, timeHM, weekDayMonth } from '../lib/format';
import { getProfile, reopenSession, sessionItemsOf, updateSession } from '../lib/repo';
import { cardioSetText, cardioTotals, distText, formatDuration, isCardio } from '../lib/cardio';
import { bestLoadsText, doneSessions, sessionRecords, summarize, type RecordHit } from '../lib/stats';
import { stickerData } from '../lib/stickers';
import { StickerSheet } from '../components/StickerSheet';
import type { Session, SessionItem } from '../lib/types';

type View = 'lista' | 'detalhado';
const LS_VIEW = 'mt.summaryView';

function readView(): View {
  try {
    return localStorage.getItem(LS_VIEW) === 'detalhado' ? 'detalhado' : 'lista';
  } catch {
    return 'lista';
  }
}

export function Summary() {
  const { sessionId = '' } = useParams();
  const go = useSlideNavigate();
  const { confirm, toast } = useDialogs();
  const { map, ready } = useExercises();
  const [view, setView] = useState<View>(readView);
  const [stickerOpen, setStickerOpen] = useState(false);

  // A troca de tela espera este conteúdo: só o treino, os exercícios e os recordes (que já vêm juntos,
  // para os selos não aparecerem depois). Os treinos de todos os dias, que só o adesivo usa, vêm à parte.
  const data = useLiveQuery(async () => {
    const session = await db.sessions.get(sessionId);
    if (!session || session.deleted) return { session: undefined };
    const items = await sessionItemsOf(sessionId);
    const records = session.status === 'done' ? await sessionRecords(session, items) : [];
    return { session, items, records };
  }, [sessionId]);
  // Para o adesivo: os treinos de cada dia (semana, mês e sequência) e a meta.
  const sticker = useLiveQuery(async () => {
    const dates = (await doneSessions()).map((s) => ({ date: s.date, title: s.title }));
    const goal = (await getProfile()).weeklyGoal;
    return { dates, goal };
  }, []);

  const [note, setNote] = useState('');
  useEffect(() => {
    setNote(data?.session?.note ?? '');
  }, [data?.session?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // A tela abre no topo quando o conteúdo chega. A volta ao topo da troca de tela acontece ainda no
  // "carregando", e a rolagem/foco que sobrava levava a tela até a anotação. Ao voltar para cá (POP),
  // fica onde estava (quem cuida disso é o Shell, em App.tsx).
  const navType = useNavigationType();
  // Os nomes e fotos dos exercícios também: sem isso, os criados por você piscavam como "Exercício removido".
  const loaded = !!data && ready;
  useLayoutEffect(() => {
    if (!loaded) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement && active !== document.body) active.blur();
    if (navType !== 'POP') window.scrollTo(0, 0);
  }, [loaded]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data || !ready) return <LoadingScreen back="/historico" />;
  const { session, items = [], records = [] } = data;
  const dates = sticker?.dates ?? [];
  const goal = sticker?.goal ?? 4;
  if (!session) {
    return (
      <main className="screen no-tabs">
        <TopBar left={<BackButton to="/historico" />} />
        <EmptyState title="Treino não encontrado" action={{ label: 'Ver histórico', to: '/historico' }} />
      </main>
    );
  }
  if (session.status === 'active') return <Navigate to="/sessao" replace />;

  const minutes = sessionMinutes(session.startedAt, session.endedAt);
  const stats = summarize(items);
  const planItems = items.filter((it) => !it.extra).length;
  const justFinished = !session.manual && !!session.endedAt && Date.now() - session.endedAt < 15 * 60 * 1000;
  // Um exercício pode bater dois recordes: o bilateral e o unilateral (carga de cada lado).
  const recordsOf = (exerciseId: string) => records.filter((r) => r.exerciseId === exerciseId);

  const pickView = (v: View) => {
    setView(v);
    try {
      localStorage.setItem(LS_VIEW, v);
    } catch {
      // sem armazenamento
    }
  };

  // Números em texto, só os que existem neste treino.
  const facts: { label: string; value: string; extra?: string }[] = [
    { label: 'Séries', value: String(stats.setsDone), extra: stats.warmupsDone > 0 ? `+${stats.warmupsDone} aq.` : undefined },
  ];
  if (stats.volume > 0) facts.push({ label: 'Volume', value: `${num(stats.volume, 0)} kg` });
  if (stats.plateVolume > 0) facts.push({ label: 'Placas', value: `${num(stats.plateVolume, 0)} ×reps` });
  if (stats.km > 0 || stats.cardioSecs > 0) {
    facts.push({ label: 'Cardio', value: [stats.cardioSecs > 0 ? formatDuration(stats.cardioSecs) : '', stats.km > 0 ? `${num(stats.km, 2)} km` : ''].filter(Boolean).join(' · ') });
  }

  // Concluído sem querer: volta o treino para o andamento (só logo depois de concluir).
  const reopen = async () => {
    const ok = await confirm({
      title: 'Reabrir o treino?',
      message: 'Ele volta para o andamento. O tempo continua contando desde o início.',
      confirmLabel: 'Reabrir treino',
      cancelLabel: 'Cancelar',
    });
    if (!ok) return;
    if (!(await reopenSession(session.id))) {
      toast('Já tem um treino em andamento. Conclua ou descarte ele antes.');
      return;
    }
    go('/sessao', { dir: 'back', replace: true });
  };

  return (
    <main className="screen no-tabs">
      {/* Faixa cinza presa no topo (como a do Progresso): voltar, o nome e a data do treino à esquerda, enviar
          e editar (só o lápis) à direita; embaixo, as abas Lista | Detalhado. O resumo fica abaixo das abas. */}
      <header className="tab-head tabs-head band-head sum-head" style={items.length > 0 ? undefined : { paddingBottom: 8 }}>
        {justFinished ? (
          <button type="button" className="glass circle" aria-label="Fechar" onClick={() => go('/', { dir: 'back', replace: true })}>
            <Icon name="x" size={20} />
          </button>
        ) : (
          <BackButton to="/historico" />
        )}
        <div className="sum-head-title">
          <h1>{session.title}</h1>
          <span>
            {weekDayMonth(session.date)}
            {session.startedAt && session.endedAt ? ` · ${timeHM(session.startedAt)}–${timeHM(session.endedAt)}` : ''}
            {session.manual ? ' · à mão' : ''}
          </span>
        </div>
        <span className="row" style={{ gap: 8 }}>
          <button type="button" className="glass circle" aria-label="Adesivo para o Instagram" onClick={() => setStickerOpen(true)}>
            <Icon name="upload" size={19} stroke={2.2} />
          </button>
          <Link to={`/dia/${session.id}`} className="glass circle" aria-label="Editar treino">
            <Icon name="pencil" size={19} stroke={2} />
          </Link>
        </span>
        {items.length > 0 && (
          <div className="line-tabs" role="tablist" aria-label="Como ver os exercícios">
            <button type="button" role="tab" aria-selected={view === 'lista'} className={view === 'lista' ? 'on' : ''} onClick={() => pickView('lista')}>
              Lista
            </button>
            <button type="button" role="tab" aria-selected={view === 'detalhado'} className={view === 'detalhado' ? 'on' : ''} onClick={() => pickView('detalhado')}>
              Detalhado
            </button>
            <span className="line-tabs-bar" aria-hidden="true" style={{ transform: view === 'detalhado' ? 'translateX(100%)' : 'none' }} />
          </div>
        )}
      </header>

      {justFinished && (
        <span className="row" style={{ gap: 6, alignItems: 'center' }}>
          <span className="sum-done">
            <span className="sum-done-icon">
              <Icon name="check" size={13} stroke={3} />
            </span>
            Treino concluído
          </span>
          <span className="small muted">·</span>
          <button type="button" className="sum-reopen" onClick={reopen}>
            Reabrir
          </button>
        </span>
      )}

      <section className="sum-stats" aria-label="Números do treino">
        <div className="sum-hero">
          <span className="sum-dur">{minutes !== null ? <Duration minutes={minutes} /> : '—'}</span>
          <span className="small">
            {stats.planExercises}/{planItems} {planItems === 1 ? 'exercício' : 'exercícios'}
            {stats.extraExercises > 0 && <span className="muted"> +{stats.extraExercises} extra</span>}
          </span>
        </div>
        <div className="sum-grid">
          {facts.map((f) => (
            <span key={f.label}>
              <span className="muted">{f.label}</span> {f.value}
              {f.extra && <span className="st-a"> {f.extra}</span>}
            </span>
          ))}
        </div>
      </section>

      {items.length > 0 && (
        <>
          {view === 'lista' ? (
            <div className="sum-rows fade-in" key="lista">
              {items.map((it) => (
                <ListRow key={it.id} it={it} ex={exerciseOrMissing(map, it.exerciseId)} session={session} records={recordsOf(it.exerciseId)} />
              ))}
            </div>
          ) : (
            <div className="sum-detail fade-in" key="detalhado">
              {items.map((it) => (
                <DetailBlock key={it.id} it={it} ex={exerciseOrMissing(map, it.exerciseId)} session={session} records={recordsOf(it.exerciseId)} />
              ))}
            </div>
          )}
        </>
      )}

      <label className="field">
        <span className="label">Como foi o treino?</span>
        <textarea
          className="textarea"
          value={note}
          placeholder="Anotação livre"
          onChange={(e) => setNote(e.target.value)}
          onBlur={() => {
            if (note !== (session.note ?? '')) void updateSession(session.id, { note: note.trim() });
          }}
        />
      </label>

      <StickerSheet
        open={stickerOpen}
        onClose={() => setStickerOpen(false)}
        data={stickerData({ title: session.title, date: session.date, minutes, volume: stats.volume, sets: stats.setsDone, km: stats.km }, dates, goal)}
      />
    </main>
  );
}

/** Séries feitas, aquecimentos e séries além das planejadas de um exercício do treino. */
function itemParts(it: SessionItem, session: Session) {
  const done = it.sets.filter((s) => s.done && s.type !== 'A');
  const warmups = it.sets.filter((s) => s.done && s.type === 'A');
  // Séries a mais só fazem sentido num treino de ficha e num exercício que veio dela: conta as
  // séries de trabalho além das planejadas (incluir um aquecimento não vira "série extra").
  const planned = it.sets.filter((s) => !s.extra).length;
  const extraSets = session.workoutId && !it.extra ? Math.max(0, done.length - planned) : 0;
  return { done, warmups, extraSets };
}

/** Selos ao lado do nome: extra, séries extras e recorde. */
function Badges({ it, extraSets, records, recordDetail = false }: { it: SessionItem; extraSets: number; records: RecordHit[]; recordDetail?: boolean }) {
  return (
    <>
      {it.extra && <span className="chip soft-accent">Extra</span>}
      {extraSets > 0 && <span className="chip neutral">+{plural(extraSets, 'série extra', 'séries extras')}</span>}
      {it.sets.some((s) => s.done && s.uni) && <span className="chip uni">Unilateral</span>}
      {recordDetail
        ? records.map((r) => (
            <span key={String(r.uni)} className="chip record-badge">
              Recorde · antes {loadText(r.previous, r.unit)}
              {r.uni ? ' cada lado' : ''}
            </span>
          ))
        : records.length > 0 && <span className="chip record-badge">Recorde</span>}
    </>
  );
}

/** Linha da lista, no mesmo visual da ficha: foto, músculos, nome e o que foi feito. */
function ListRow({ it, ex, session, records }: { it: SessionItem; ex: ExerciseView; session: Session; records: RecordHit[] }) {
  const { done, warmups, extraSets } = itemParts(it, session);
  const loads = bestLoadsText(it.sets, it.unit);
  const cardio = isCardio(it.logType);
  const totals = cardioTotals(it.sets, it.distUnit ?? 'km');
  const text =
    done.length > 0 && cardio
      ? [totals.km ? `${num(totals.km, 2)} km` : '', totals.secs ? formatDuration(totals.secs) : '', `${done.length} ${it.logType === 'tiros' ? (done.length === 1 ? 'tiro' : 'tiros') : done.length === 1 ? 'série' : 'séries'}`].filter(Boolean).join(' · ')
      : done.length > 0
        ? `${done.length} × ${[...new Set(done.map((s) => s.reps ?? 0))].join('/')}${loads ? ` · ${loads}` : ''}`
        : it.done
          ? 'Feito'
          : 'Não feito';
  const did = it.done || done.length > 0 || warmups.length > 0;
  return (
    <div className="ex-row">
      <Link to={`/exercicio/${it.exerciseId}`} className="ex-row-link">
        <span className="ex-photo" style={did ? undefined : { opacity: 0.5 }}>
          <ExerciseThumb exercise={ex} />
          <MuscleBadge primary={ex.primary} secondary={ex.secondary} />
        </span>
        <span className="col grow" style={{ gap: 2, minWidth: 0 }}>
          <span className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            <span className="ex-row-name" style={did ? undefined : { color: 'var(--muted)' }}>
              {ex.name}
            </span>
            <Badges it={it} extraSets={extraSets} records={records} />
          </span>
          <span className="small muted">{text}</span>
          {warmups.length > 0 && (
            <span className="small st-a">
              + {plural(warmups.length, 'aquecimento', 'aquecimentos')} ·{' '}
              {warmups.map((s) => (cardio ? cardioSetText(s, it.distUnit ?? 'km') : `${loadText(s.load, it.unit) || '—'} × ${s.reps ?? '—'}`)).join(', ')}
            </span>
          )}
        </span>
      </Link>
      <Icon name="next" size={18} color="var(--muted)" />
    </div>
  );
}

/** Vista detalhada: as séries feitas numa tabela limpa, com as mesmas colunas do treino. */
function DetailBlock({ it, ex, session, records }: { it: SessionItem; ex: ExerciseView; session: Session; records: RecordHit[] }) {
  const { extraSets } = itemParts(it, session);
  const logType = it.logType ?? ex.logType;
  const distUnit = it.distUnit ?? ex.distUnit;
  const cardio = isCardio(logType);
  const withDist = cardio && logType !== 'tempo';
  const labels = setLabels(it.sets.map((s) => s.type));
  const rows = it.sets.map((s, i) => ({ s, label: labels[i] })).filter((r) => r.s.done);
  const cols = cardio ? (withDist ? 'c-tk' : 'c-t') : '';
  const valueLabel = it.unit === 'placa' ? 'Placa' : it.unit;
  return (
    <section className="sum-block">
      <Link to={`/exercicio/${it.exerciseId}`} className="sum-ex-head">
        <span className="sum-ex-thumb">
          <ExerciseThumb exercise={ex} />
        </span>
        <span className="col grow" style={{ gap: 1, minWidth: 0 }}>
          <span className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            <span className="ex-row-name">{ex.name}</span>
            <Badges it={it} extraSets={extraSets} records={records} recordDetail />
          </span>
          {it.note ? <span className="tiny muted">{it.note}</span> : null}
        </span>
      </Link>
      {rows.length === 0 ? (
        <p className="small muted sum-none">{it.done ? 'Feito' : 'Não feito'}</p>
      ) : (
        <div className={`sum-table ${cols}`}>
          <div className="sum-row head">
            <span>Série</span>
            <span>Anterior</span>
            {cardio ? (
              <>
                {withDist && <span>{distUnit}</span>}
                <span>Tempo</span>
              </>
            ) : (
              <>
                <span>{valueLabel}</span>
                <span>Reps</span>
              </>
            )}
          </div>
          {rows.map(({ s, label }, i) => {
            const warm = s.type === 'A';
            const prev = prevSetText(cardio ? { secs: s.prevSecs, dist: s.prevDist } : { load: s.prevLoad, reps: s.prevReps }, it.unit, cardio ? logType : 'carga', distUnit);
            return (
              <div key={i} className={`sum-row ${warm ? 'warm' : ''}`}>
                <span className={warm ? 'st-a' : 'muted'}>
                  {label}
                  {s.uni && <UniMark />}
                </span>
                <span className="muted ellipsis">{prev}</span>
                {cardio ? (
                  <>
                    {withDist && <span>{s.dist !== null && s.dist !== undefined ? distText(s.dist, distUnit).replace(/ (km|m)$/, '') : '—'}</span>}
                    <span>{formatDuration(s.secs) || '—'}</span>
                  </>
                ) : (
                  <>
                    <span>{s.load !== null && s.load !== undefined ? num(s.load, 2) : '—'}</span>
                    <span>{s.reps ?? '—'}</span>
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
