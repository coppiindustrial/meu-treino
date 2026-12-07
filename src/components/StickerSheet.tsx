import { useEffect, useRef, useState } from 'react';
import {
  hasOwnBackground,
  renderSticker,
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

interface Png {
  url: string;
  blob: Blob;
  file: File;
  width: number;
  height: number;
}

const canCopy = () => typeof ClipboardItem !== 'undefined' && !!navigator.clipboard?.write;

/**
 * Janela "Adesivo do treino": escolhe o modelo, vê a prévia e copia (para colar no Story do
 * Instagram) ou abre a tela de compartilhar do iPhone. A imagem fica pronta antes do toque, porque
 * o iPhone só deixa compartilhar/copiar na hora do toque.
 */
export function StickerSheet({ open, onClose, data }: { open: boolean; onClose: () => void; data: StickerData | null }) {
  const { toast } = useDialogs();
  const [kind, setKind] = useState<StickerKind>(readKind);
  const [bg, setBg] = useState(readBg);
  const [hidden, setHidden] = useState<StickerPart[]>(readHidden);
  const [fonts, setFonts] = useState(false);
  const [png, setPng] = useState<Png | null>(null);
  const current = useRef<Png | null>(null);
  const dataKey = data ? JSON.stringify(data) : '';

  useEffect(() => {
    if (!open || fonts) return;
    let alive = true;
    void stickerFontsReady().then(() => alive && setFonts(true));
    return () => {
      alive = false;
    };
  }, [open, fonts]);

  useEffect(() => {
    if (!open || !fonts || !data) return;
    let alive = true;
    const { canvas, width, height } = renderSticker(kind, data, 3, bg, hidden);
    canvas.toBlob((blob) => {
      if (!alive || !blob) return;
      const next = { url: URL.createObjectURL(blob), blob, file: new File([blob], `meu-treino-${kind}.png`, { type: 'image/png' }), width, height };
      if (current.current) URL.revokeObjectURL(current.current.url);
      current.current = next;
      setPng(next);
    }, 'image/png');
    return () => {
      alive = false;
    };
  }, [open, fonts, kind, bg, hidden, dataKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(
    () => () => {
      if (current.current) URL.revokeObjectURL(current.current.url);
    },
    [],
  );

  const pick = (k: StickerKind) => {
    setKind(k);
    try {
      localStorage.setItem(LS_KIND, k);
    } catch {
      // sem armazenamento
    }
  };

  const parts = data ? stickerParts(kind, data) : [];
  const togglePart = (p: StickerPart) => {
    setHidden((list) => {
      const next = list.includes(p) ? list.filter((x) => x !== p) : [...list, p];
      try {
        localStorage.setItem(LS_HIDE, JSON.stringify(next));
      } catch {
        // sem armazenamento
      }
      return next;
    });
  };

  const toggleBg = () => {
    setBg((v) => {
      try {
        localStorage.setItem(LS_BG, v ? '0' : '1');
      } catch {
        // sem armazenamento
      }
      return !v;
    });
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

  return (
    <Sheet open={open} onClose={onClose} title="Adesivo do treino">
      <div className="stk">
        <div className="stk-preview">
          {png && <img src={png.url} alt="Prévia do adesivo" style={{ width: png.width, maxWidth: '100%' }} />}
        </div>

        <div className="stk-picks" role="radiogroup" aria-label="Modelo do adesivo" data-no-sheet-drag>
          {STICKERS.map((s) => (
            <button key={s.kind} type="button" role="radio" aria-checked={kind === s.kind} className={`stk-pick ${kind === s.kind ? 'on' : ''}`} onClick={() => pick(s.kind)}>
              {s.label}
            </button>
          ))}
        </div>

        {parts.length > 0 && (
          <div className="stk-show">
            <span className="small muted">Mostrar</span>
            <div className="stk-toggles">
              {parts.map((p) => {
                const on = !hidden.includes(p.key);
                return (
                  <button key={p.key} type="button" aria-pressed={on} className={`stk-tg ${on ? 'on' : ''}`} onClick={() => togglePart(p.key)}>
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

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
