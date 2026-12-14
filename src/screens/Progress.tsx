import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { hasLow, LOW_COLOR, TrendChart } from '../components/Charts';
import { Icon } from '../components/Icon';
import { EmptyState } from '../components/Layout';
import { db } from '../lib/db';
import { loadText } from '../lib/equipment';
import { ExerciseThumb } from '../components/Media';
import { Sheet } from '../components/Sheet';
import { exerciseOrMissing, normalize, useExercises, type ExerciseView } from '../lib/exercises';
import { muscleName } from '../lib/muscles';
import { addDays, dayMonth, num, shortDate, todayISO } from '../lib/format';
import { cardioTotals, formatDuration, isCardio } from '../lib/cardio';
import { exerciseHistory, lightestLoad, workSets, type HistoryPoint } from '../lib/stats';
import { UniMark } from '../components/SetRow';
import { historyInMode, setsSummary, UniSeg } from './ExerciseDetail';
import { BodyPanel } from './Body';
import { PERIODS } from '../lib/periods';

type ProgressTab = 'cargas' | 'corpo';

/**
 * Aba Progresso: Cargas e Corpo numa tela só. O título e o seletor ficam parados e as duas partes
 * ficam montadas (com os dados já carregados); trocar só desliza o conteúdo. Antes eram duas telas
 * e cada troca remontava tudo do zero: o topo sumia enquanto os dados carregavam ("pisca e volta").
 */
export function Progress() {
  const [params, setParams] = useSearchParams();
  const tab: ProgressTab = params.get('aba') === 'corpo' ? 'corpo' : 'cargas';
  // Direção da entrada do conteúdo: vazio na primeira abertura (sem animação).
  const [enter, setEnter] = useState('');

  const pick = (next: ProgressTab) => {
    if (next === tab) return;
    setEnter(next === 'corpo' ? 'from-right' : 'from-left');
    const p = new URLSearchParams(params);
    if (next === 'corpo') p.set('aba', 'corpo');
    else p.delete('aba');
    setParams(p, { replace: true });
    window.scrollTo(0, 0);
  };

  return (
    <main className="screen tight">
      <header className="tab-head">
        <h1 className="h1">Progresso</h1>
        {tab === 'corpo' && (
          <Link to="/progresso/medidas/nova" className="glass circle" aria-label="Registrar medidas">
            <Icon name="plus" size={22} stroke={2.4} />
          </Link>
        )}
      </header>
      {/* Lente de vidro que desliza e incha de leve ao trocar (como a do menu de baixo). */}
      <div className={`seg sliding seg-glass${enter ? (tab === 'corpo' ? ' swell-b' : ' swell-a') : ''}`} role="tablist" aria-label="Progresso">
        <span className="seg-bubble" aria-hidden="true" style={{ transform: tab === 'corpo' ? 'translateX(calc(100% + 4px))' : 'none' }} />
        <button type="button" role="tab" aria-selected={tab === 'cargas'} className={tab === 'cargas' ? 'on' : ''} onClick={() => pick('cargas')}>
          Cargas
        </button>
        <button type="button" role="tab" aria-selected={tab === 'corpo'} className={tab === 'corpo' ? 'on' : ''} onClick={() => pick('corpo')}>
          Corpo
        </button>
      </div>
      <div className={`seg-panel ${tab === 'cargas' ? enter : ''}`} hidden={tab !== 'cargas'}>
        <LoadsPanel />
      </div>
      <div className={`seg-panel ${tab === 'corpo' ? enter : ''}`} hidden={tab !== 'corpo'}>
        <BodyPanel />
      </div>
    </main>
  );
}

/**
 * O que a aba Cargas mostrou por último. Ao voltar de outra tela (ex.: o resumo de um treino do histórico)
 * ela abre no mesmo exercício e período, já com os dados, em vez de montar tudo de novo e piscar.
 */
const loadsMemo: {
  chosen: string | null;
  period: string;
  used?: { ids: string[]; last: Record<string, string> };
  history: Map<string, HistoryPoint[]>;
} = { chosen: null, period: '3M', history: new Map() };

function LoadsPanel() {
  const { map, ready } = useExercises();
  const [chosen, setChosenState] = useState<string | null>(loadsMemo.chosen);
  const [period, setPeriodState] = useState(loadsMemo.period);
  const setChosen = (id: string | null) => {
    loadsMemo.chosen = id;
    setChosenState(id);
  };
  const setPeriod = (p: string) => {
    loadsMemo.period = p;
    setPeriodState(p);
  };
  const [picked, setPicked] = useState<number | null>(null);
  const [uniChosen, setUniChosen] = useState<boolean | null>(null);

  // Exercícios já feitos (do mais recente para o mais antigo) e a data do último treino de cada um.
  const used = useLiveQuery(async () => {
    const sessions = await db.sessions.filter((s) => !s.deleted && s.status === 'done').toArray();
    const dates = new Map(sessions.map((s) => [s.id, s.date]));
    const items = await db.sessionItems.filter((i) => !i.deleted && dates.has(i.sessionId) && i.sets.some((x) => x.done)).toArray();
    const last: Record<string, string> = {};
    for (const it of items) {
      const d = dates.get(it.sessionId)!;
      if (!last[it.exerciseId] || d > last[it.exerciseId]) last[it.exerciseId] = d;
    }
    const ids = Object.entries(last)
      .sort((a, b) => (a[1] < b[1] ? 1 : -1))
      .map(([id]) => id);
    return { ids, last };
  }, [], loadsMemo.used);
  if (used) loadsMemo.used = used;

  const selected = chosen ?? used?.ids[0] ?? null;
  const history = useLiveQuery(async () => (selected ? exerciseHistory(selected) : []), [selected], selected ? loadsMemo.history.get(selected) : []);
  if (selected && history) loadsMemo.history.set(selected, history);

  // Só na primeira vez: a troca de tela espera os dados (data-loading) em vez de mostrar a tela vazia.
  if (!used || !ready || history === undefined) return <div data-loading="" />;

  const ex = selected ? exerciseOrMissing(map, selected) : null;
  const cardio = ex ? isCardio(ex.logType) : false;
  const range = PERIODS.find((p) => p.id === period) ?? PERIODS[1];
  const cutoff = range.days ? addDays(todayISO(), -range.days) : '';
  // Carga: maior carga de cada treino (na unidade do exercício) e a série mais leve. Cardio: tempo total de cada treino.
  const valueOf = (p: HistoryPoint): number | null =>
    cardio ? cardioTotals(p.sets, p.distUnit).secs || null : ex && p.unit === ex.unit && !isCardio(p.logType) ? p.best : null;
  const show = (v: number) => (cardio ? formatDuration(v) : ex ? loadText(v, ex.unit) : '');
  // Unilateral e bilateral em gráficos separados (a carga unilateral é de cada lado).
  const mode = cardio ? { both: false, uni: false, shown: history ?? [] } : historyInMode((history ?? []).filter((p) => !!ex && p.unit === ex.unit && !isCardio(p.logType)), uniChosen);
  const shownBy = new Map(mode.shown.map((p) => [p.itemId, p]));
  const points = mode.shown
    .filter((p) => p.date >= cutoff)
    .map((p) => ({ date: p.date, value: valueOf(p), low: cardio ? null : lightestLoad(p.sets, p.uni) }))
    .filter((p): p is { date: string; value: number; low: number | null } => p.value !== null);
  const best = points.reduce<number | null>((m, p) => (m === null || p.value > m ? p.value : m), null);
  const sel = picked === null ? points.length - 1 : Math.min(picked, points.length - 1);
  const change = points.length > 1 ? points[points.length - 1].value - points[0].value : null;
  const recent = [...(history ?? [])].reverse().slice(0, 4);
  const band = !cardio && hasLow(points);
  const lowSel = points[sel]?.low ?? null;
  // Posição de cada treino no histórico (para comparar com o treino anterior).
  const order = new Map((history ?? []).map((p, i) => [p.itemId, i]));

  return (
    <>
      {used.ids.length === 0 || !ex ? (
        <EmptyState title="Ainda sem registros" text="Finalize seu primeiro treino para ver a evolução das cargas aqui." />
      ) : (
        <>
          <div className="row between" style={{ gap: 8 }}>
            <ExerciseChooser
              ex={ex}
              used={used.ids.map((id) => exerciseOrMissing(map, id))}
              last={used.last}
              onPick={(id) => {
                setChosen(id);
                setUniChosen(null);
                setPicked(null);
              }}
            />
            <Link to={`/exercicio/${ex.id}`} className="small accent-text" style={{ fontWeight: 600, flex: 'none' }}>
              Ver exercício
            </Link>
          </div>
          {mode.both && (
            <UniSeg
              uni={mode.uni}
              onChange={(v) => {
                setUniChosen(v);
                setPicked(null);
              }}
            />
          )}

          <div className="col" style={{ gap: 2 }}>
            <span className="small muted">{cardio ? 'Maior tempo no período' : mode.uni ? 'Maior carga no período · cada lado' : 'Maior carga no período'}</span>
            <span className="display" style={{ fontSize: 40 }}>
              {best !== null ? show(best) : '—'}
            </span>
            {change !== null && (
              <span className="small" style={{ color: change > 0 ? 'var(--success)' : 'var(--text-2)', fontWeight: 700 }}>
                {change > 0 ? `↑ +${show(change)}` : change < 0 ? `↓ −${show(-change)}` : '='} {range.text}
              </span>
            )}
          </div>

          <div className="period-tabs" role="tablist" aria-label="Período">
            {PERIODS.map((p) => (
              <button
                type="button"
                key={p.id}
                role="tab"
                className={period === p.id ? 'on' : ''}
                aria-selected={period === p.id}
                onClick={() => {
                  setPeriod(p.id);
                  setPicked(null);
                }}
              >
                {p.id}
              </button>
            ))}
          </div>

          {points.length > 0 ? (
            <>
              {band && (
                <div className="chart-legend" aria-hidden="true">
                  <span>
                    <i className="lg-line" />
                    Maior carga
                  </span>
                  <span>
                    <i className="lg-dash" style={{ borderColor: LOW_COLOR }} />
                    Série mais leve
                  </span>
                </div>
              )}
              <TrendChart
                points={points}
                selected={sel}
                onSelect={setPicked}
                axis={(v) => (cardio ? formatDuration(Math.max(0, Math.round(v))) || '0:00' : num(v, 1))}
                unit={cardio ? 60 : 0}
              />
              {points[sel] && (
                <span className="small muted" style={{ textAlign: 'center' }}>
                  {shortDate(points[sel].date)}:{' '}
                  {lowSel !== null && lowSel < points[sel].value ? (
                    <>
                      de <b style={{ color: 'var(--text)' }}>{ex.unit === 'placa' ? show(lowSel) : num(lowSel, 2)}</b> a <b style={{ color: 'var(--text)' }}>{show(points[sel].value)}</b>
                    </>
                  ) : (
                    <b style={{ color: 'var(--text)' }}>{show(points[sel].value)}</b>
                  )}
                </span>
              )}
            </>
          ) : (
            <p className="small muted" style={{ padding: '24px 0', textAlign: 'center' }}>
              Sem treinos neste período.
            </p>
          )}

          <section className="stack" style={{ gap: 0 }}>
            <h2 className="h2" style={{ marginBottom: 4 }}>
              Histórico{!cardio && <span className="hist-unit"> · {ex.unit} × repetições</span>}
            </h2>
            {recent.map((p) => (
              <Link key={p.itemId} to={`/sessao/${p.sessionId}/resumo`} className="progress-hist-row">
                <span className="small muted hist-date">{dayMonth(p.date)}</span>
                <HistSets p={p} prev={(history ?? [])[(order.get(p.itemId) ?? 0) - 1]} unit={ex.unit} cardio={cardio} />
                {best !== null && shownBy.has(p.itemId) && valueOf(shownBy.get(p.itemId)!) === best && <Icon name="trophy" size={16} color="var(--record)" />}
                <Icon name="next" size={16} color="var(--muted)" />
              </Link>
            ))}
          </section>
        </>
      )}
    </>
  );
}

/**
 * Séries de um treino no histórico: carga × repetições de cada uma (sem aquecimento), as mais pesadas em
 * azul. Se a 1ª série foi mais pesada que no treino anterior, avisa embaixo. Cardio (ou outra unidade) fica
 * no resumo de sempre.
 */
function HistSets({ p, prev, unit, cardio }: { p: HistoryPoint; prev?: HistoryPoint; unit: ExerciseView['unit']; cardio: boolean }) {
  const sets = p.sets.filter((s) => s.type !== 'A');
  if (cardio || isCardio(p.logType) || p.unit !== unit || sets.length === 0 || sets.every((s) => s.load === null || s.load === undefined)) {
    return (
      <span className="grow" style={{ fontSize: 14, fontWeight: 600 }}>
        {setsSummary(p)}
      </span>
    );
  }
  const hi = p.best;
  const lo = lightestLoad(p.sets, p.uni);
  const firstOf = (x: HistoryPoint) => workSets(x.sets, x.uni)[0]?.load ?? null;
  const first = firstOf(p);
  const before = prev && prev.unit === p.unit && prev.uni === p.uni && !isCardio(prev.logType) ? firstOf(prev) : null;
  const up = first !== null && before !== null && first > before ? first - before : 0;
  return (
    <span className="grow hist-sets">
      <span className="hist-chips">
        {sets.map((s, i) => (
          <span key={i} className={`hist-chip${s.type !== 'D' && !!s.uni === p.uni && hi !== null && lo !== null && lo < hi && s.load === hi ? ' heavy' : ''}`}>
            {s.type === 'D' && <span className="hist-kind">D</span>}
            {s.load === null || s.load === undefined ? '—' : num(s.load, 2)} × {s.reps ?? '—'}
            {s.uni && <UniMark />}
          </span>
        ))}
      </span>
      {up > 0 && <span className="hist-note">↑ começou {loadText(up, unit)} mais pesado</span>}
    </span>
  );
}

/** Nome do exercício com ⌄ (abre a janela) e a janela com busca, recentes e grupos para trocar. */
function ExerciseChooser({ ex, used, last, onPick }: { ex: ExerciseView; used: ExerciseView[]; last: Record<string, string>; onPick: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const recent = used.slice(0, 5);
  const q = normalize(query.trim());
  const found = q ? used.filter((e) => normalize(e.name).includes(q)) : [];
  const rest = used.slice(5);
  const groups = new Map<string, ExerciseView[]>();
  for (const e of rest) {
    const key = muscleName(e.primary);
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  const pick = (id: string) => {
    onPick(id);
    setOpen(false);
    setQuery('');
  };
  const row = (e: ExerciseView) => (
    <button key={e.id} type="button" className="chooser-row" onClick={() => pick(e.id)}>
      <span className="chooser-thumb">
        <ExerciseThumb exercise={e} />
      </span>
      <span className="col grow" style={{ gap: 1, minWidth: 0 }}>
        <span className="ellipsis" style={{ fontWeight: 600 }}>
          {e.name}
        </span>
        <span className="tiny muted">
          {muscleName(e.primary)}
          {last[e.id] ? ` · ${dayMonth(last[e.id])}` : ''}
        </span>
      </span>
      {e.id === ex.id && <Icon name="check" size={18} stroke={3} color="var(--accent)" />}
    </button>
  );

  return (
    <>
      <button type="button" className={`chooser-title ${open ? 'open' : ''}`} aria-expanded={open} onClick={() => setOpen(true)} aria-label={`Exercício: ${ex.name}. Trocar`}>
        <span className="ex-avatar mini">
          <ExerciseThumb exercise={ex} />
        </span>
        <span className="ellipsis">{ex.name}</span>
        <span className="caret">
          <Icon name="caret" size={13} stroke={2.5} color="var(--accent)" />
        </span>
      </button>

      <Sheet open={open} onClose={() => setOpen(false)} title="Escolher exercício" subtitle="Só aparecem os que você já fez">
        <label className="search">
          <Icon name="search" size={20} />
          <input type="search" value={query} placeholder="Buscar exercício" aria-label="Buscar exercício" onChange={(e) => setQuery(e.target.value)} />
        </label>
        <div className="chooser-list">
          {q ? (
            found.length ? (
              <div className="chooser-group">{found.map(row)}</div>
            ) : (
              <p className="small muted" style={{ padding: '12px 4px' }}>
                Nenhum exercício feito com esse nome.
              </p>
            )
          ) : (
            <>
              <span className="chooser-label">Recentes</span>
              <div className="chooser-group">{recent.map(row)}</div>
              {[...groups.entries()].map(([name, list]) => (
                <div key={name}>
                  <span className="chooser-label">{name}</span>
                  <div className="chooser-group">{list.map(row)}</div>
                </div>
              ))}
            </>
          )}
        </div>
      </Sheet>
    </>
  );
}
