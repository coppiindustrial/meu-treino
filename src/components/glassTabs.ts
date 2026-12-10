/**
 * Menu de abas escuro (versão "D2" do protótipo, inspirada no Hevy e na Liquid Glass UI):
 * a aba ativa abre e mostra o nome ao lado do ícone, dentro de uma bolha preta; as outras ficam só
 * com o ícone e dividem o resto da largura. Ao trocar de aba, a bolha vira uma lente de vidro
 * transparente: anda até a aba nova, aumenta e pinta de azul o que passa por baixo dela, e assenta
 * de novo como bolha. Dá para encostar e arrastar o dedo pelo menu (a lente segue o dedo).
 * Tudo com molas em JS (requestAnimationFrame), sem re-renderizar o React.
 */

const PAD = 5; // folga entre o vidro do menu e as abas
const GAP = 4; // espaço entre as abas
const LABEL_GAP = 6; // ícone → nome na aba ativa
const SIDE = 4; // a aba ativa cresce o nome + LABEL_GAP + SIDE
const LENS = { growW: 8, growH: 10, mag: 0.12 }; // a lente incha um pouco e aumenta o que está embaixo

// Molas do protótipo, um pouco mais rápidas (rigidez × 1,25², amortecimento × 1,25: balançam igual).
const SPEED = 1.25;
const spring = (k: number, c: number) => ({ k: k * SPEED * SPEED, c: c * SPEED });
const SLIDE = spring(230, 24); // indo até a aba
const FOLLOW = spring(900, 60); // seguindo o dedo
const WIDTH = spring(260, 28); // largura da bolha
const OPEN = spring(260, 30); // nome abrindo/fechando
const SWELL = spring(420, 30); // bolha ↔ lente
// Num toque rápido a lente fica acesa pelo menos este tempo.
const MIN_LENS_MS = 260;

function step(p: number, v: number, target: number, k: number, c: number, dt: number): [number, number] {
  const nv = v + (-k * (p - target) - c * v) * dt;
  return [p + nv * dt, nv];
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const pos = (v: number) => Math.max(0, v);

export class GlassTabs {
  private tabs: HTMLElement[] = [];
  private labels: HTMLElement[] = [];
  private ghosts: HTMLElement[] = [];
  private ghostLabels: HTMLElement[] = [];
  private bubble: HTMLElement;
  private glass: HTMLElement;
  private lens: HTMLElement;
  private ghostLayer: HTMLElement;
  private ghostInner: HTMLElement;
  private labelW: number[] = [];

  private sel = 0;
  private open: number[];
  private vopen: number[];
  private x = 0;
  private vx = 0;
  private w = 0;
  private vw = 0;
  private s = 0; // 0 = bolha, 1 = lente de vidro
  private vs = 0;
  private held = false;
  private fx = 0;
  private lensUntil = 0;
  private raf: number | null = null;
  private last = 0;
  private readonly reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  constructor(
    private readonly row: HTMLElement,
    private readonly count: number,
  ) {
    const all = (sel: string) => Array.from(row.querySelectorAll<HTMLElement>(sel));
    const one = (sel: string) => row.querySelector<HTMLElement>(sel)!;
    this.tabs = all(':scope > .tab');
    this.labels = this.tabs.map((t) => t.querySelector<HTMLElement>('.tab-label')!);
    this.ghosts = all('.tab-ghost');
    this.ghostLabels = this.ghosts.map((t) => t.querySelector<HTMLElement>('.tab-label')!);
    this.bubble = one('.tab-bubble');
    this.glass = one('.tab-glass');
    this.lens = one('.tab-lens');
    this.ghostLayer = one('.tab-ghosts');
    this.ghostInner = one('.tab-ghosts-in');
    this.open = Array.from({ length: count }, () => 0);
    this.vopen = Array.from({ length: count }, () => 0);
    this.measure();
  }

  /** Largura de cada nome (muda quando a fonte termina de carregar). */
  private measure(): void {
    this.labelW = this.labels.map((l) => (l.firstElementChild as HTMLElement | null)?.getBoundingClientRect().width ?? 0);
  }

  private extra(i: number): number {
    return (this.labelW[i] ?? 0) + LABEL_GAP + SIDE;
  }

  /** Largura de uma aba fechada, quando as abertas somam `opened` a mais. */
  private unit(opened: number): number {
    return (this.row.clientWidth - 2 * PAD - (this.count - 1) * GAP - opened) / this.count;
  }

  /** Onde a bolha assenta quando a aba i está aberta. */
  private target(i: number) {
    const u = this.unit(this.extra(i));
    const w = u + this.extra(i);
    return { cx: PAD + i * (u + GAP) + w / 2, w };
  }

  private layout() {
    let opened = 0;
    for (let i = 0; i < this.count; i++) opened += this.extra(i) * pos(this.open[i]);
    const u = this.unit(opened);
    const xs: number[] = [];
    const ws: number[] = [];
    let x = PAD;
    for (let i = 0; i < this.count; i++) {
      const w = u + this.extra(i) * pos(this.open[i]);
      xs.push(x);
      ws.push(w);
      x += w + GAP;
    }
    return { xs, ws };
  }

  nearest(px: number): number {
    const { xs, ws } = this.layout();
    let best = 0;
    let d = Infinity;
    xs.forEach((x, i) => {
      const dd = Math.abs(x + ws[i] / 2 - px);
      if (dd < d) {
        d = dd;
        best = i;
      }
    });
    return best;
  }

  /** Coloca a bolha na aba, sem animação (início). */
  snap(i: number): void {
    this.sel = i;
    this.open = this.open.map((_, k) => (k === i ? 1 : 0));
    this.vopen = this.vopen.map(() => 0);
    const t = this.target(i);
    Object.assign(this, { x: t.cx, w: t.w, vx: 0, vw: 0, s: 0, vs: 0 });
    this.draw();
  }

  /** A tela ou a fonte mudou de tamanho: mede de novo e, parada, a bolha acompanha. */
  resize(): void {
    this.measure();
    if (this.raf === null && !this.held) {
      this.snap(this.sel);
      return;
    }
    this.draw();
  }

  /** Vai até a aba (ex.: a tela mudou por outro caminho). */
  settle(i: number): void {
    this.sel = i;
    this.kick();
  }

  /** Dedo encostou: a bolha vira lente e vai para baixo do dedo. */
  press(x: number): void {
    this.held = true;
    this.lensUntil = performance.now() + MIN_LENS_MS;
    this.move(x);
  }

  move(x: number): void {
    const { xs, ws } = this.layout();
    const n = this.count - 1;
    this.fx = clamp(x, xs[0] + ws[0] / 2, xs[n] + ws[n] / 2);
    this.kick();
  }

  /** Dedo saiu: a aba escolhida abre e a lente vai até ela. */
  release(i: number): void {
    this.held = false;
    this.sel = i;
    this.kick();
  }

  destroy(): void {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = null;
  }

  private kick(): void {
    if (this.reduce) {
      if (!this.held) this.snap(this.sel);
      return;
    }
    if (this.raf) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  private frame = (now: number): void => {
    const dt = Math.min(1 / 30, Math.max(1 / 240, (now - this.last) / 1000));
    this.last = now;
    const tg = this.target(this.sel);
    const tx = this.held ? this.fx : tg.cx;
    const m = this.held ? FOLLOW : SLIDE;
    // Passos pequenos (até 1/240 s): as molas continuam estáveis mesmo se o aparelho pular quadros.
    for (let rem = dt; rem > 1e-6; rem -= 1 / 240) {
      const h = Math.min(rem, 1 / 240);
      [this.x, this.vx] = step(this.x, this.vx, tx, m.k, m.c, h);
      [this.w, this.vw] = step(this.w, this.vw, tg.w, WIDTH.k, WIDTH.c, h);
      for (let i = 0; i < this.count; i++) {
        [this.open[i], this.vopen[i]] = step(this.open[i], this.vopen[i], i === this.sel ? 1 : 0, OPEN.k, OPEN.c, h);
      }
      // Vidro enquanto o dedo está no menu ou a bolha ainda está longe da aba.
      const glass = this.held || now < this.lensUntil || Math.abs(this.x - tg.cx) > 0.06 * tg.w;
      [this.s, this.vs] = step(this.s, this.vs, glass ? 1 : 0, SWELL.k, SWELL.c, h);
    }
    const still =
      !this.held &&
      now >= this.lensUntil &&
      Math.abs(this.x - tg.cx) < 0.2 &&
      Math.abs(this.vx) < 4 &&
      Math.abs(this.w - tg.w) < 0.2 &&
      Math.abs(this.s) < 0.004 &&
      Math.abs(this.vs) < 0.05 &&
      this.open.every((o, i) => Math.abs(o - (i === this.sel ? 1 : 0)) < 0.003);
    if (still) {
      this.raf = null;
      this.snap(this.sel);
      return;
    }
    this.draw();
    this.raf = requestAnimationFrame(this.frame);
  };

  private draw(): void {
    const W = this.row.clientWidth;
    const H = this.row.clientHeight;
    if (!W) return;
    const { xs, ws } = this.layout();
    for (let i = 0; i < this.count; i++) {
      const o = clamp(this.open[i], 0, 1);
      for (const el of [this.tabs[i], this.ghosts[i]]) {
        if (!el) continue;
        el.style.left = `${xs[i]}px`;
        el.style.width = `${ws[i]}px`;
      }
      for (const lab of [this.labels[i], this.ghostLabels[i]]) {
        if (!lab) continue;
        lab.style.maxWidth = `${((this.labelW[i] ?? 0) + 1) * o}px`;
        lab.style.marginLeft = `${LABEL_GAP * o}px`;
        lab.style.opacity = String(o);
      }
    }
    const p = clamp(this.s, -0.12, 1.15);
    const pc = clamp(this.s, 0, 1);
    const lw = this.w + LENS.growW * p;
    const lh = H - 2 * PAD + LENS.growH * p;
    const ll = this.x - lw / 2;
    const lt = PAD - (LENS.growH * p) / 2;
    for (const el of [this.bubble, this.glass, this.lens]) {
      el.style.width = `${lw}px`;
      el.style.height = `${lh}px`;
      el.style.transform = `translate3d(${ll}px, ${lt}px, 0)`;
    }
    this.bubble.style.opacity = String(1 - Math.min(1, pc * 1.6));
    this.glass.style.opacity = String(pc);
    this.lens.style.opacity = String(pc);
    // O azul só aparece onde a bolha/lente está: uma cópia das abas recortada no formato dela.
    const clip = `inset(${pos(lt)}px ${pos(W - ll - lw)}px ${pos(H - lt - lh)}px ${pos(ll)}px round ${lh / 2}px)`;
    this.ghostLayer.style.clipPath = clip;
    this.ghostLayer.style.setProperty('-webkit-clip-path', clip);
    this.ghostInner.style.transform = pc > 0.001 ? `scale(${(1 + LENS.mag * pc).toFixed(4)})` : '';
    this.ghostInner.style.transformOrigin = `${this.x}px ${H / 2}px`;
  }
}
