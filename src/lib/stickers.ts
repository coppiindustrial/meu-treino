/**
 * Adesivos do treino para o Instagram: imagens PNG de fundo transparente (ou com um cartão escuro),
 * desenhadas no próprio celular (nada sai dele). No Story, o adesivo é colado por cima de uma foto
 * e dá para mover e mudar o tamanho.
 */
import { addDays, fromISODate, monthName, num, pad2, shortDate, todayISO, weekStart } from './format';

export type StickerKind = 'semana' | 'coluna' | 'lista' | 'linha' | 'pilula' | 'anel' | 'mes' | 'numero';

export const STICKERS: { kind: StickerKind; label: string }[] = [
  { kind: 'semana', label: 'Semana' },
  { kind: 'coluna', label: 'Coluna' },
  { kind: 'lista', label: 'Lista' },
  { kind: 'linha', label: 'Números' },
  { kind: 'pilula', label: 'Pílulas' },
  { kind: 'anel', label: 'Anel' },
  { kind: 'mes', label: 'Mês' },
  { kind: 'numero', label: 'Destaque' },
];

/** As Pílulas já têm fundo próprio: a opção de fundo escuro não vale para elas. */
export const hasOwnBackground = (kind: StickerKind) => kind === 'pilula';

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
  /** Domingo a sábado: o nome do treino de cada dia ('' sem treino). */
  dayTitles: string[];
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
  sessions: { date: string; title: string }[],
  weeklyGoal: number,
): StickerData {
  const today = todayISO();
  const titles = new Map<string, string>();
  for (const x of sessions) if (x.date <= today && !titles.has(x.date)) titles.set(x.date, x.title);
  titles.set(s.date, s.title);
  const goal = Math.min(7, Math.max(1, weeklyGoal));
  const sunday = weekStart(s.date);
  const days = Array.from({ length: 7 }, (_, i) => addDays(sunday, i));
  const ym = s.date.slice(0, 7);
  const monthDays = [...titles.keys()].filter((d) => d.startsWith(ym)).map((d) => Number(d.slice(8)));
  return {
    ...s,
    week: days.map((d) => titles.has(d)),
    dayTitles: days.map((d) => titles.get(d) ?? ''),
    goal,
    streak: weeklyStreak(daysByWeek(titles.keys()), goal, s.date),
    monthDays,
  };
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
const DOW = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const DOW_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const DOW_LONG = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

/* ------------------------------------------------------------ Desenho */

const FONT = '"Inter Variable", -apple-system, BlinkMacSystemFont, system-ui, sans-serif';
/** Margem em volta do desenho, para a sombra não ser cortada. */
const PAD = 22;
/** Respiro dentro do cartão escuro (opção com fundo). */
const CARD_X = 20;
const CARD_Y = 18;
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

/** Corta com reticências até caber em `maxW`. */
function fit(ctx: CanvasRenderingContext2D, text: string, o: TextStyle, maxW: number): string {
  setText(ctx, o);
  let t = text;
  while (t.length > 1 && ctx.measureText(t).width > maxW) t = t.slice(0, -2) + '…';
  return t;
}

function write(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, o: TextStyle, maxW?: number): void {
  const t = maxW ? fit(ctx, text, o, maxW) : text;
  setText(ctx, o);
  ctx.fillText(t, x, y);
}

/** Sublinhado do dia do treino. */
function underline(ctx: CanvasRenderingContext2D, cx: number, y: number, w: number): void {
  ctx.fillStyle = WHITE;
  ctx.fillRect(cx - w / 2, y, w, 2);
}

function noShadow(ctx: CanvasRenderingContext2D): void {
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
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

/**
 * Círculo de um dia: branco com ✓ (treinou), contorno firme (passou sem treino) ou tracejado
 * (ainda não chegou).
 */
function dayDot(ctx: CanvasRenderingContext2D, cx: number, cy: number, d: number, state: 'on' | 'off' | 'future'): void {
  const r = d / 2;
  if (state === 'on') {
    ctx.fillStyle = WHITE;
    circle(ctx, cx, cy, r);
    ctx.fill();
    check(ctx, cx, cy, Math.round(d / 2), '#111113');
    return;
  }
  ctx.save();
  if (state === 'future') {
    ctx.strokeStyle = dim(0.6);
    ctx.lineWidth = 1.5;
    ctx.setLineDash([3.5, 3]);
  } else {
    ctx.strokeStyle = dim(0.8);
    ctx.lineWidth = 1.75;
  }
  circle(ctx, cx, cy, r - ctx.lineWidth / 2);
  ctx.stroke();
  ctx.restore();
}

function dayState(d: StickerData, i: number): 'on' | 'off' | 'future' {
  if (d.week[i]) return 'on';
  return addDays(weekStart(d.date), i) > todayISO() ? 'future' : 'off';
}

interface Spec {
  w: number;
  h: number;
  /** Desenha as próprias sombras (as Pílulas, que são etiquetas brancas). */
  ownShadow?: boolean;
  paint: (ctx: CanvasRenderingContext2D, S: number) => void;
}

const CAP: TextStyle = { size: 10, weight: 600, track: 0.14, color: dim(0.92) };

const specs: Record<StickerKind, (m: CanvasRenderingContext2D, d: StickerData) => Spec> = {
  // Os 7 dias da semana com ✓ nos que treinou.
  semana: (_m, d) => {
    const done = d.week.filter(Boolean).length;
    const dow = fromISODate(d.date).getDay();
    const w = 300;
    return {
      w,
      h: 128,
      paint: (ctx) => {
        write(ctx, caps(`Minha semana · ${done} de ${d.goal}`), w / 2, 11, { ...CAP, size: 11, align: 'center' });
        d.week.forEach((_, i) => {
          const cx = 7 + 17 + i * 42;
          dayDot(ctx, cx, 44, 34, dayState(d, i));
          write(ctx, DOW[i], cx, 80, { size: 11, weight: 600, color: i === dow ? WHITE : dim(0.85), align: 'center' });
          if (i === dow) underline(ctx, cx, 85, 10);
        });
        const line = d.minutes !== null ? `${d.title} · ${durShort(d.minutes)}` : d.title;
        write(ctx, line, w / 2, 114, { size: 13, weight: 500, align: 'center' }, w);
      },
    };
  },

  // A semana em pé: uma coluna estreita para o canto do Story.
  coluna: (m, d) => {
    const done = d.week.filter(Boolean).length;
    const dow = fromISODate(d.date).getDay();
    const BIG: TextStyle = { size: 30, weight: 300, track: -0.03 };
    const SMALL: TextStyle = { size: 13, weight: 600 };
    const a = String(done);
    const b = `/${d.goal}`;
    const bigW = textW(m, a, BIG) + textW(m, b, BIG) + 6 + textW(m, 'dias', SMALL);
    const w = Math.ceil(Math.max(30 + 12 + 30, textW(m, 'MINHA SEMANA', CAP), bigW));
    return {
      w,
      h: 62 + 7 * 38 - 8,
      paint: (ctx) => {
        write(ctx, 'MINHA SEMANA', 0, 10, CAP);
        write(ctx, a, 0, 46, BIG);
        const aw = textW(ctx, a, BIG);
        write(ctx, b, aw, 46, { ...BIG, color: dim(0.75) });
        write(ctx, 'dias', aw + textW(ctx, b, BIG) + 6, 46, SMALL);
        d.week.forEach((_, i) => {
          const cy = 62 + i * 38 + 15;
          write(ctx, DOW_SHORT[i], 0, cy + 4.5, { size: 13, weight: 600, color: i === dow ? WHITE : dim(0.88) });
          if (i === dow) {
            ctx.fillStyle = WHITE;
            ctx.fillRect(0, cy + 9, textW(ctx, DOW_SHORT[i], { size: 13, weight: 600 }), 2);
          }
          dayDot(ctx, 30 + 12 + 15, cy, 30, dayState(d, i));
        });
      },
    };
  },

  // A semana em pé, com o treino de cada dia.
  lista: (m, d) => {
    const done = d.week.filter(Boolean).length;
    const dow = fromISODate(d.date).getDay();
    const NAME: TextStyle = { size: 14, weight: 500 };
    const REST: TextStyle = { size: 13, weight: 500, color: dim(0.85) };
    const MAX_NAME = 230;
    const names = d.dayTitles.map((t, i) => {
      if (t) return { text: fit(m, t, NAME, MAX_NAME), style: NAME };
      return { text: dayState(d, i) === 'future' ? '' : 'Descanso', style: REST };
    });
    const parts = [d.date === todayISO() ? 'Hoje' : DOW_LONG[dow]];
    if (d.minutes !== null) parts.push(durShort(d.minutes));
    if (d.volume > 0) parts.push(`${num(d.volume, 0)} kg`);
    const footer = parts.join(' · ');
    const FOOT: TextStyle = { size: 13, weight: 500 };
    const head = `${done} de ${d.goal}`;
    const HEAD: TextStyle = { size: 13, weight: 600 };
    const left = 30 + 12 + 26 + 12;
    const w = Math.ceil(
      Math.max(
        left + Math.max(0, ...names.map((n) => textW(m, n.text, n.style))),
        textW(m, 'MINHA SEMANA', CAP) + 10 + textW(m, head, HEAD),
        textW(m, footer, FOOT),
      ),
    );
    const rowsTop = 24;
    const rowsEnd = rowsTop + 7 * 36 - 6;
    return {
      w,
      h: rowsEnd + 26,
      paint: (ctx) => {
        write(ctx, 'MINHA SEMANA', 0, 11, CAP);
        write(ctx, head, textW(ctx, 'MINHA SEMANA', CAP) + 10, 11, HEAD);
        names.forEach((n, i) => {
          const cy = rowsTop + i * 36 + 15;
          write(ctx, DOW_SHORT[i], 0, cy + 4.5, { size: 13, weight: 600, color: i === dow ? WHITE : dim(0.88) });
          if (i === dow) {
            ctx.fillStyle = WHITE;
            ctx.fillRect(0, cy + 9, textW(ctx, DOW_SHORT[i], { size: 13, weight: 600 }), 2);
          }
          dayDot(ctx, 30 + 12 + 13, cy, 26, dayState(d, i));
          if (n.text) write(ctx, n.text, left, cy + 5, n.style);
        });
        write(ctx, footer, 0, rowsEnd + 22, FOOT, w);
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
    const LAB: TextStyle = { ...CAP, size: 9, color: dim(0.9), align: 'center' };
    const cols = stats.map((s) => Math.max(textW(m, s.value, VAL), textW(m, caps(s.label), LAB)) + 36);
    const caption = caps(`${shortName(d.title)} · ${shortDate(d.date)}`);
    const total = cols.reduce((a, b) => a + b, 0);
    const w = Math.max(total, textW(m, caption, CAP));
    return {
      w,
      h: 68,
      paint: (ctx) => {
        write(ctx, caption, w / 2, 10, { ...CAP, align: 'center' }, w);
        let x = (w - total) / 2;
        stats.forEach((s, i) => {
          if (i > 0) {
            ctx.fillStyle = dim(0.5);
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
    const shadow = (ctx: CanvasRenderingContext2D, S: number, alpha: number) => {
      ctx.shadowColor = `rgba(0, 0, 0, ${alpha})`;
      ctx.shadowBlur = 24 * S;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 6 * S;
    };
    return {
      w,
      h: 84,
      ownShadow: true,
      paint: (ctx, S) => {
        let x = (w - w1) / 2;
        shadow(ctx, S, 0.25);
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
        shadow(ctx, S, 0.2);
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
      paint: (ctx) => {
        const cx = w / 2;
        const cy = 74;
        ctx.lineWidth = 7;
        ctx.strokeStyle = dim(0.32);
        circle(ctx, cx, cy, 66);
        ctx.stroke();
        if (done > 0) {
          ctx.strokeStyle = WHITE;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(cx, cy, 66, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, done / d.goal));
          ctx.stroke();
        }
        const x0 = cx - (aw + bw) / 2;
        write(ctx, a, x0, cy + 10, BIG);
        write(ctx, b, x0 + aw, cy + 10, { ...BIG, color: dim(0.62) });
        write(ctx, 'DIAS', cx, cy + 28, { ...CAP, size: 9, align: 'center' });
        write(ctx, done >= d.goal ? 'Meta da semana batida' : 'Meta da semana', cx, 182, { size: 13, weight: 500, align: 'center' });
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
      paint: (ctx) => {
        write(ctx, caps(monthName(mo)), 0, 11, CAP);
        const n = trained.size;
        write(ctx, `${n} ${n === 1 ? 'treino' : 'treinos'}`, w, 11, { size: 12, weight: 600, align: 'right' });
        for (let day = 1; day <= days; day++) {
          const i = first + day - 1;
          const x = (i % 7) * 24;
          const top = 26 + Math.floor(i / 7) * 24;
          if (trained.has(day)) {
            ctx.fillStyle = WHITE;
            roundRect(ctx, x, top, 18, 18, 5);
            ctx.fill();
          } else {
            // Passou sem treino: cinza médio com contorno fino. Ainda não chegou: só o contorno, fraco.
            if (day <= lastDay) {
              ctx.fillStyle = dim(0.34);
              roundRect(ctx, x, top, 18, 18, 5);
              ctx.fill();
            }
            ctx.strokeStyle = day > lastDay ? dim(0.4) : dim(0.45);
            ctx.lineWidth = 1;
            roundRect(ctx, x + 0.5, top + 0.5, 17, 17, 4.5);
            ctx.stroke();
          }
          if (day === sel) {
            ctx.strokeStyle = '#0a84ff';
            ctx.lineWidth = 2;
            roundRect(ctx, x - 2, top - 2, 22, 22, 6.5);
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
      paint: (ctx) => {
        write(ctx, big, w / 2, 60, BIG);
        write(ctx, label, w / 2, 86, { size: 13, weight: 500, align: 'center' });
        ctx.fillStyle = dim(0.7);
        ctx.fillRect(w / 2 - 14, 103, 28, 1.5);
        write(ctx, caption, w / 2, 132, { ...CAP, align: 'center' }, w);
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

/**
 * Pinta só a sombra de uma camada: a camada vai para fora da tela e a sombra é deslocada de volta
 * para o lugar. Assim dá para ter duas sombras (uma curta e outra larga) sem engrossar o desenho.
 */
function shadowOnly(ctx: CanvasRenderingContext2D, layer: HTMLCanvasElement, blur: number, alpha: number, dy: number): void {
  const off = layer.width + 200;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.shadowColor = `rgba(0, 0, 0, ${alpha})`;
  ctx.shadowBlur = blur;
  ctx.shadowOffsetX = off;
  ctx.shadowOffsetY = dy;
  ctx.drawImage(layer, -off, 0);
  ctx.restore();
}

/**
 * Desenha o adesivo num canvas transparente, `scale` vezes maior (3 = nítido no Story). Com
 * `background`, vai dentro de um cartão escuro meio transparente (legível em qualquer foto).
 */
export function renderSticker(
  kind: StickerKind,
  d: StickerData,
  scale = 3,
  background = false,
): { canvas: HTMLCanvasElement; width: number; height: number } {
  const measure = document.createElement('canvas').getContext('2d')!;
  const spec = specs[kind](measure, d);
  const card = background && !hasOwnBackground(kind);
  const padX = card ? CARD_X : PAD;
  const padY = card ? CARD_Y : PAD;
  const width = Math.ceil(spec.w + padX * 2);
  const height = Math.ceil(spec.h + padY * 2);
  const make = () => {
    const c = document.createElement('canvas');
    c.width = width * scale;
    c.height = height * scale;
    return c;
  };

  // O desenho numa camada, sem sombra.
  const layer = make();
  const lctx = layer.getContext('2d')!;
  lctx.scale(scale, scale);
  lctx.translate(padX, padY);
  lctx.textBaseline = 'alphabetic';
  spec.paint(lctx, scale);

  const canvas = make();
  const ctx = canvas.getContext('2d')!;
  const S = scale;
  if (card) {
    ctx.fillStyle = 'rgba(12, 12, 14, 0.4)';
    roundRect(ctx, 0, 0, canvas.width, canvas.height, 22 * S);
    ctx.fill();
    // No cartão, só uma sombra curta e leve.
    shadowOnly(ctx, layer, 2 * S, 0.22, 1 * S);
  } else if (!spec.ownShadow) {
    // Sombra dupla: curta e mais escura colada no desenho + larga e suave para fotos claras.
    shadowOnly(ctx, layer, 3 * S, 0.3, 1 * S);
    shadowOnly(ctx, layer, 12 * S, 0.22, 2 * S);
  }
  ctx.drawImage(layer, 0, 0);
  return { canvas, width, height };
}
