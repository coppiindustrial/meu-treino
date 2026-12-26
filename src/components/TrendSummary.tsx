import { useState } from 'react';
import { BandLegend, hasLow, TrendChart, type TrendPoint } from './Charts';
import { Icon } from './Icon';
import { addDays, num, shortDate, todayISO } from '../lib/format';

export const SUMMARY_PERIODS = [
  { id: '1m', name: 'Último mês', days: 31 },
  { id: '3m', name: 'Últimos 3 meses', days: 92 },
  { id: '6m', name: 'Últimos 6 meses', days: 183 },
  { id: '1a', name: 'Último ano', days: 366 },
  { id: 'tudo', name: 'Tudo', days: 0 },
];

export interface TrendMetric {
  name: string;
  show: (v: number) => string;
  /** Menor é melhor (ritmo). */
  lowerIsBetter?: boolean;
  /** Texto da série mais leve (a faixa até a de cima), sem a unidade. */
  lowText?: (v: number) => string;
  /** Texto dos valores do eixo (padrão: o número, sem a unidade, para caber). */
  axis?: (v: number) => string;
  /** Passo mínimo do eixo (ex.: 60 para o tempo andar em minutos cheios). */
  axisUnit?: number;
}

/**
 * Valor do ponto escolhido no gráfico (o último, se nenhum), período, a evolução no período e o gráfico.
 * Usado na tela do exercício e, compacto (gráfico mais baixo e sem a linha de quanto subiu), na tela do treino.
 */
export function TrendSummary({
  metric,
  points: all,
  compact = false,
  period: given,
  onPeriod,
}: {
  metric: TrendMetric;
  points: TrendPoint[];
  compact?: boolean;
  /** Período guardado por quem usa (para não voltar a 3 meses ao trocar a métrica). Sem ele, fica aqui. */
  period?: string;
  onPeriod?: (id: string) => void;
}) {
  const [own, setOwn] = useState('3m');
  const period = given ?? own;
  const [picked, setPicked] = useState<number | null>(null);
  const days = SUMMARY_PERIODS.find((p) => p.id === period)?.days ?? 0;
  const cutoff = days ? addDays(todayISO(), -days) : '';
  const points = all.filter((p) => p.date >= cutoff);
  const sel = picked === null ? points.length - 1 : Math.min(picked, points.length - 1);
  const current = points[sel];
  const band = hasLow(points);
  const diff = points.length > 1 ? points[points.length - 1].value - points[0].value : 0;
  const better = metric.lowerIsBetter ? diff < 0 : diff > 0;
  const axis = metric.axis ?? ((v: number) => num(v, 1));
  return (
    <div className={`stack trend-summary ${compact ? 'compact' : ''}`} style={{ gap: compact ? 2 : 4 }}>
      <div className="row between" style={{ alignItems: 'baseline', gap: 8 }}>
        <span className="row" style={{ alignItems: 'baseline', gap: 8, minWidth: 0 }}>
          <span className={`sum-metric-value ${current ? '' : 'muted'}`}>{current ? metric.show(current.value) : '—'}</span>
          {current && <span className="small accent-text">{shortDate(current.date)}</span>}
        </span>
        <label className="period-select small accent-text">
          {SUMMARY_PERIODS.find((p) => p.id === period)?.name}
          <Icon name="down" size={16} />
          <select
            value={period}
            aria-label="Período do gráfico"
            onChange={(e) => {
              setOwn(e.target.value);
              onPeriod?.(e.target.value);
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
      {diff !== 0 && !compact && (
        <span className="small" style={{ color: better ? 'var(--success)' : 'var(--text-2)', fontWeight: 600 }}>
          {better ? '↑' : '↓'} {better ? (metric.lowerIsBetter ? 'Mais rápido' : 'Subiu') : metric.lowerIsBetter ? 'Mais lento' : 'Caiu'}{' '}
          {metric.show(Math.abs(diff)).replace(/^-/, '')} desde {shortDate(points[0].date)}
        </span>
      )}
      {points.length > 0 ? (
        <>
          {band && <BandLegend />}
          <TrendChart points={points} selected={sel} onSelect={setPicked} axis={axis} unit={metric.axisUnit ?? 0} height={compact ? 120 : 170} />
          {band && current && metric.lowText && (
            <span className="small muted" style={{ textAlign: 'center' }}>
              {shortDate(current.date)}:{' '}
              {current.low !== null && current.low !== undefined && current.low < current.value ? (
                <>
                  de <b style={{ color: 'var(--text)' }}>{metric.lowText(current.low)}</b> a <b style={{ color: 'var(--text)' }}>{metric.show(current.value)}</b>
                </>
              ) : (
                <b style={{ color: 'var(--text)' }}>{metric.show(current.value)}</b>
              )}
            </span>
          )}
        </>
      ) : (
        <EmptyTrend height={compact ? 120 : 170} text={all.length ? 'Sem treinos neste período' : 'Ainda sem dados'} />
      )}
    </div>
  );
}

/** Gráfico sem pontos: as três linhas de fundo, na altura do gráfico, e o aviso no meio. */
function EmptyTrend({ height, text }: { height: number; text: string }) {
  const top = 12;
  const bottom = height - 24;
  return (
    <div className="trend-empty">
      <svg viewBox={`0 0 350 ${height}`} aria-hidden="true">
        {[top, (top + bottom) / 2, bottom].map((y) => (
          <line key={y} x1={0} y1={y} x2={350} y2={y} />
        ))}
      </svg>
      <span style={{ top: `${(((top + bottom) / 2) / height) * 100}%` }}>{text}</span>
    </div>
  );
}
