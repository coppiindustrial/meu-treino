import type { ReactNode } from 'react';

/**
 * Anel de progresso (descanso e cardio): trilho apagado e o arco que enche no sentido do relógio, a partir
 * do alto, com o que vai no meio (tempo, ícone).
 */
export function Ring({
  size,
  stroke,
  frac,
  tone = 'accent',
  className = '',
  children,
}: {
  size: number;
  stroke: number;
  /** Quanto do anel está cheio (0 a 1). */
  frac: number;
  tone?: 'accent' | 'success';
  className?: string;
  children?: ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const f = Math.min(1, Math.max(0, frac));
  return (
    <span className={`ring ${tone} ${className}`} style={{ width: size, height: size, minWidth: size }}>
      <svg viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} className="track" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} className="fill" strokeWidth={stroke} strokeDasharray={c} strokeDashoffset={c * (1 - f)} />
      </svg>
      <span className="ring-in">{children}</span>
    </span>
  );
}
