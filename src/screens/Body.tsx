import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { TrendChart } from '../components/Charts';
import { Icon } from '../components/Icon';
import { MeasureBody, type MeasureTag } from '../components/MeasureGuide';
import { Sheet } from '../components/Sheet';
import { db } from '../lib/db';
import { addDays, dayMonth, fullDate, num, shortDate, todayISO } from '../lib/format';
import { MEASURES } from '../lib/measures';
import type { BodyEntry } from '../lib/types';
import { PERIODS } from '../lib/periods';

function signed(n: number): string {
  if (Math.abs(n) < 0.05) return '=';
  return `${n > 0 ? '+' : '−'}${num(Math.abs(n))}`;
}

interface Metric {
  key: string;
  name: string;
  unit: string;
  value: (e: BodyEntry) => number | null | undefined;
}

/** Tudo que dá para acompanhar na aba Corpo: peso, gordura e as medidas. */
const METRICS: Metric[] = [
  { key: 'peso', name: 'Peso', unit: 'kg', value: (e) => e.weight },
  { key: 'gordura', name: 'Gordura corporal', unit: '%', value: (e) => e.bodyFat },
  ...MEASURES.map((m) => ({ key: m.key, name: m.name, unit: 'cm', value: (e: BodyEntry) => e.measures?.[m.key] })),
];

const valueText = (v: number, unit: string) => (unit === '%' ? `${num(v)}%` : `${num(v)} ${unit}`);
const one = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** "Tudo que você mede" no boneco (como no Registrar medidas) ou em lista; a escolha fica guardada. */
type MeasureView = 'body' | 'list';
const VIEW_KEY = 'mt.measureView';
function savedView(): MeasureView {
  try {
    return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'body';
  } catch {
    return 'body';
  }
}

/** Parte Corpo da aba Progresso (o título, que é o menu, fica em Progress). */
export function BodyPanel() {
  const entries = useLiveQuery(
    async () => (await db.bodyEntries.filter((b) => !b.deleted).toArray()).sort((a, b) => (a.date < b.date ? 1 : -1)),
    [],
  );
  const [photo, setPhoto] = useState<BodyEntry | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [period, setPeriod] = useState('3M');
  const [picked, setPicked] = useState<number | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [view, setView] = useState<MeasureView>(savedView);
  // Direção da entrada ao trocar entre Corpo e Lista: vazio na primeira abertura (sem animação).
  const [enter, setEnter] = useState('');
  const changeView = (v: MeasureView) => {
    if (v === view) return;
    setEnter(v === 'list' ? 'from-right' : 'from-left');
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      // sem armazenamento
    }
  };

  if (!entries) return null;

  // Cada métrica com os valores em ordem de data (só as que têm pelo menos um registro).
  const ascending = [...entries].reverse();
  const available = METRICS.map((m) => ({
    ...m,
    series: ascending.flatMap((e) => {
      const v = m.value(e);
      return v === null || v === undefined ? [] : [{ date: e.date, value: v }];
    }),
  })).filter((m) => m.series.length > 0);
  const metric = available.find((m) => m.key === chosen) ?? available[0];

  const range = PERIODS.find((p) => p.id === period) ?? PERIODS[1];
  const cutoff = range.days ? addDays(todayISO(), -range.days) : '';
  const points = metric ? metric.series.filter((p) => p.date >= cutoff) : [];
  const sel = picked === null ? points.length - 1 : Math.min(picked, points.length - 1);
  const current = points[sel];
  const change = points.length > 1 ? points[points.length - 1].value - points[0].value : null;

  const choose = (key: string) => {
    setChosen(key);
    setPicked(null);
    setPickerOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const photos = entries.filter((e) => e.photo).slice(0, 7);

  return (
    <>

      {!metric ? (
        <p className="small muted" style={{ padding: '16px 0' }}>
          Registre seu peso ou suas medidas no + lá em cima para acompanhar a evolução aqui.
        </p>
      ) : (
        <>
          <button type="button" className={`chooser-title ${pickerOpen ? 'open' : ''}`} aria-expanded={pickerOpen} onClick={() => setPickerOpen(true)} aria-label={`Medida: ${metric.name}. Trocar`}>
            <span className="ellipsis">{metric.name}</span>
            <span className="caret">
              <Icon name="caret" size={13} stroke={2.5} color="var(--accent)" />
            </span>
          </button>

          <div className="col" style={{ gap: 2 }}>
            <span className="row" style={{ alignItems: 'baseline', gap: 8 }}>
              <span className="display progress-value">
                {current ? valueText(current.value, metric.unit) : '—'}
              </span>
              {current && <span className="small accent-text">{shortDate(current.date)}</span>}
            </span>
            {/* Sem verde ou vermelho: o app não sabe se a meta é ganhar ou perder. */}
            {change !== null && (
              <span className="small" style={{ color: 'var(--text-2)', fontWeight: 700 }}>
                {Math.abs(change) < 0.05 ? '=' : `${change > 0 ? '↑' : '↓'} ${signed(change)} ${metric.unit === '%' ? 'pontos' : metric.unit}`} {range.text}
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
            <TrendChart points={points} selected={sel} onSelect={setPicked} axis={(v) => num(v, 1)} />
          ) : (
            <p className="small muted" style={{ padding: '24px 0', textAlign: 'center' }}>
              Sem registros neste período.
            </p>
          )}

          <section className="stack" style={{ gap: 0 }}>
            {/* Abas de fora a fora, com o traço azul que desliza (as mesmas de Lista | Séries). */}
            <h2 className="sr-only">Tudo que você mede</h2>
            <div className="line-tabs section-tabs" role="tablist" aria-label="Ver as medidas">
              {(
                [
                  ['body', 'Corpo'],
                  ['list', 'Lista'],
                ] as const
              ).map(([v, label]) => (
                <button key={v} type="button" role="tab" aria-selected={view === v} className={view === v ? 'on' : ''} onClick={() => changeView(v)}>
                  {label}
                </button>
              ))}
              <span className="line-tabs-bar" aria-hidden="true" style={{ transform: view === 'list' ? 'translateX(100%)' : 'none' }} />
            </div>
            <div key={view} className={`seg-panel ${enter}`}>
            {view === 'body' ? (
              <MeasureBodyView available={available} selected={metric.key} onPick={choose} />
            ) : (
              available.map((m, _i, all) => {
              // A coluna da diferença só aparece quando alguma medida já tem registro anterior.
              const showDiff = all.some((x) => x.series.length > 1);
              const last = m.series[m.series.length - 1];
              const prev = m.series[m.series.length - 2];
              return (
                <button key={m.key} type="button" className={`measure-row ${m.key === metric.key ? 'on' : ''}`} aria-pressed={m.key === metric.key} onClick={() => choose(m.key)}>
                  <span className="grow">{m.name}</span>
                  <span className="measure-value">{valueText(last.value, m.unit)}</span>
                  {showDiff && <span className="measure-diff">{prev ? signed(last.value - prev.value) : ''}</span>}
                </button>
              );
              })
            )}
            </div>
          </section>
        </>
      )}

      <section className="stack">
        <div className="section-head">
          <h2 className="h2">Fotos</h2>
          <span className="small muted">Só você vê</span>
        </div>
        <div className="photo-grid">
          {photos.map((e) => (
            <button type="button" key={e.id} className="photo-cell" aria-label={`Foto de ${fullDate(e.date)}`} onClick={() => setPhoto(e)}>
              <img src={e.photo!} alt="" />
              <span className="date">{dayMonth(e.date)}</span>
            </button>
          ))}
          <Link to="/progresso/medidas/nova" className="photo-cell photo-add">
            <Icon name="photoAdd" size={22} stroke={1.6} />
            Adicionar
          </Link>
        </div>
      </section>

      {entries.length > 0 && (
        <section className="stack" style={{ gap: 0 }}>
          <h2 className="h2" style={{ marginBottom: 4 }}>
            Registros
          </h2>
          {entries.map((e) => {
            const count = Object.keys(e.measures ?? {}).length;
            return (
              <Link key={e.id} to={`/progresso/medidas/${e.id}`} className="progress-hist-row">
                <span className="small muted" style={{ width: 44, flex: 'none' }}>
                  {dayMonth(e.date)}
                </span>
                <span className="grow" style={{ fontSize: 14, fontWeight: 600 }}>
                  {[e.weight !== null ? `${num(e.weight)} kg` : null, count ? `${count} ${count === 1 ? 'medida' : 'medidas'}` : null, e.photo ? 'foto' : null]
                    .filter(Boolean)
                    .join(' · ') || 'Sem dados'}
                </span>
                <Icon name="next" size={16} color="var(--muted)" />
              </Link>
            );
          })}
        </section>
      )}


      <Sheet open={pickerOpen} onClose={() => setPickerOpen(false)} title="Escolher medida" subtitle="Só aparecem as que você já registrou">
        <div className="chooser-list">
          <div className="chooser-group">
            {available.map((m) => (
              <button key={m.key} type="button" className="chooser-row" onClick={() => choose(m.key)}>
                <span className="col grow" style={{ gap: 1, minWidth: 0 }}>
                  <span style={{ fontWeight: 600 }}>{m.name}</span>
                  <span className="tiny muted">
                    {valueText(m.series[m.series.length - 1].value, m.unit)} · {dayMonth(m.series[m.series.length - 1].date)}
                  </span>
                </span>
                {metric && m.key === metric.key && <Icon name="check" size={18} stroke={3} color="var(--accent)" />}
              </button>
            ))}
          </div>
        </div>
      </Sheet>

      <Sheet open={!!photo} onClose={() => setPhoto(null)} title={photo ? fullDate(photo.date) : undefined}>
        {photo?.photo && <img src={photo.photo} alt={`Foto de progresso de ${fullDate(photo.date)}`} style={{ width: '100%', borderRadius: 12 }} />}
      </Sheet>
    </>
  );
}

type Available = Metric & { series: { date: string; value: number }[] };

/** Diferença desde o registro anterior da medida (sem nada se só há um). */
function diffOf(m: Available): string | undefined {
  const last = m.series[m.series.length - 1];
  const prev = m.series[m.series.length - 2];
  return prev ? signed(last.value - prev.value) : undefined;
}

/**
 * As medidas no boneco: cada etiqueta com a última medida e quanto mudou; peso e gordura (que não têm
 * lugar no corpo) em dois cartões em cima. Tocar numa etiqueta ou cartão mostra a medida no gráfico.
 */
function MeasureBodyView({ available, selected, onPick }: { available: Available[]; selected: string; onPick: (key: string) => void }) {
  const byKey = new Map(available.map((m) => [m.key, m]));
  const cards = (['peso', 'gordura'] as const).flatMap((k) => byKey.get(k) ?? []);
  const tags: MeasureTag[] = MEASURES.map((m) => {
    const a = byKey.get(m.key);
    return {
      key: m.key,
      short: m.name.replace(/ (direit|esquerd)[oa]$/, (_, side: string) => (side === 'direit' ? ' D' : ' E')),
      value: a ? one(a.series[a.series.length - 1].value) : '',
      typed: !!a,
      diff: a ? diffOf(a) : undefined,
    };
  });
  return (
    <>
      {cards.length > 0 && (
        <div className="measure-cards">
          {cards.map((m) => {
            const d = diffOf(m);
            return (
              <button key={m.key} type="button" className={`measure-card ${m.key === selected ? 'on' : ''}`} aria-pressed={m.key === selected} onClick={() => onPick(m.key)}>
                <span className="name">{m.name}</span>
                <span className="val">
                  <b>{valueText(m.series[m.series.length - 1].value, m.unit)}</b>
                  {d && <small>{d}</small>}
                </span>
              </button>
            );
          })}
        </div>
      )}
      {/* Etiqueta sem medida ainda não troca o gráfico (não há o que mostrar). */}
      <MeasureBody tags={tags} selected={selected} onPick={(key) => byKey.has(key) && onPick(key)} />
    </>
  );
}
