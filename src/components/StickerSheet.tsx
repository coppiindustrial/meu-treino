import { useEffect, useRef, useState } from 'react';
import { hasOwnBackground, renderSticker, stickerFontsReady, STICKERS, type StickerData, type StickerKind } from '../lib/stickers';
import { useDialogs } from './Dialogs';
import { Icon } from './Icon';
import { Sheet } from './Sheet';

const LS_KIND = 'mt.sticker';
const LS_BG = 'mt.stickerBg';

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
    const { canvas, width, height } = renderSticker(kind, data, 3, bg);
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
  }, [open, fonts, kind, bg, dataKey]); // eslint-disable-line react-hooks/exhaustive-deps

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
