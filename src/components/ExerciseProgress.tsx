import { useState } from 'react';
import { Link } from 'react-router-dom';
import { cardioTotals, distText, formatDuration, isCardio } from '../lib/cardio';
import { loadText, setLabels } from '../lib/equipment';
import type { ExerciseView } from '../lib/exercises';
import { dayMonth, num, shortDate, timeHM, todayISO, weekdayShort } from '../lib/format';
import { historyModes, lightestLoad, pointInMode, setVolume, type HistoryPoint } from '../lib/stats';
import type { DoneSet, LoadUnit } from '../lib/types';
import { Icon } from './Icon';
import { EmptyState } from './Layout';
import { UniMark } from './SetRow';
import { TrendSummary } from './TrendSummary';

/*
 * A evolução de um exercício: Resumo (gráfico, métricas e recordes) e Histórico (todos os treinos).
 * É a mesma na tela do exercício e em Progresso › Cargas.
 */

/** O que o Resumo mostrou por último, para reabrir igual ao voltar de outra tela. */
export interface SummaryMemo {
  metric: number;
  period: string;
  uni: boolean | null;
}

export const newSummaryMemo = (): SummaryMemo => ({ metric: 0, period: '3m', uni: null });

/** Aba Resumo. Use `key` com o id do exercício: outro exercício começa do zero (ou do `memo`). */
export function ExerciseSummary({ ex, history, memo }: { ex: ExerciseView; history: HistoryPoint[]; memo?: SummaryMemo }) {
  const [view, setView] = useState<SummaryMemo>(() => ({ ...(memo ?? newSummaryMemo()) }));
  const change = (part: Partial<SummaryMemo>) => {
    if (memo) Object.assign(memo, part);
    setView((cur) => ({ ...cur, ...part }));
  };

  const cardio = isCardio(ex.logType);
  const sameUnit = history.filter((p) => (cardio ? true : p.unit === ex.unit && !isCardio(p.logType)));
  const mode = cardio ? { both: false, uni: false, shown: sameUnit } : historyInMode(sameUnit, view.uni);
  const metrics = metricsFor(ex, cardio);
  const metric = metrics[Math.min(view.metric, metrics.length - 1)];
  const series = mode.shown.map((p) => ({ p, v: metric.value(p) })).filter((x): x is { p: HistoryPoint; v: number } => x.v !== null);

  return (
    <>
      {mode.both && <UniSeg uni={mode.uni} onChange={(uni) => change({ uni })} />}
      {series.length === 0 ? (
        <EmptyState title="Ainda sem dados" text="Depois que você fizer este exercício num treino, a evolução aparece aqui." />
      ) : (
        <Summary key={`${metric.name}-${mode.uni}`} metric={metric} series={series} period={view.period} onPeriod={(period) => change({ period })} />
      )}
      <div className="chips-scroll">
        {metrics.map((m) => (
          <button key={m.name} type="button" className={`ex-chip metric ${m === metric ? 'on' : ''}`} aria-pressed={m === metric} onClick={() => change({ metric: metrics.indexOf(m) })}>
            <span>{m.name}</span>
          </button>
        ))}
      </div>
      <Records ex={ex} cardio={cardio} points={mode.shown} />
    </>
  );
}

/** Aba Histórico: todos os treinos com o exercício, do mais novo para o mais antigo. */
export function ExerciseTimeline({ history }: { history: HistoryPoint[] }) {
  if (history.length === 0) return <EmptyState title="Nenhum treino ainda" text="Os treinos com este exercício aparecem aqui." />;
  return history.map((p, i) => <HistoryEntry key={p.itemId} p={p} earlier={history.slice(0, i)} latest={i === history.length - 1} />).reverse();
}

/** Gráfico unilateral ou bilateral: só aparece quando o exercício já foi feito dos dois jeitos. */
function UniSeg({ uni, onChange }: { uni: boolean; onChange: (uni: boolean) => void }) {
  return (
    <div className="seg" role="tablist" aria-label="Bilateral ou unilateral">
      {[false, true].map((v) => (
        <button key={String(v)} type="button" role="tab" aria-selected={uni === v} className={uni === v ? (v ? 'on uni' : 'on') : ''} onClick={() => onChange(v)}>
          {v ? 'Unilateral' : 'Bilateral'}
        </button>
      ))}
    </div>
  );
}

/**
 * O histórico de um jeito só (unilateral e bilateral não se comparam). `chosen` é a escolha no seletor;
 * sem escolha, mostra o bilateral, ou o unilateral se o exercício só foi feito assim.
 */
function historyInMode(points: HistoryPoint[], chosen: boolean | null) {
  const modes = historyModes(points);
  const both = modes.bi && modes.uni;
  const uni = both ? chosen ?? false : modes.uni && !modes.bi;
  const shown = points.map((p) => pointInMode(p, uni)).filter((p): p is HistoryPoint => p !== null);
  return { both, uni, shown };
}

// ---------------------------------------------------------------- Métricas

const work = (sets: DoneSet[]) => sets.filter((s) => s.type !== 'A' && s.load !== null && (s.reps ?? 0) > 0);
/** 1RM estimado (fórmula de Epley): carga × (1 + reps / 30). */
const oneRm = (s: DoneSet) => (s.load ?? 0) * (1 + (s.reps ?? 0) / 30);

interface Metric {
  name: string;
  value: (p: HistoryPoint) => number | null;
  show: (v: number) => string;
  /** Menor é melhor (ritmo). */
  lowerIsBetter?: boolean;
  /** Linha de baixo do gráfico (a série mais leve), com a faixa até a de cima; `text` é o número sem a unidade. */
  low?: { value: (p: HistoryPoint) => number | null; text: (v: number) => string };
}

function metricsFor(ex: ExerciseView, cardio: boolean): Metric[] {
  const u = ex.unit;
  const load = (v: number) => loadText(Math.round(v * 10) / 10, u);
  if (cardio) {
    const km = (p: HistoryPoint) => cardioTotals(p.sets, p.distUnit).km;
    const secs = (p: HistoryPoint) => cardioTotals(p.sets, p.distUnit).secs;
    const list: Metric[] = [];
    if (ex.logType !== 'tempo') {
      list.push({ name: 'Distância', value: (p) => km(p) || null, show: (v) => (ex.distUnit === 'm' ? `${num(v * 1000, 0)} m` : `${num(v, 2)} km`) });
    }
    list.push({ name: 'Tempo', value: (p) => secs(p) || null, show: (v) => formatDuration(v) });
    if (ex.logType !== 'tempo') {
      list.push({
        name: 'Ritmo',
        value: (p) => (km(p) && secs(p) ? secs(p) / km(p) : null),
        show: (v) => `${formatDuration(v)} /km`,
        lowerIsBetter: true,
      });
    }
    return list;
  }
  // Em placa, o volume é "nº da placa × reps" (não é peso) e o 1RM não faz sentido.
  const vol = u === 'placa' ? volText : load;
  return [
    { name: 'Maior peso', value: (p) => p.best, show: load, low: { value: (p) => lightestLoad(p.sets, p.uni), text: (v) => (u === 'placa' ? load(v) : num(v, 2)) } },
    ...(u === 'placa' ? [] : [{ name: '1RM estimado', value: (p: HistoryPoint) => (work(p.sets).length ? Math.max(...work(p.sets).map(oneRm)) : null), show: load }]),
    { name: 'Melhor volume de série', value: (p) => (work(p.sets).length ? Math.max(...work(p.sets).map(setVolume)) : null), show: vol },
    { name: 'Volume no treino', value: (p) => work(p.sets).reduce((a, s) => a + setVolume(s), 0) || null, show: vol },
  ];
}

const volText = (v: number) => `${num(v, 0)} placas×reps`;

/** Diferença de carga para o texto do selo: "+1 placa", "−2,5 kg". */
function loadDiffText(diff: number, unit: LoadUnit): string {
  const sign = diff > 0 ? '+' : '−';
  const n = num(Math.abs(diff), 2);
  if (unit === 'placa') return `${sign}${n} ${Math.abs(diff) === 1 ? 'placa' : 'placas'}`;
  return `${sign}${n} ${unit}`;
}

/** "Qua, 9 dez" (com o ano quando não é o deste ano). */
function entryDate(iso: string): string {
  const wd = weekdayShort(iso);
  const year = iso.slice(0, 4) === todayISO().slice(0, 4) ? '' : ` ${iso.slice(0, 4)}`;
  return `${wd.charAt(0).toUpperCase()}${wd.slice(1)}, ${shortDate(iso)}${year}`;
}

/**
 * Um treino no histórico do exercício, como um ponto na linha do tempo: data, o que mudou desde o
 * treino anterior e as séries em etiquetas (carga × reps). Tocar abre o resumo do treino.
 */
function HistoryEntry({ p, earlier, latest }: { p: HistoryPoint; earlier: HistoryPoint[]; latest: boolean }) {
  const cardio = isCardio(p.logType);
  const labels = setLabels(p.sets.map((x) => x.type));
  // Compara só com os treinos feitos do mesmo jeito (unilateral com unilateral).
  const comparable = earlier
    .map((q) => (cardio ? q : pointInMode(q, p.uni)))
    .filter((q): q is HistoryPoint => q !== null && q.unit === p.unit && isCardio(q.logType) === cardio);
  const prev = comparable[comparable.length - 1];

  // Recorde: a melhor carga deste dia passou de todas as anteriores (na mesma unidade).
  const priorBests = comparable.map((q) => q.best).filter((v): v is number => v !== null);
  const record = !cardio && p.best !== null && priorBests.length > 0 && p.best > Math.max(...priorBests);
  // A melhor série: dourada no recorde; no treino mais recente, em azul.
  const bestIdx =
    !cardio && p.best !== null && (record || latest)
      ? p.sets.findIndex((s) => s.type !== 'A' && !!s.uni === p.uni && s.load === p.best && s.reps === p.bestReps)
      : -1;

  let delta: { text: string; tone: 'up' | 'down' | 'same' } | null = null;
  if (!cardio && prev && p.best !== null && prev.best !== null) {
    const diff = Math.round((p.best - prev.best) * 100) / 100;
    if (diff !== 0) {
      delta = { text: `${diff > 0 ? '↑' : '↓'} ${loadDiffText(diff, p.unit)}`, tone: diff > 0 ? 'up' : 'down' };
    } else {
      const reps = (p.bestReps ?? 0) - (prev.bestReps ?? 0);
      delta =
        reps !== 0
          ? { text: `${reps > 0 ? '↑ +' : '↓ −'}${Math.abs(reps)} ${Math.abs(reps) === 1 ? 'rep' : 'reps'}`, tone: reps > 0 ? 'up' : 'down' }
          : { text: '= igual', tone: 'same' };
    }
  }
  const withDist = cardio && p.logType !== 'tempo';
  const meta = [p.title, p.startedAt ? timeHM(p.startedAt) : '', p.sets.some((s) => s.uni) ? 'Unilateral' : '', p.extra ? 'Extra no treino' : '']
    .filter(Boolean)
    .join(' · ');
  const hasLoad = !cardio && p.sets.some((s) => s.load !== null && s.load !== undefined);

  return (
    <Link to={`/sessao/${p.sessionId}/resumo`} className={`tl-item ${latest ? 'latest' : ''}`}>
      <span className="tl-rail" aria-hidden="true">
        <span className="tl-dot" />
      </span>
      <span className="tl-body">
        <span className="tl-head">
          <span className="tl-date">{entryDate(p.date)}</span>
          <span className="tl-meta">{meta}</span>
          {delta && <span className={`tl-delta ${delta.tone}`}>{delta.text}</span>}
        </span>
        <span className="tl-sets">
          {p.sets.map((s, i) => {
            const text = cardio
              ? [withDist && s.dist !== null && s.dist !== undefined ? distText(s.dist, p.distUnit) : '', formatDuration(s.secs)].filter(Boolean).join(' · ') || '—'
              : s.load !== null && s.load !== undefined
                ? `${num(s.load, 2)} × ${s.reps ?? '—'}`
                : `${s.reps ?? '—'} reps`;
            const tone = i === bestIdx ? (record ? 'rec' : 'best') : s.type === 'A' ? 'warm' : '';
            return (
              <span key={i} className={`tl-set ${tone}`}>
                {s.type !== 'N' && <span className="tl-kind">{labels[i]}</span>}
                {text}
                {s.uni && <UniMark />}
                {i === bestIdx && record && <Icon name="trophy" size={12} />}
              </span>
            );
          })}
          {hasLoad && <span className="tl-unit">{p.unit}</span>}
        </span>
      </span>
    </Link>
  );
}

/** Gráfico do exercício na métrica escolhida (com a faixa da série mais leve, quando houver). */
function Summary({
  metric,
  series,
  period,
  onPeriod,
}: {
  metric: Metric;
  series: { p: HistoryPoint; v: number }[];
  period: string;
  onPeriod: (id: string) => void;
}) {
  // Eixo: tempo e ritmo em minutos:segundos; o resto em número (sem a unidade, para caber).
  const timeAxis = metric.lowerIsBetter || metric.name === 'Tempo';
  const points = series.map((x) => ({ date: x.p.date, value: x.v, low: metric.low?.value(x.p) ?? null }));
  return (
    <TrendSummary
      metric={{
        name: metric.name,
        show: metric.show,
        lowerIsBetter: metric.lowerIsBetter,
        lowText: metric.low?.text,
        axis: timeAxis ? (v) => formatDuration(Math.max(0, Math.round(v))) || '0:00' : undefined,
        axisUnit: timeAxis ? 60 : 0,
      }}
      points={points}
      period={period}
      onPeriod={onPeriod}
    />
  );
}

function Records({ ex, cardio, points }: { ex: ExerciseView; cardio: boolean; points: HistoryPoint[] }) {
  if (points.length === 0) return null;
  const rows: { name: string; value: string; note: string }[] = [];
  const bestBy = (score: (p: HistoryPoint) => number | null, lower = false) => {
    let best: { p: HistoryPoint; v: number } | null = null;
    for (const p of points) {
      const v = score(p);
      if (v === null || !Number.isFinite(v) || v <= 0) continue;
      if (!best || (lower ? v < best.v : v > best.v)) best = { p, v };
    }
    return best;
  };
  if (cardio) {
    const km = (p: HistoryPoint) => cardioTotals(p.sets, p.distUnit).km;
    const secs = (p: HistoryPoint) => cardioTotals(p.sets, p.distUnit).secs;
    if (ex.logType !== 'tempo') {
      const d = bestBy((p) => km(p) || null);
      if (d) rows.push({ name: 'Maior distância', value: ex.distUnit === 'm' ? `${num(d.v * 1000, 0)} m` : `${num(d.v, 2)} km`, note: dayMonth(d.p.date) });
    }
    const t = bestBy((p) => secs(p) || null);
    if (t) rows.push({ name: 'Maior tempo', value: formatDuration(t.v), note: dayMonth(t.p.date) });
    if (ex.logType !== 'tempo') {
      const r = bestBy((p) => (km(p) && secs(p) ? secs(p) / km(p) : null), true);
      if (r) rows.push({ name: 'Melhor ritmo', value: `${formatDuration(r.v)} /km`, note: dayMonth(r.p.date) });
    }
  } else {
    const u = ex.unit;
    const heaviest = bestBy((p) => p.best);
    if (heaviest) rows.push({ name: 'Maior peso', value: loadText(heaviest.v, u), note: dayMonth(heaviest.p.date) });
    let rm: { s: DoneSet; v: number; p: HistoryPoint } | null = null;
    let vol: { s: DoneSet; v: number; p: HistoryPoint } | null = null;
    for (const p of points) {
      for (const s of work(p.sets)) {
        if (!rm || oneRm(s) > rm.v) rm = { s, v: oneRm(s), p };
        if (!vol || setVolume(s) > vol.v) vol = { s, v: setVolume(s), p };
      }
    }
    const volume = (v: number) => (u === 'placa' ? volText(v) : loadText(v, u));
    if (rm && u !== 'placa') rows.push({ name: 'Melhor 1RM', value: loadText(Math.round(rm.v * 10) / 10, u), note: `${loadText(rm.s.load, u)} × ${rm.s.reps}` });
    if (vol) rows.push({ name: 'Melhor volume de série', value: volume(vol.v), note: `${loadText(vol.s.load, u)} × ${vol.s.reps}` });
    const session = bestBy((p) => work(p.sets).reduce((a, s) => a + setVolume(s), 0) || null);
    if (session) rows.push({ name: 'Melhor volume de treino', value: volume(session.v), note: dayMonth(session.p.date) });
  }
  if (rows.length === 0) return null;
  return (
    <section className="stack">
      <span className="row" style={{ gap: 8, fontWeight: 600, marginTop: 8 }}>
        <Icon name="trophy" size={20} color="#f5b83d" /> Recordes pessoais
      </span>
      <div className="list-group">
        {rows.map((r) => (
          <div key={r.name} className="list-item rec-row">
            <span className="col grow" style={{ gap: 2 }}>
              <span>{r.name}</span>
              <span className="rec-note">{r.note}</span>
            </span>
            <span className="rec-value tnum">{r.value}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
