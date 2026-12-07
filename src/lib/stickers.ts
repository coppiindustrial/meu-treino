/**
 * Adesivos do treino para o Instagram: imagens PNG de fundo transparente, desenhadas no próprio
 * celular (nada sai dele). No Story, o adesivo é colado por cima de uma foto e dá para mover e
 * mudar o tamanho.
 */
import { addDays, fromISODate, monthName, num, pad2, shortDate, todayISO, weekStart } from './format';

export type StickerKind = 'semana' | 'linha' | 'pilula' | 'anel' | 'mes' | 'numero';

export const STICKERS: { kind: StickerKind; label: string }[] = [
  { kind: 'semana', label: 'Semana' },
  { kind: 'linha', label: 'Números' },
  { kind: 'pilula', label: 'Pílulas' },
  { kind: 'anel', label: 'Anel' },
  { kind: 'mes', label: 'Mês' },
  { kind: 'numero', label: 'Destaque' },
];

export interface StickerData {
  /** "A · Peito e Tríceps" */
  title: string;
  /** Data do treino (AAAA-MM-DD). */
  date: string;
  minutes: number | null;
  /** Volume em kg (0 quando não tem carga). */
  volume: number;
  sets: number;
  km: number;
  /** Domingo a sábado da semana do treino: treinou ou não. */
  week: boolean[];
  goal: number;
  /** Semanas seguidas na meta até a semana do treino. */
  streak: number;
  /** Dias do mês do treino em que houve treino (até hoje). */
  monthDays: number[];
}

/** Dias com treino por semana (chave: o domingo da semana), só até `until`. */
export function daysByWeek(dates: Iterable<string>, until = todayISO()): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>();
  for (const date of dates) {
    if (date > until) continue;
    const wk = weekStart(date);
    const set = map.get(wk) ?? new Set<string>();
    set.add(date);
    map.set(wk, set);
  }
  return map;
}

/** Semanas seguidas batendo a meta, terminando na semana de `ref` (que só conta depois de bater). */
export function weeklyStreak(byWeek: Map<string, Set<string>>, goal: number, ref: string): number {
  const hit = (wk: string) => (byWeek.get(wk)?.size ?? 0) >= goal;
  let streak = 0;
  let wk = weekStart(ref);
  if (hit(wk)) streak++;
  for (wk = addDays(wk, -7); hit(wk); wk = addDays(wk, -7)) streak++;
  return streak;
}

/** Junta os números do treino e da semana/mês dele para os adesivos. */
export function stickerData(
  s: { title: string; date: string; minutes: number | null; volume: number; sets: number; km: number },
  trainedDates: string[],
  weeklyGoal: number,
): StickerData {
  const today = todayISO();
  const dates = new Set(trainedDates.filter((d) => d <= today));
  dates.add(s.date);
  const goal = Math.min(7, Math.max(1, weeklyGoal));
  const sunday = weekStart(s.date);
  const week = Array.from({ length: 7 }, (_, i) => dates.has(addDays(sunday, i)));
  const ym = s.date.slice(0, 7);
  const monthDays = [...dates].filter((d) => d.startsWith(ym)).map((d) => Number(d.slice(8)));
  return { ...s, week, goal, streak: weeklyStreak(daysByWeek(dates), goal, s.date), monthDays };
}

/* ------------------------------------------------------------ Textos */

/** "A · Peito e Tríceps" → "A" (a letra do treino), ou nada. */
function letterOf(title: string): string | null {
  const m = /^(\S{1,3}) · /.exec(title);
  return m ? m[1] : null;
}

function shortName(title: string): string {
  const letter = letterOf(title);
  return letter ? `Treino ${letter}` : title;
}

/** 52 min ou 1h 04 */
function durShort(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h ${pad2(m % 60)}`;
}

const caps = (text: string) => text.toLocaleUpperCase('pt-BR');

/* ------------------------------------------------------------ Desenho */

const FONT = '"Inter Variable", -apple-system, BlinkMacSystemFont, system-ui, sans-serif';
/** Margem em volta do desenho, para a sombra não ser cortada. */
const PAD = 22;
const WHITE = '#ffffff';
const dim = (a: number) => `rgba(255, 255, 255, ${a})`;
const CHECK = typeof Path2D !== 'undefined' ? new Path2D('M5 12.5l4.5 4.5L19 7.5') : null;
const FLAME =
  typeof Path2D !== 'undefined'
    ? new Path2D('M12 22c-3.9 0-7-2.9-7-6.8 0-2.9 1.7-5 3.3-6.8.5 1.6 1.4 2.6 2.4 3.1C10.4 8 11.6 4.8 14.6 2c.2 3.5 1.6 5.5 3 7.4 1 1.4 1.4 3 1.4 4.6 0 4.6-3 8-7 8z')
    : null;

interface TextStyle {
  size: number;
  weight?: number;
  color?: string;
  align?: CanvasTextAlign;
  /** Espaço entre letras, em "em". */
  track?: number;
}

function setText(ctx: CanvasRenderingContext2D, o: TextStyle): void {
  ctx.font = `${o.weight ?? 400} ${o.size}px ${FONT}`;
  ctx.textAlign = o.align ?? 'left';
  ctx.fillStyle = o.color ?? WHITE;
  const c = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
  if ('letterSpacing' in c) c.letterSpacing = `${(o.track ?? 0) * o.size}px`;
}

function textW(ctx: CanvasRenderingContext2D, text: string, o: TextStyle): number {
  setText(ctx, o);
  return ctx.measureText(text).width;
}

/** Escreve; se não couber em `maxW`, corta com reticências. */
function write(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, o: TextStyle, maxW?: number): void {
  setText(ctx, o);
  let t = text;
  if (maxW) while (t.length > 1 && ctx.measureText(t).width > maxW) t = t.slice(0, -2) + '…';
  ctx.fillText(t, x, y);
}

/** Sombra leve: o branco aparece em cima de foto clara. O desfoque não segue a escala do desenho. */
function shadow(ctx: CanvasRenderingContext2D, S: number, blur = 10, alpha = 0.35, dy = 1): void {
  ctx.shadowColor = `rgba(0, 0, 0, ${alpha})`;
  ctx.shadowBlur = blur * S;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = dy * S;
}

function noShadow(ctx: CanvasRenderingContext2D): void {
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function circle(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
}

function icon(ctx: CanvasRenderingContext2D, path: Path2D | null, cx: number, cy: number, size: number, draw: (c: CanvasRenderingContext2D, p: Path2D) => void): void {
  if (!path) return;
  ctx.save();
  ctx.translate(cx - size / 2, cy - size / 2);
  ctx.scale(size / 24, size / 24);
  draw(ctx, path);
  ctx.restore();
}

function check(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, color: string): void {
  icon(ctx, CHECK, cx, cy, size, (c, p) => {
    c.strokeStyle = color;
    c.lineWidth = 3.2;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.stroke(p);
  });
}

function flame(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number, color: string): void {
  icon(ctx, FLAME, cx, cy, size, (c, p) => {
    c.fillStyle = color;
    c.fill(p);
  });
}

interface Spec {
  w: number;
  h: number;
  paint: (ctx: CanvasRenderingContext2D, S: number) => void;
}

const DOW = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const CAP: TextStyle = { size: 10, weight: 600, track: 0.14 };

const specs: Record<StickerKind, (m: CanvasRenderingContext2D, d: StickerData) => Spec> = {
  // Os 7 dias da semana com ✓ nos que treinou.
  semana: (_m, d) => {
    const done = d.week.filter(Boolean).length;
    const dow = fromISODate(d.date).getDay();
    const w = 300;
    return {
      w,
      h: 128,
      paint: (ctx, S) => {
        shadow(ctx, S);
        write(ctx, caps(`Minha semana · ${done} de ${d.goal}`), w / 2, 11, { ...CAP, size: 11, color: dim(0.78), align: 'center' });
        d.week.forEach((on, i) => {
          const cx = 7 + 17 + i * 42;
          const cy = 44;
          if (on) {
            shadow(ctx, S, 10, 0.25, 2);
            ctx.fillStyle = WHITE;
            circle(ctx, cx, cy, 17);
            ctx.fill();
            noShadow(ctx);
            check(ctx, cx, cy, 17, '#111113');
          } else {
            shadow(ctx, S, 6, 0.3, 1);
            ctx.strokeStyle = dim(0.5);
            ctx.lineWidth = 1.5;
            circle(ctx, cx, cy, 16.25);
            ctx.stroke();
          }
          shadow(ctx, S);
          write(ctx, DOW[i], cx, 80, { size: 11, weight: 600, color: i === dow ? WHITE : dim(0.65), align: 'center' });
        });
        const line = d.minutes !== null ? `${d.title} · ${durShort(d.minutes)}` : d.title;
        write(ctx, line, w / 2, 112, { size: 13, weight: 500, color: dim(0.9), align: 'center' }, w);
      },
    };
  },

  // Duração, volume e séries numa linha, separados por traços finos.
  linha: (m, d) => {
    const stats: { value: string; label: string }[] = [];
    if (d.minutes !== null) stats.push({ value: durShort(d.minutes), label: 'Duração' });
    if (d.volume > 0) stats.push({ value: num(d.volume, 0), label: 'kg' });
    else if (d.km > 0) stats.push({ value: num(d.km, 1), label: 'km' });
    stats.push({ value: String(d.sets), label: d.sets === 1 ? 'Série' : 'Séries' });
    const VAL: TextStyle = { size: 24, weight: 600, track: -0.02, align: 'center' };
    const LAB: TextStyle = { ...CAP, size: 9, color: dim(0.65), align: 'center' };
    const cols = stats.map((s) => Math.max(textW(m, s.value, VAL), textW(m, caps(s.label), LAB)) + 36);
    const caption = caps(`${shortName(d.title)} · ${shortDate(d.date)}`);
    const total = cols.reduce((a, b) => a + b, 0);
    const w = Math.max(total, textW(m, caption, CAP));
    return {
      w,
      h: 68,
      paint: (ctx, S) => {
        shadow(ctx, S);
        write(ctx, caption, w / 2, 10, { ...CAP, color: dim(0.75), align: 'center' }, w);
        let x = (w - total) / 2;
        stats.forEach((s, i) => {
          if (i > 0) {
            ctx.fillStyle = dim(0.35);
            ctx.fillRect(x - 0.5, 24, 1, 42);
          }
          write(ctx, s.value, x + cols[i] / 2, 48, VAL);
          write(ctx, caps(s.label), x + cols[i] / 2, 64, LAB);
          x += cols[i];
        });
      },
    };
  },

  // Etiquetas brancas: "✓ Treino A feito · 1h 04" e a sequência.
  pilula: (m, d) => {
    const letter = letterOf(d.title);
    const t1 = letter ? `Treino ${letter} feito` : 'Treino feito';
    const t2 = d.minutes !== null ? durShort(d.minutes) : '';
    const done = d.week.filter(Boolean).length;
    const t3 = d.streak > 0 ? `${d.streak} ${d.streak === 1 ? 'semana' : 'semanas'} na meta` : `${done} de ${d.goal} dias na semana`;
    const S1: TextStyle = { size: 15, weight: 700, track: -0.01, color: '#111113' };
    const S2: TextStyle = { size: 15, weight: 500, color: '#8e8e93' };
    const S3: TextStyle = { size: 12, weight: 600, color: '#111113' };
    const w1 = 8 + 30 + 10 + textW(m, t1, S1) + (t2 ? 8 + textW(m, t2, S2) : 0) + 18;
    const w2 = 12 + 13 + 6 + textW(m, t3, S3) + 12;
    const w = Math.max(w1, w2);
    return {
      w,
      h: 84,
      paint: (ctx, S) => {
        let x = (w - w1) / 2;
        shadow(ctx, S, 24, 0.25, 6);
        ctx.fillStyle = WHITE;
        roundRect(ctx, x, 0, w1, 46, 23);
        ctx.fill();
        noShadow(ctx);
        ctx.fillStyle = '#0a84ff';
        circle(ctx, x + 8 + 15, 23, 15);
        ctx.fill();
        check(ctx, x + 23, 23, 16, WHITE);
        write(ctx, t1, x + 48, 28.5, S1);
        if (t2) write(ctx, t2, x + 48 + textW(ctx, t1, S1) + 8, 28.5, S2);

        x = (w - w2) / 2;
        shadow(ctx, S, 24, 0.2, 6);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
        roundRect(ctx, x, 56, w2, 28, 14);
        ctx.fill();
        noShadow(ctx);
        flame(ctx, x + 12 + 6.5, 70, 13, '#ff7a1a');
        write(ctx, t3, x + 12 + 13 + 6, 74.5, S3);
      },
    };
  },

  // Anel da meta da semana: "3/4 dias".
  anel: (m, d) => {
    const done = d.week.filter(Boolean).length;
    const w = 170;
    const BIG: TextStyle = { size: 40, weight: 300, track: -0.04 };
    const a = String(done);
    const b = `/${d.goal}`;
    const aw = textW(m, a, BIG);
    const bw = textW(m, b, BIG);
    return {
      w,
      h: 190,
      paint: (ctx, S) => {
        const cx = w / 2;
        const cy = 74;
        shadow(ctx, S, 10, 0.3, 2);
        ctx.lineWidth = 7;
        ctx.strokeStyle = dim(0.25);
        circle(ctx, cx, cy, 66);
        ctx.stroke();
        if (done > 0) {
          ctx.strokeStyle = WHITE;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(cx, cy, 66, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, done / d.goal));
          ctx.stroke();
        }
        shadow(ctx, S);
        const x0 = cx - (aw + bw) / 2;
        write(ctx, a, x0, cy + 10, BIG);
        write(ctx, b, x0 + aw, cy + 10, { ...BIG, color: dim(0.55) });
        write(ctx, 'DIAS', cx, cy + 28, { ...CAP, size: 9, color: dim(0.75), align: 'center' });
        write(ctx, done >= d.goal ? 'Meta da semana batida' : 'Meta da semana', cx, 182, { size: 13, weight: 500, color: dim(0.9), align: 'center' });
      },
    };
  },

  // O mês em quadradinhos, brancos nos dias com treino.
  mes: (_m, d) => {
    const y = Number(d.date.slice(0, 4));
    const mo = Number(d.date.slice(5, 7)) - 1;
    const days = new Date(y, mo + 1, 0).getDate();
    const first = new Date(y, mo, 1).getDay();
    const rows = Math.ceil((first + days) / 7);
    const today = todayISO();
    const lastDay = today.slice(0, 7) === d.date.slice(0, 7) ? Number(today.slice(8)) : today < d.date ? 0 : 99;
    const trained = new Set(d.monthDays);
    const sel = Number(d.date.slice(8));
    const w = 7 * 18 + 6 * 6;
    return {
      w,
      h: 26 + rows * 24 - 6,
      paint: (ctx, S) => {
        shadow(ctx, S);
        write(ctx, caps(monthName(mo)), 0, 11, { ...CAP, color: dim(0.8) });
        const n = trained.size;
        write(ctx, `${n} ${n === 1 ? 'treino' : 'treinos'}`, w, 11, { size: 12, weight: 600, align: 'right' });
        for (let day = 1; day <= days; day++) {
          const i = first + day - 1;
          const x = (i % 7) * 24;
          const top = 26 + Math.floor(i / 7) * 24;
          if (trained.has(day)) {
            shadow(ctx, S, 6, 0.25, 1);
            ctx.fillStyle = WHITE;
          } else {
            noShadow(ctx);
            ctx.fillStyle = day > lastDay ? dim(0.1) : dim(0.24);
          }
          roundRect(ctx, x, top, 18, 18, 5);
          ctx.fill();
          if (day === sel) {
            noShadow(ctx);
            ctx.strokeStyle = '#0a84ff';
            ctx.lineWidth = 2;
            roundRect(ctx, x + 1, top + 1, 16, 16, 4);
            ctx.stroke();
          }
        }
      },
    };
  },

  // Um número grande: o volume (ou a duração, sem carga).
  numero: (m, d) => {
    const isToday = d.date === todayISO();
    const big = d.volume > 0 ? num(d.volume, 0) : d.minutes !== null ? durShort(d.minutes) : String(d.sets);
    const label =
      d.volume > 0 ? (isToday ? 'kg levantados hoje' : 'kg levantados') : d.minutes !== null ? 'de treino' : d.sets === 1 ? 'série' : 'séries';
    const parts = [shortName(d.title)];
    if (d.minutes !== null && d.volume > 0) parts.push(durShort(d.minutes));
    if (d.volume > 0 || d.minutes !== null) parts.push(`${d.sets} ${d.sets === 1 ? 'série' : 'séries'}`);
    const caption = caps(parts.join(' · '));
    const BIG: TextStyle = { size: 76, weight: 300, track: -0.05, align: 'center' };
    const w = Math.max(200, textW(m, big, BIG) + 8, textW(m, caption, CAP));
    return {
      w,
      h: 140,
      paint: (ctx, S) => {
        shadow(ctx, S);
        write(ctx, big, w / 2, 60, BIG);
        write(ctx, label, w / 2, 86, { size: 13, weight: 500, color: dim(0.9), align: 'center' });
        ctx.fillStyle = dim(0.55);
        ctx.fillRect(w / 2 - 14, 103, 28, 1.5);
        write(ctx, caption, w / 2, 132, { ...CAP, color: dim(0.75), align: 'center' }, w);
      },
    };
  },
};

/** Espera a fonte do app carregar (senão o desenho sai com a fonte do sistema). */
export async function stickerFontsReady(): Promise<void> {
  if (!document.fonts) return;
  try {
    await Promise.all([300, 500, 600, 700].map((wt) => document.fonts.load(`${wt} 20px "Inter Variable"`)));
  } catch {
    // sem a fonte, vai a do sistema
  }
}

/** Desenha o adesivo num canvas transparente, `scale` vezes maior (3 = nítido no Story). */
export function renderSticker(kind: StickerKind, d: StickerData, scale = 3): { canvas: HTMLCanvasElement; width: number; height: number } {
  const measure = document.createElement('canvas').getContext('2d')!;
  const spec = specs[kind](measure, d);
  const width = Math.ceil(spec.w + PAD * 2);
  const height = Math.ceil(spec.h + PAD * 2);
  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);
  ctx.translate(PAD, PAD);
  ctx.textBaseline = 'alphabetic';
  spec.paint(ctx, scale);
  return { canvas, width, height };
}
