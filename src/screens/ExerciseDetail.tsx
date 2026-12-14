import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { BandLegend, hasLow, TrendChart } from '../components/Charts';
import { useDialogs } from '../components/Dialogs';
import { Icon } from '../components/Icon';
import { BackButton, EmptyState, LoadingScreen, TopBar } from '../components/Layout';
import { GlassMenu } from '../components/Glass';
import type { IconName } from '../components/Icon';
import { ExerciseMedia, ExerciseThumb } from '../components/Media';
import { MuscleFigure } from '../components/MuscleFigure';
import { cardioTotals, distText, formatDuration, isCardio, LOG_TYPES, logTypeName } from '../lib/cardio';
import { equipmentName, loadText, setLabels, UNITS } from '../lib/equipment';
import { useExercises, type ExerciseView } from '../lib/exercises';
import { addDays, dayMonth, num, shortDate, timeHM, todayISO, weekdayShort } from '../lib/format';
import { isGroup, muscleName } from '../lib/muscles';
import { savePref } from '../lib/repo';
import { bestLoadsText, exerciseHistory, historyModes, lightestLoad, pointInMode, setVolume, type HistoryPoint } from '../lib/stats';
import { UniMark } from '../components/SetRow';
import type { DoneSet, LoadUnit, LogType } from '../lib/types';

/** Ícone de cada tipo de registro no menu de Ajustes. */
const LOG_ICONS: Record<LogType, IconName> = { carga: 'dumbbell', tempo: 'timer', tempo_km: 'flag', tiros: 'flame' };

export function setsSummary(p: HistoryPoint): string {
  if (isCardio(p.logType)) {
    const t = cardioTotals(p.sets, p.distUnit);
    return [t.km ? distText(p.distUnit === 'm' ? t.km * 1000 : t.km, p.distUnit) : '', t.secs ? formatDuration(t.secs) : ''].filter(Boolean).join(' · ') || `${p.sets.length} séries`;
  }
  const work = p.sets.filter((s) => s.type !== 'A');
  if (work.length === 0) return `${p.sets.length} séries`;
  const reps = [...new Set(work.map((s) => s.reps ?? 0))];
  const text = `${work.length} × ${reps.join('/')}`;
  const loads = bestLoadsText(p.sets, p.unit);
  return loads ? `${text} · ${loads}` : text;
}

/** Gráfico unilateral ou bilateral: só aparece quando o exercício já foi feito dos dois jeitos. */
export function UniSeg({ uni, onChange }: { uni: boolean; onChange: (uni: boolean) => void }) {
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
export function historyInMode(points: HistoryPoint[], chosen: boolean | null) {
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

const TABS = ['Resumo', 'Histórico', 'Instruções', 'Ajustes'] as const;
const TAB_SLUGS = ['resumo', 'historico', 'instrucoes', 'ajustes'];

export function ExerciseDetail() {
  const { exerciseId = '' } = useParams();
  const { map, ready } = useExercises();
  const { toast } = useDialogs();
  // A aba fica no endereço (?aba=historico): ao voltar de um treino aberto pelo Histórico, ela reabre ali.
  const [params, setParams] = useSearchParams();
  const tab = Math.max(0, TAB_SLUGS.indexOf(params.get('aba') ?? 'resumo'));
  const setTab = (i: number) => {
    const next = new URLSearchParams(params);
    if (i === 0) next.delete('aba');
    else next.set('aba', TAB_SLUGS[i]);
    setParams(next, { replace: true });
  };
  const [metricIdx, setMetricIdx] = useState(0);
  const [uniChosen, setUniChosen] = useState<boolean | null>(null);
  const history = useLiveQuery(() => exerciseHistory(exerciseId), [exerciseId]);
  // Outro exercício: volta para a primeira métrica (a aba vem do endereço, que é outro).
  useEffect(() => {
    setMetricIdx(0);
    setUniChosen(null);
  }, [exerciseId]);
  const ex = map.get(exerciseId);

  const [note, setNote] = useState('');
  const [video, setVideo] = useState('');
  // Menu de vidro aberto na aba Ajustes (tipo de registro ou unidade) e a linha de onde ele nasce.
  const [ajMenu, setAjMenu] = useState<'type' | 'unit' | null>(null);
  const [ajAnchor, setAjAnchor] = useState<HTMLElement | null>(null);
  const openAj = (kind: 'type' | 'unit', el: HTMLElement) => {
    setAjAnchor(el);
    setAjMenu(kind);
  };
  useEffect(() => {
    setNote(ex?.note ?? '');
    setVideo(ex?.custom ? '' : ex?.videoUrl ?? '');
  }, [ex?.id, ex?.note, ex?.videoUrl, ex?.custom]);

  if (!ready) return <LoadingScreen back="/exercicios" />;
  if (!ex) {
    return (
      <main className="screen no-tabs">
        <TopBar left={<BackButton />} />
        <EmptyState title="Exercício não encontrado" action={{ label: 'Ver biblioteca', to: '/exercicios' }} />
      </main>
    );
  }

  const cardio = isCardio(ex.logType);
  const all = history ?? [];
  const sameUnit = all.filter((p) => (cardio ? true : p.unit === ex.unit && !isCardio(p.logType)));
  const mode = cardio ? { both: false, uni: false, shown: sameUnit } : historyInMode(sameUnit, uniChosen);
  const relevant = mode.shown;
  const metrics = metricsFor(ex, cardio);
  const metric = metrics[Math.min(metricIdx, metrics.length - 1)];
  const series = relevant.map((p) => ({ p, v: metric.value(p) })).filter((x): x is { p: HistoryPoint; v: number } => x.v !== null);

  const saveUnit = async (u: LoadUnit) => {
    await savePref(ex.id, { unit: u });
    toast('Unidade salva');
  };

  return (
    <main className="screen no-tabs tight">
      <TopBar
        left={<BackButton />}
        title="Exercício"
        right={
          ex.custom ? (
            <Link to={`/exercicios/${ex.id}/editar`} className="glass pill">
              Editar
            </Link>
          ) : undefined
        }
      />
      <div className="row" style={{ gap: 12 }}>
        <span className="ex-avatar big">
          <ExerciseThumb exercise={ex} />
        </span>
        <div className="col" style={{ gap: 2, minWidth: 0 }}>
          <h1 className="h1" style={{ fontSize: 20 }}>
            {ex.name}
          </h1>
          <span className="small muted">
            {muscleName(ex.primary)} · {equipmentName(ex.equipment)}
            {cardio ? ` · ${logTypeName(ex.logType)}` : ''}
          </span>
        </div>
      </div>

      <div className="ex-tabs" role="tablist">
        {TABS.map((t, i) => (
          <button key={t} type="button" role="tab" aria-selected={tab === i} className={tab === i ? 'on' : ''} onClick={() => setTab(i)}>
            {t}
          </button>
        ))}
        <span className="ex-tabs-line" style={{ transform: `translateX(${tab * 100}%)` }} aria-hidden="true" />
      </div>

      {tab === 0 && (
        <div className="stack fade-in" key="resumo">
          {mode.both && <UniSeg uni={mode.uni} onChange={setUniChosen} />}
          {series.length === 0 ? (
            <EmptyState title="Ainda sem dados" text="Depois que você fizer este exercício num treino, a evolução aparece aqui." />
          ) : (
            <Summary key={`${metric.name}-${mode.uni}`} metric={metric} series={series} />
          )}
          <div className="chips-scroll">
            {metrics.map((m, i) => (
              <button key={m.name} type="button" className={`ex-chip metric ${i === metricIdx ? 'on' : ''}`} onClick={() => setMetricIdx(i)}>
                <span>{m.name}</span>
              </button>
            ))}
          </div>
          <Records ex={ex} cardio={cardio} points={relevant} />
        </div>
      )}

      {tab === 1 && (
        <div className="tl fade-in" key="hist">
          {all.length === 0 && <EmptyState title="Nenhum treino ainda" text="Os treinos com este exercício aparecem aqui." />}
          {all
            .map((p, i) => <HistoryEntry key={p.itemId} p={p} earlier={all.slice(0, i)} latest={i === all.length - 1} />)
            .reverse()}
        </div>
      )}

      {tab === 2 && (
        <div className="stack-lg fade-in" key="inst">
          <ExerciseMedia exercise={ex} height={230} />
          {ex.steps.length > 0 && (
            <section className="stack">
              <span className="label">Como fazer</span>
              <ol className="steps">
                {ex.steps.map((s, i) => (
                  <li key={i}>
                    <span className="n">{i + 1}</span>
                    <span>{s}</span>
                  </li>
                ))}
              </ol>
            </section>
          )}
          {ex.tips && (
            <div className="card flat stack" style={{ gap: 4 }}>
              <span className="label">Dicas</span>
              <span style={{ lineHeight: 1.5 }}>{ex.tips}</span>
            </div>
          )}
          <section className="stack">
            <span className="label">Músculos</span>
            <div className="card row" style={{ gap: 14 }}>
              <span className="figure-wrap" style={{ width: 72, height: 72, minWidth: 72 }}>
                {/* Cardio, alongamento e mobilidade não são um músculo: o desenho mostra o primeiro que trabalha. */}
                <MuscleFigure muscle={isGroup(ex.primary) && ex.secondary[0] ? ex.secondary[0] : ex.primary} size={72} />
              </span>
              <span className="col" style={{ gap: 3 }}>
                {isGroup(ex.primary) ? (
                  <>
                    <span style={{ fontWeight: 600 }}>{muscleName(ex.primary)}</span>
                    {ex.secondary.length > 0 && <span className="small muted">Trabalha: {ex.secondary.map(muscleName).join(', ')}</span>}
                  </>
                ) : (
                  <>
                    <span style={{ fontWeight: 600 }}>Principal: {muscleName(ex.primary)}</span>
                    {ex.secondary.length > 0 && <span className="small muted">Também trabalha: {ex.secondary.map(muscleName).join(', ')}</span>}
                  </>
                )}
                <span className="small muted">Equipamento: {equipmentName(ex.equipment)}</span>
              </span>
            </div>
          </section>
          <label className="field">
            <span className="label">Sua anotação</span>
            <textarea
              className="textarea"
              value={note}
              placeholder="Pegada com o dedo mínimo na marca da barra"
              onChange={(e) => setNote(e.target.value)}
              onBlur={() => {
                if (note !== (ex.note ?? '')) void savePref(ex.id, { note: note.trim() });
              }}
            />
          </label>
          {!ex.custom && (
            <label className="field">
              <span className="label">Seu vídeo de referência (opcional)</span>
              <input
                className="input"
                type="url"
                value={video}
                placeholder="Link do YouTube"
                onChange={(e) => setVideo(e.target.value)}
                onBlur={() => {
                  if (video !== (ex.videoUrl ?? '')) void savePref(ex.id, { videoUrl: video.trim() || undefined });
                }}
              />
            </label>
          )}
        </div>
      )}

      {tab === 3 && (
        <div className="stack-lg fade-in" key="ajustes">
          {/* Duas linhas; tocar abre um menu de vidro com as opções. */}
          <div>
            <div className="list-group">
              <button type="button" className="aj-row" aria-expanded={ajMenu === 'type'} onClick={(e) => openAj('type', e.currentTarget)}>
                <span className="gmenu-icon">
                  <Icon name="list" size={17} stroke={1.8} />
                </span>
                <span>Registro</span>
                <span className="aj-value">{logTypeName(ex.logType)}</span>
                <Icon name="next" size={16} stroke={2.2} color="var(--muted)" />
              </button>
              {ex.logType !== 'tempo' && (
                <button type="button" className="aj-row" aria-expanded={ajMenu === 'unit'} onClick={(e) => openAj('unit', e.currentTarget)}>
                  <span className="gmenu-icon">
                    <Icon name={cardio ? 'ruler' : 'weight'} size={17} stroke={1.8} />
                  </span>
                  <span>{cardio ? 'Distância em' : 'Carga em'}</span>
                  <span className="aj-value">{cardio ? (ex.distUnit === 'm' ? 'Metros' : 'Quilômetros') : UNITS.find((u) => u.id === ex.unit)?.name}</span>
                  <Icon name="next" size={16} stroke={2.2} color="var(--muted)" />
                </button>
              )}
            </div>
            <p className="aj-note">Anota {LOG_TYPES.find((t) => t.id === ex.logType)?.desc ?? 'kg e repetições'}.</p>
          </div>
          <GlassMenu
            open={ajMenu === 'type'}
            anchor={ajAnchor}
            onClose={() => setAjMenu(null)}
            width="anchor"
            label="Tipo de registro"
            options={LOG_TYPES.map((t) => ({
              key: t.id,
              label: t.name,
              sub: t.desc,
              icon: LOG_ICONS[t.id],
              checked: ex.logType === t.id,
              onSelect: () => {
                if (t.id !== ex.logType) void savePref(ex.id, { logType: t.id }).then(() => toast('Tipo de registro salvo'));
              },
            }))}
          />
          <GlassMenu
            open={ajMenu === 'unit'}
            anchor={ajAnchor}
            onClose={() => setAjMenu(null)}
            width="anchor"
            label={cardio ? 'Distância em' : 'Carga em'}
            options={
              cardio
                ? (['km', 'm'] as const).map((u) => ({
                    key: u,
                    label: u === 'km' ? 'Quilômetros' : 'Metros',
                    checked: ex.distUnit === u,
                    onSelect: () => void savePref(ex.id, { distUnit: u }),
                  }))
                : UNITS.map((u) => ({ key: u.id, label: u.name, checked: ex.unit === u.id, onSelect: () => saveUnit(u.id) }))
            }
          />
        </div>
      )}
    </main>
  );
}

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

const SUMMARY_PERIODS = [
  { id: '1m', name: 'Último mês', days: 31 },
  { id: '3m', name: 'Últimos 3 meses', days: 92 },
  { id: '6m', name: 'Últimos 6 meses', days: 183 },
  { id: '1a', name: 'Último ano', days: 366 },
  { id: 'tudo', name: 'Tudo', days: 0 },
];

/** Valor do ponto escolhido no gráfico (o último, se nenhum), período e a evolução no período. */
function Summary({ metric, series }: { metric: Metric; series: { p: HistoryPoint; v: number }[] }) {
  const [period, setPeriod] = useState('3m');
  const [picked, setPicked] = useState<number | null>(null);
  const days = SUMMARY_PERIODS.find((p) => p.id === period)?.days ?? 0;
  const cutoff = days ? addDays(todayISO(), -days) : '';
  const points = series.filter((x) => x.p.date >= cutoff).map((x) => ({ date: x.p.date, value: x.v, low: metric.low?.value(x.p) ?? null }));
  const sel = picked === null ? points.length - 1 : Math.min(picked, points.length - 1);
  const current = points[sel];
  const band = hasLow(points);
  const diff = points.length > 1 ? points[points.length - 1].value - points[0].value : 0;
  const better = metric.lowerIsBetter ? diff < 0 : diff > 0;
  // Eixo: tempo e ritmo em minutos:segundos; o resto em número (sem a unidade, para caber).
  const timeAxis = metric.lowerIsBetter || metric.name === 'Tempo';
  const axis = (v: number) => (timeAxis ? formatDuration(Math.max(0, Math.round(v))) || '0:00' : num(v, 1));
  return (
    <div className="stack" style={{ gap: 4 }}>
      <div className="row between" style={{ alignItems: 'baseline', gap: 8 }}>
        <span className="row" style={{ alignItems: 'baseline', gap: 8, minWidth: 0 }}>
          <span className="sum-metric-value">{current ? metric.show(current.value) : '—'}</span>
          {current && <span className="small accent-text">{shortDate(current.date)}</span>}
        </span>
        <label className="period-select small accent-text">
          {SUMMARY_PERIODS.find((p) => p.id === period)?.name}
          <Icon name="down" size={16} />
          <select
            value={period}
            aria-label="Período do gráfico"
            onChange={(e) => {
              setPeriod(e.target.value);
              setPicked(null);
            }}
          >
            {SUMMARY_PERIODS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {diff !== 0 && (
        <span className="small" style={{ color: better ? 'var(--success)' : 'var(--text-2)', fontWeight: 600 }}>
          {better ? '↑' : '↓'} {better ? (metric.lowerIsBetter ? 'Mais rápido' : 'Subiu') : metric.lowerIsBetter ? 'Mais lento' : 'Caiu'}{' '}
          {metric.show(Math.abs(diff)).replace(/^-/, '')} desde {shortDate(points[0].date)}
        </span>
      )}
      {points.length > 0 ? (
        <>
          {band && <BandLegend />}
          <TrendChart points={points} selected={sel} onSelect={setPicked} axis={axis} unit={timeAxis ? 60 : 0} />
          {band && current && metric.low && (
            <span className="small muted" style={{ textAlign: 'center' }}>
              {shortDate(current.date)}:{' '}
              {current.low !== null && current.low < current.value ? (
                <>
                  de <b style={{ color: 'var(--text)' }}>{metric.low.text(current.low)}</b> a <b style={{ color: 'var(--text)' }}>{metric.show(current.value)}</b>
                </>
              ) : (
                <b style={{ color: 'var(--text)' }}>{metric.show(current.value)}</b>
              )}
            </span>
          )}
        </>
      ) : (
        <p className="small muted" style={{ padding: '24px 0', textAlign: 'center' }}>
          Sem treinos neste período.
        </p>
      )}
    </div>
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
          <div key={r.name} className="list-item" style={{ minHeight: 56 }}>
            <span className="col grow" style={{ gap: 1 }}>
              <span>{r.name}</span>
              <span className="tiny muted" style={{ fontWeight: 500 }}>
                {r.note}
              </span>
            </span>
            <span className="tnum" style={{ fontWeight: 600 }}>
              {r.value}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
