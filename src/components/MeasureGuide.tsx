import { BODY } from '../data/bodyMap';
import { useBodyGender, type BodyGender } from '../lib/body';
import type { ReactNode } from 'react';
import { Sheet } from './Sheet';

/** Onde fica a fita de cada medida no desenho do corpo: centro (x, y) e raios da elipse. */
const RINGS: Record<BodyGender, Record<string, [number, number, number, number]>> = {
  male: {
    peito: [364, 392, 128, 18],
    cintura: [364, 545, 100, 15],
    abdomen: [364, 600, 104, 15],
    quadril: [364, 690, 128, 18],
    bracoD: [217, 445, 40, 8],
    bracoE: [511, 445, 40, 8],
    antebraco: [172, 560, 42, 8],
    antebracoE: [556, 560, 42, 8],
    coxaD: [295, 745, 60, 12],
    coxaE: [433, 745, 60, 12],
    panturrilha: [288, 1085, 44, 10],
    panturrilhaE: [440, 1085, 44, 10],
    ombros: [364, 345, 178, 22],
    pescoco: [364, 292, 38, 8],
  },
  female: {
    peito: [320, 390, 118, 17],
    cintura: [320, 505, 86, 13],
    abdomen: [320, 560, 92, 14],
    quadril: [320, 650, 128, 18],
    bracoD: [181, 430, 34, 7],
    bracoE: [459, 430, 34, 7],
    antebraco: [122, 540, 42, 8],
    antebracoE: [518, 540, 42, 8],
    coxaD: [252, 730, 58, 12],
    coxaE: [389, 730, 58, 12],
    panturrilha: [266, 1125, 42, 10],
    panturrilhaE: [374, 1125, 42, 10],
    ombros: [320, 328, 160, 20],
    pescoco: [320, 300, 36, 8],
  },
};

export const MEASURE_HOWTO: Record<string, string> = {
  peito: 'Passe a fita na altura dos mamilos, por baixo das axilas. Respire normalmente e meça sem apertar.',
  cintura: 'Meça na parte mais fina do tronco, um pouco acima do umbigo, sem encolher a barriga.',
  abdomen: 'Passe a fita na linha do umbigo, reta em volta do corpo, no fim de uma respiração normal.',
  quadril: 'Com os pés juntos, meça na parte mais larga do bumbum, com a fita reta.',
  bracoD: 'Braço relaxado ao lado do corpo: meça no meio entre o ombro e o cotovelo. Meça sempre do mesmo jeito.',
  bracoE: 'Braço relaxado ao lado do corpo: meça no meio entre o ombro e o cotovelo. Meça sempre do mesmo jeito.',
  antebraco: 'Na parte mais grossa, logo abaixo do cotovelo, com a mão aberta e relaxada.',
  antebracoE: 'Na parte mais grossa, logo abaixo do cotovelo, com a mão aberta e relaxada.',
  coxaD: 'Em pé, com o peso nas duas pernas: meça na parte mais grossa, logo abaixo do glúteo.',
  coxaE: 'Em pé, com o peso nas duas pernas: meça na parte mais grossa, logo abaixo do glúteo.',
  panturrilha: 'Em pé, meça na parte mais grossa da panturrilha.',
  panturrilhaE: 'Em pé, meça na parte mais grossa da panturrilha.',
  ombros: 'Braços relaxados: passe a fita em volta dos dois ombros, na parte mais larga.',
  pescoco: 'Meça logo abaixo do pomo de adão, com a cabeça reta e olhando para a frente.',
};

export function hasMeasureFigure(key: string): boolean {
  return key in RINGS.male;
}

// Tons de cinza de cada músculo: o boneco fica com volume, sem chamar mais atenção que a fita.
const SHADE: Record<string, string> = {
  chest: '#4a4a4f',
  abs: '#47474c',
  obliques: '#3f3f44',
  deltoids: '#4a4a4f',
  biceps: '#47474c',
  triceps: '#3f3f44',
  forearm: '#424247',
  quadriceps: '#47474c',
  adductors: '#3f3f44',
  knees: '#38383c',
  tibialis: '#424247',
  calves: '#3f3f44',
  trapezius: '#424247',
  neck: '#3f3f44',
  hands: '#3a3a3e',
  ankles: '#38383c',
  feet: '#3a3a3e',
  head: '#3f3f44',
  hair: '#232325',
};

// Etiquetas em volta do corpo: o lado direito da pessoa fica à esquerda da tela (ela está de frente).
const LEFT = ['pescoco', 'ombros', 'peito', 'bracoD', 'antebraco', 'coxaD', 'panturrilha'];
const RIGHT = ['bracoE', 'cintura', 'antebracoE', 'abdomen', 'quadril', 'coxaE', 'panturrilhaE'];
// Área do desenho (as etiquetas e as linhas usam as mesmas contas; o conjunto cresce com a tela).
const AW = 350;
const AH = 340;
const FIG_W = 150;
const LABEL_W = 86;

export interface MeasureTag {
  key: string;
  /** Nome curto da etiqueta ("Braço D"). */
  short: string;
  /** Número mostrado: o digitado agora ou, em cinza, a última medida. */
  value: string;
  typed: boolean;
  /** Quanto mudou desde a medida anterior ("+0,5"), na aba Corpo do Progresso. */
  diff?: string;
}

/**
 * Corpo de frente, com volume, e as medidas em etiquetas dos dois lados ligadas ao lugar da fita.
 * A medida escolhida fica azul e mostra a fita em volta do corpo.
 */
export function MeasureBody({ tags, selected, onPick }: { tags: MeasureTag[]; selected: string; onPick: (key: string) => void }) {
  const gender = useBodyGender();
  const body = BODY[gender].front;
  const [vx, vy, vw, vh] = body.vb.split(' ').map(Number);
  const s = FIG_W / vw;
  const bx = (AW - FIG_W) / 2;
  const by = (AH - vh * s) / 2;
  const at = (x: number, y: number): [number, number] => [bx + (x - vx) * s, by + (y - vy) * s];
  const byKey = new Map(tags.map((t) => [t.key, t]));
  const step = (AH - 20) / LEFT.length;

  const lines: ReactNode[] = [];
  const labels: ReactNode[] = [];
  for (const [side, list] of [
    ['l', LEFT],
    ['r', RIGHT],
  ] as const) {
    list.forEach((key, i) => {
      const tag = byKey.get(key);
      const ring = RINGS[gender][key];
      if (!tag || !ring) return;
      const on = key === selected;
      const [px, py] = at(ring[0], ring[1] + ring[3]);
      const ly = 10 + step * i + step / 2;
      const lx = side === 'l' ? LABEL_W + 2 : AW - LABEL_W - 2;
      const bend = side === 'l' ? Math.min(px - 10, bx + 6) : Math.max(px + 10, bx + FIG_W - 6);
      lines.push(
        <g key={key} className={on ? 'on' : ''}>
          <path d={`M${lx},${ly} L${bend},${ly} L${px},${py}`} />
          <circle cx={px} cy={py} r={3} />
        </g>,
      );
      labels.push(
        <button
          key={key}
          type="button"
          className={`mb-tag ${side} ${on ? 'on' : ''} ${tag.typed ? 'typed' : ''}`}
          style={{ top: `${(ly / AH) * 100}%` }}
          aria-pressed={on}
          aria-label={`${tag.short}${tag.value ? `, ${tag.value} cm` : ''}${tag.diff ? ` (${tag.diff})` : ''}`}
          onClick={() => onPick(key)}
        >
          <span className="mb-name">{tag.short}</span>
          <span className="mb-val">
            <span className="mb-num">{tag.value || '—'}</span>
            {tag.diff && <span className="mb-diff">{tag.diff}</span>}
          </span>
        </button>,
      );
    });
  }

  const ring = RINGS[gender][selected];
  return (
    <div className="mb-area">
      <svg viewBox={`0 0 ${AW} ${AH}`} aria-hidden="true">
        <g transform={`translate(${bx - vx * s} ${by - vy * s}) scale(${s})`}>
          <BodyShapes gender={gender} />
          {ring && <Tape key={selected} ring={ring} pin={3.6 / s} />}
        </g>
        <g className="mb-lines">{lines}</g>
      </svg>
      {labels}
    </div>
  );
}

/** O corpo de frente com volume (contorno e músculos em tons de cinza), nas coordenadas do desenho. */
function BodyShapes({ gender }: { gender: BodyGender }) {
  const body = BODY[gender].front;
  return (
    <>
      <path d={body.outline} fill="#2a2a2d" stroke="#6b6b70" strokeWidth={3} strokeLinejoin="round" />
      {Object.entries(body.parts).map(([part, p]) =>
        [...p.l, ...p.r, ...p.c].map((d, i) => (
          <path key={`${part}${i}`} d={d} fill={SHADE[part] ?? '#424247'} stroke="#1c1c1e" strokeWidth={2.5} strokeLinejoin="round" />
        )),
      )}
    </>
  );
}

/** Fita em volta do corpo: a parte de trás mais apagada, a da frente forte, e o pino branco. */
function Tape({ ring, pin }: { ring: [number, number, number, number]; pin: number }) {
  const [cx, cy, rx, ry] = ring;
  return (
    <g className="mb-ring">
      <path d={`M${cx - rx},${cy} A${rx},${ry} 0 0 1 ${cx + rx},${cy}`} className="back" />
      <path d={`M${cx - rx},${cy} A${rx},${ry} 0 0 0 ${cx + rx},${cy}`} className="front" />
      <circle cx={cx + rx} cy={cy} r={pin} fill="#ffffff" />
    </g>
  );
}

/** "Como medir": o corpo ampliado na parte da medida, com a fita, o passo a passo e as dicas gerais. */
export function MeasureGuideSheet({ measure, name, onClose }: { measure: string | null; name: string; onClose: () => void }) {
  const gender = useBodyGender();
  const ring = measure ? RINGS[gender][measure] : undefined;
  // Enquadra a parte medida com folga (as medidas pequenas, como braço, ganham mais zoom).
  const size = ring ? Math.max(340, ring[2] * 2.8) : 0;
  const box = ring ? `${ring[0] - size / 2} ${ring[1] - size * 0.4} ${size} ${size * 0.8}` : '';
  return (
    <Sheet open={!!measure} onClose={onClose} title={`Como medir: ${name}`}>
      {measure && ring && (
        <div className="stack-lg">
          <div className="mb-zoom">
            <svg viewBox={box} aria-hidden="true">
              <BodyShapes gender={gender} />
              <Tape ring={ring} pin={size / 60} />
            </svg>
          </div>
          <p className="mb-zoom-text">{MEASURE_HOWTO[measure]}</p>
          <ul className="mb-tips">
            <li>Use uma fita métrica flexível, rente à pele, sem apertar.</li>
            <li>Meça sempre no mesmo horário, de preferência de manhã, antes de treinar.</li>
            <li>Nos dois lados do corpo, meça cada lado separado.</li>
          </ul>
          <button type="button" className="btn cta primary block cta-gap" onClick={onClose}>
            Entendi
          </button>
        </div>
      )}
    </Sheet>
  );
}
