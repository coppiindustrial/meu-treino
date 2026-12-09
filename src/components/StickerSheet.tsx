import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  hasAccent,
  hasOwnBackground,
  renderSticker,
  STICKER_COLORS,
  stickerFontsReady,
  stickerParts,
  STICKERS,
  type StickerData,
  type StickerKind,
  type StickerPart,
} from '../lib/stickers';
import { useDialogs } from './Dialogs';
import { Icon } from './Icon';
import { Sheet } from './Sheet';

const LS_KIND = 'mt.sticker';
const LS_BG = 'mt.stickerBg';
const LS_HIDE = 'mt.stickerHide';
const LS_COLOR = 'mt.stickerColor';

/** Altura fixa da prévia (igual a `.stk-preview`): os adesivos maiores encolhem para caber. */
const BOX_H = 300;
/** Respiro entre o adesivo e a borda da prévia. */
const BOX_PAD = 18;
const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';

function readKind(): StickerKind {
  try {
    const v = localStorage.getItem(LS_KIND);
    return STICKERS.some((s) => s.kind === v) ? (v as StickerKind) : 'semana';
  } catch {
    return 'semana';
  }
}

function readBg(): boolean {
  try {
    return localStorage.getItem(LS_BG) === '1';
  } catch {
    return false;
  }
}

/** Partes escondidas (valem para todos os modelos: esconder o nome esconde em todos). */
function readHidden(): StickerPart[] {
  try {
    const v = JSON.parse(localStorage.getItem(LS_HIDE) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is StickerPart => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function readColor(): string {
  try {
    const v = localStorage.getItem(LS_COLOR);
    return STICKER_COLORS.some((c) => c.color === v) ? (v as string) : STICKER_COLORS[0].color;
  } catch {
    return STICKER_COLORS[0].color;
  }
}

function save(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // sem armazenamento
  }
}

interface Png {
  url: string;
  blob: Blob;
  file: File;
}

const canCopy = () => typeof ClipboardItem !== 'undefined' && !!navigator.clipboard?.write;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Um adesivo do carrossel. Quando o desenho muda (cor, fundo ou partes), o novo aparece crescendo
 * de leve por cima do antigo, que some; nada pula.
 */
function StickerSlide({ canvas, width, height, boxW, active }: { canvas: HTMLCanvasElement; width: number; height: number; boxW: number; active: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box || !boxW) return;
    const f = Math.min(1, (boxW - BOX_PAD * 2) / width, (BOX_H - BOX_PAD * 2) / height);
    canvas.style.width = `${width * f}px`;
    canvas.style.height = `${height * f}px`;
    const olds = [...box.children].filter((c) => c !== canvas) as HTMLElement[];
    if (canvas.parentElement !== box) box.append(canvas);
    if (!olds.length) return;
    if (!active || calm()) {
      olds.forEach((o) => o.remove());
      return;
    }
    canvas.animate([{ opacity: 0, transform: 'scale(0.94)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 340, easing: EASE });
    olds.forEach((o) => {
      o.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(1.03)' }], { duration: 200, easing: 'ease-out', fill: 'forwards' }).onfinish = () => o.remove();
    });
  }, [canvas, width, height, boxW, active]);
  return <div ref={ref} className="stk-slide" role="img" aria-hidden={!active} />;
}

/**
 * Janela "Adesivo do treino": escolhe o modelo (tocando no nome ou arrastando a prévia, como um
 * carrossel), a cor e o que mostrar, e copia (para colar no Story do Instagram) ou abre a tela de
 * compartilhar do iPhone. A imagem fica pronta antes do toque, porque o iPhone só deixa
 * compartilhar/copiar na hora do toque.
 */
export function StickerSheet({ open, onClose, data }: { open: boolean; onClose: () => void; data: StickerData | null }) {
  const { toast } = useDialogs();
  const [kind, setKind] = useState<StickerKind>(readKind);
  const [bg, setBg] = useState(readBg);
  const [hidden, setHidden] = useState<StickerPart[]>(readHidden);
  const [color, setColor] = useState(readColor);
  const [fonts, setFonts] = useState(false);
  const [png, setPng] = useState<Png | null>(null);
  const [boxW, setBoxW] = useState(0);
  const [dot, setDot] = useState(0);
  const current = useRef<Png | null>(null);
  const track = useRef<HTMLDivElement | null>(null);
  const picks = useRef<HTMLDivElement>(null);
  const settle = useRef(0);
  /** Modelo para onde o carrossel está deslizando sozinho (depois de tocar no nome). */
  const aiming = useRef<number | null>(null);
  const observer = useRef<ResizeObserver | null>(null);
  const dataKey = data ? JSON.stringify(data) : '';
  const idx = Math.max(0, STICKERS.findIndex((s) => s.kind === kind));

  useEffect(() => {
    if (!open || fonts) return;
    let alive = true;
    void stickerFontsReady().then(() => alive && setFonts(true));
    return () => {
      alive = false;
    };
  }, [open, fonts]);

  // Todos os modelos desenhados (o carrossel mostra os vizinhos ao arrastar).
  const shots = useMemo(
    () => (open && fonts && data ? STICKERS.map((s) => renderSticker(s.kind, data, 3, bg, hidden, color)) : null),
    [open, fonts, bg, hidden, color, dataKey], // eslint-disable-line react-hooks/exhaustive-deps
  );

  useEffect(() => {
    if (!shots) return;
    let alive = true;
    shots[idx].canvas.toBlob((blob) => {
      if (!alive || !blob) return;
      const next = { url: URL.createObjectURL(blob), blob, file: new File([blob], `meu-treino-${kind}.png`, { type: 'image/png' }) };
      if (current.current) URL.revokeObjectURL(current.current.url);
      current.current = next;
      setPng(next);
    }, 'image/png');
    return () => {
      alive = false;
    };
  }, [shots, idx, kind]);

  useEffect(
    () => () => {
      if (current.current) URL.revokeObjectURL(current.current.url);
      clearTimeout(settle.current);
    },
    [],
  );

  // Largura da prévia (o carrossel anda de uma largura por modelo).
  const trackRef = useCallback((el: HTMLDivElement | null) => {
    track.current = el;
    observer.current?.disconnect();
    observer.current = null;
    if (!el) return;
    observer.current = new ResizeObserver(() => setBoxW(el.clientWidth));
    observer.current.observe(el);
    setBoxW(el.clientWidth);
  }, []);

  // Ao abrir (ou mudar a largura), já no modelo escolhido, sem animar.
  useLayoutEffect(() => {
    const t = track.current;
    if (!t || !boxW) return;
    t.scrollLeft = idx * boxW;
    setDot(idx);
  }, [boxW, shots === null]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tocou no nome do modelo: desliza até ele e centraliza o nome.
  useEffect(() => {
    const t = track.current;
    if (t && boxW && Math.abs(t.scrollLeft - idx * boxW) > 1) {
      aiming.current = idx;
      t.scrollTo({ left: idx * boxW, behavior: calm() ? 'auto' : 'smooth' });
    }
    const row = picks.current;
    const chip = row?.children[idx] as HTMLElement | undefined;
    if (row && chip) row.scrollTo({ left: chip.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2, behavior: calm() ? 'auto' : 'smooth' });
  }, [idx, boxW]);

  const pick = (k: StickerKind) => {
    setKind(k);
    save(LS_KIND, k);
  };

  // Arrastou a prévia: a bolinha acompanha na hora; o modelo muda quando o carrossel para.
  // Enquanto desliza sozinho até o modelo tocado, não escolhe os do meio do caminho.
  const onScroll = () => {
    const t = track.current;
    if (!t || !boxW) return;
    const i = Math.min(STICKERS.length - 1, Math.max(0, Math.round(t.scrollLeft / boxW)));
    setDot(i);
    clearTimeout(settle.current);
    if (aiming.current !== null) {
      if (Math.abs(t.scrollLeft - aiming.current * boxW) < 2) aiming.current = null;
      return;
    }
    settle.current = window.setTimeout(() => {
      if (STICKERS[i].kind !== kind) pick(STICKERS[i].kind);
    }, 90);
  };

  const parts = data ? stickerParts(kind, data) : [];
  const togglePart = (p: StickerPart) => {
    setHidden((list) => {
      const next = list.includes(p) ? list.filter((x) => x !== p) : [...list, p];
      save(LS_HIDE, JSON.stringify(next));
      return next;
    });
  };

  const toggleBg = () => {
    setBg((v) => {
      save(LS_BG, v ? '0' : '1');
      return !v;
    });
  };

  const pickColor = (c: string) => {
    setColor(c);
    save(LS_COLOR, c);
  };

  const copy = async () => {
    if (!png) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png.blob })]);
      toast('Adesivo copiado. No Story, toque na tela e escolha Colar.');
    } catch {
      toast('Não deu para copiar. Use Compartilhar e escolha Copiar.');
    }
  };

  const share = async () => {
    if (!png) return;
    if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [png.file] })) {
      try {
        await navigator.share({ files: [png.file] });
      } catch {
        // fechou a tela de compartilhar
      }
      return;
    }
    // Computador: baixa a imagem.
    const a = document.createElement('a');
    a.href = png.url;
    a.download = png.file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const colored = hasAccent(kind);

  return (
    <Sheet open={open} onClose={onClose} title="Adesivo do treino">
      <div className="stk">
        <div className="stk-preview">
          <div className="stk-track" ref={trackRef} onScroll={onScroll} onTouchStart={() => (aiming.current = null)} onPointerDown={() => (aiming.current = null)} data-no-sheet-drag aria-label="Prévia do adesivo">
            {shots?.map((s, i) => (
              <StickerSlide key={STICKERS[i].kind} canvas={s.canvas} width={s.width} height={s.height} boxW={boxW} active={i === idx} />
            ))}
          </div>
          <div className="stk-dots" aria-hidden="true">
            {STICKERS.map((s, i) => (
              <i key={s.kind} className={i === dot ? 'on' : ''} />
            ))}
          </div>
        </div>

        <div className="stk-picks" ref={picks} role="radiogroup" aria-label="Modelo do adesivo" data-no-sheet-drag>
          {STICKERS.map((s) => (
            <button key={s.kind} type="button" role="radio" aria-checked={kind === s.kind} className={`stk-pick ${kind === s.kind ? 'on' : ''}`} onClick={() => pick(s.kind)}>
              {s.label}
            </button>
          ))}
        </div>

        {/* Nos modelos só brancos a linha se fecha devagar, sem deixar buraco. */}
        <div className={`stk-colors ${colored ? '' : 'off'}`} role="radiogroup" aria-label="Cor do adesivo" aria-hidden={!colored}>
          <span className="small muted">Cor</span>
          {STICKER_COLORS.map((c) => (
            <button
              key={c.color}
              type="button"
              role="radio"
              aria-checked={color === c.color}
              aria-label={c.label}
              tabIndex={colored ? 0 : -1}
              className={`stk-color ${color === c.color ? 'on' : ''}`}
              style={{ '--c': c.color } as CSSProperties}
              onClick={() => pickColor(c.color)}
            >
              <i />
            </button>
          ))}
        </div>

        <div className="stk-show">
          <span className="small muted">Mostrar</span>
          <div key={kind} className="stk-toggles" data-no-sheet-drag>
            {parts.length === 0 ? (
              <span className="stk-none">Este modelo não tem partes para esconder</span>
            ) : (
              parts.map((p) => {
                const on = !hidden.includes(p.key);
                return (
                  <button key={p.key} type="button" aria-pressed={on} className={`stk-tg ${on ? 'on' : ''}`} onClick={() => togglePart(p.key)}>
                    {p.label}
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className={`stk-bg ${hasOwnBackground(kind) ? 'off' : ''}`}>
          <span className="col grow">
            <span>Fundo escuro</span>
            <span className="tiny muted">{hasOwnBackground(kind) ? 'As pílulas já têm fundo' : 'Fica legível em qualquer foto, até nas claras'}</span>
          </span>
          <button type="button" role="switch" aria-checked={bg && !hasOwnBackground(kind)} aria-label="Fundo escuro" className="switch" disabled={hasOwnBackground(kind)} onClick={toggleBg}>
            <span />
          </button>
        </div>

        <div className="stk-actions">
          {canCopy() && (
            <button type="button" className="btn soft" disabled={!png} onClick={copy}>
              <Icon name="copy" />
              Copiar
            </button>
          )}
          <button type="button" className="btn primary" disabled={!png} onClick={share}>
            <Icon name="upload" />
            Compartilhar
          </button>
        </div>
        <p className="stk-hint">
          Copie, abra o Story do Instagram, tire ou escolha a foto e cole: o adesivo fica por cima e dá para mover e mudar o tamanho.
        </p>
      </div>
    </Sheet>
  );
}
