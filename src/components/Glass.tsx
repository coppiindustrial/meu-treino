import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { addDays, fromISODate, monthName, toISODate } from '../lib/format';
import { Icon, type IconName } from './Icon';

/** Tempo da animação de fechar (igual ao CSS de .gpop.out). */
const OUT_MS = 200;
const MARGIN = 12;

/**
 * Janela de vidro que nasce do elemento tocado (cresce a partir dele, com mola) e some ao tocar fora.
 * Abre embaixo do elemento; se não couber, abre em cima.
 */
export function GlassPopover({
  open,
  anchor,
  onClose,
  align = 'right',
  width = 345,
  label,
  children,
}: {
  open: boolean;
  anchor: HTMLElement | null;
  onClose: () => void;
  /** Lado do elemento em que a janela se alinha. */
  align?: 'right' | 'left' | 'center';
  /** Largura em px, ou "anchor" para ter a mesma largura do que foi tocado.
      Nunca fica mais estreita que o que foi tocado: um botão largo dá a largura dele ao menu. */
  width?: number | 'anchor';
  label?: string;
  children: ReactNode;
}) {
  // Continua na tela durante a animação de fechar.
  const [shown, setShown] = useState(open);
  const [leaving, setLeaving] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; w: number; origin: string } | null>(null);

  useEffect(() => {
    if (open) {
      setShown(true);
      setLeaving(false);
      return;
    }
    if (!shown) return;
    setLeaving(true);
    const t = setTimeout(() => {
      setShown(false);
      setLeaving(false);
      setPos(null);
    }, OUT_MS);
    return () => clearTimeout(t);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // Posição: medida depois de montar, para saber a altura da janela.
  useLayoutEffect(() => {
    if (!open || !anchor || !panel.current) return;
    const r = anchor.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    // Largura visível do que foi tocado: uma linha que vai até a borda da tela conta com a mesma margem dos dois lados.
    const aw = Math.min(r.width, vw - r.left - Math.max(MARGIN, r.left));
    const w = Math.min(width === 'anchor' ? aw : Math.max(width, aw), vw - MARGIN * 2);
    const h = panel.current.offsetHeight;
    // Da largura do botão: alinhado às bordas dele.
    let left = w === aw ? r.left : align === 'right' ? r.right - w : align === 'left' ? r.left : r.left + r.width / 2 - w / 2;
    left = Math.max(MARGIN, Math.min(left, vw - w - MARGIN));
    const below = r.bottom + 8 + h <= vh - MARGIN || r.top - 8 - h < MARGIN;
    const top = below ? Math.min(r.bottom + 8, vh - h - MARGIN) : r.top - 8 - h;
    const ox = Math.max(0, Math.min(w, r.left + r.width / 2 - left));
    setPos({ left, top: Math.max(MARGIN, top), w, origin: `${ox}px ${below ? '0' : '100%'}` });
    // `shown` entra aqui: no primeiro quadro a janela ainda não existe para ser medida.
  }, [open, shown, anchor, width, align]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!shown) return null;
  return createPortal(
    <>
      <div className={`gpop-dim ${leaving ? 'out' : ''}`} onClick={onClose} onTouchMove={(e) => e.preventDefault()} />
      <div
        ref={panel}
        role="dialog"
        aria-label={label}
        className={`gpop ${pos ? 'in' : ''} ${leaving ? 'out' : ''}`}
        style={
          pos
            ? { left: pos.left, top: pos.top, width: pos.w, transformOrigin: pos.origin }
            : { left: MARGIN, top: -9999, width: typeof width === 'number' ? Math.min(width, window.innerWidth - MARGIN * 2) : undefined }
        }
      >
        {children}
      </div>
    </>,
    document.body,
  );
}

export interface GlassOption {
  key: string;
  label: string;
  sub?: string;
  icon?: IconName;
  checked?: boolean;
  onSelect: () => void;
}

/** Menu de vidro: opções com ícone num círculo e o ✓ na escolhida. */
export function GlassMenu({
  open,
  anchor,
  onClose,
  options,
  align,
  width = 300,
  label,
}: {
  open: boolean;
  anchor: HTMLElement | null;
  onClose: () => void;
  options: GlassOption[];
  align?: 'right' | 'left' | 'center';
  width?: number | 'anchor';
  label?: string;
}) {
  return (
    <GlassPopover open={open} anchor={anchor} onClose={onClose} align={align} width={width} label={label}>
      <div className="gmenu">
        {options.map((o) => (
          <button
            key={o.key}
            type="button"
            className="gmenu-item"
            aria-pressed={o.checked}
            onClick={() => {
              o.onSelect();
              onClose();
            }}
          >
            {o.icon && (
              <span className="gmenu-icon">
                <Icon name={o.icon} size={18} stroke={1.8} />
              </span>
            )}
            <span className="gmenu-text">
              <span>{o.label}</span>
              {o.sub && <span className="gmenu-sub">{o.sub}</span>}
            </span>
            {o.checked && <Icon name="check" size={18} stroke={2.6} color="var(--accent)" />}
          </button>
        ))}
      </div>
    </GlassPopover>
  );
}

const WEEK_LETTERS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

/** Calendário de vidro que nasce da data tocada. Pontinho verde nos dias de `marked`. */
export function DatePopover({
  open,
  anchor,
  onClose,
  value,
  onChange,
  max,
  marked,
}: {
  open: boolean;
  anchor: HTMLElement | null;
  onClose: () => void;
  /** AAAA-MM-DD */
  value: string;
  onChange: (iso: string) => void;
  max?: string;
  marked?: Set<string>;
}) {
  const [view, setView] = useState(() => monthOf(value));
  // Toda vez que abre, começa no mês da data escolhida.
  useEffect(() => {
    if (open) setView(monthOf(value));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const first = new Date(view.y, view.m, 1);
  const days = new Date(view.y, view.m + 1, 0).getDate();
  const today = toISODate(new Date());
  const canNext = !max || toISODate(new Date(view.y, view.m + 1, 1)) <= max;
  const shift = (n: number) => {
    const d = new Date(view.y, view.m + n, 1);
    setView({ y: d.getFullYear(), m: d.getMonth() });
  };
  const quick = (iso: string) => {
    onChange(iso);
    setView(monthOf(iso));
  };
  const title = monthName(view.m);

  return (
    <GlassPopover open={open} anchor={anchor} onClose={onClose} width="anchor" label="Escolher a data">
      <div className="gcal">
        <div className="gcal-head">
          <b>
            {title.charAt(0).toUpperCase()}
            {title.slice(1)} de {view.y}
          </b>
          <span className="gcal-nav">
            <button type="button" className="glass circle sm" aria-label="Mês anterior" onClick={() => shift(-1)}>
              <Icon name="back" size={18} />
            </button>
            <button type="button" className="glass circle sm" aria-label="Próximo mês" disabled={!canNext} onClick={() => shift(1)}>
              <Icon name="next" size={18} />
            </button>
          </span>
        </div>
        <div className="gcal-week">
          {WEEK_LETTERS.map((l, i) => (
            <span key={i}>{l}</span>
          ))}
        </div>
        <div className="gcal-days" key={`${view.y}-${view.m}`}>
          {Array.from({ length: first.getDay() }, (_, i) => (
            <span key={`e${i}`} />
          ))}
          {Array.from({ length: days }, (_, i) => {
            const iso = toISODate(new Date(view.y, view.m, i + 1));
            const off = !!max && iso > max;
            const cls = [iso === value ? 'sel' : '', iso === today ? 'today' : '', marked?.has(iso) ? 'mark' : ''].join(' ');
            return (
              <button key={iso} type="button" className={cls} disabled={off} aria-pressed={iso === value} onClick={() => onChange(iso)}>
                <span>{i + 1}</span>
              </button>
            );
          })}
        </div>
        <div className="gcal-foot">
          <button type="button" className="glass pill" onClick={() => quick(max && today > max ? max : today)}>
            Hoje
          </button>
          <button type="button" className="glass pill" onClick={() => quick(addDays(today, -1))}>
            Ontem
          </button>
          <button type="button" className="pill-primary" onClick={onClose}>
            Pronto
          </button>
        </div>
      </div>
    </GlassPopover>
  );
}

function monthOf(iso: string): { y: number; m: number } {
  const d = fromISODate(iso);
  return { y: d.getFullYear(), m: d.getMonth() };
}

/**
 * Menu de vidro da foto: "Tirar foto" abre a câmera direto; "Escolher da fototeca" abre a escolha do iPhone
 * (o iPhone ainda mostra o menuzinho dele nesse caso; um site não consegue pular).
 */
export function PhotoMenu({
  open,
  anchor,
  onClose,
  onFile,
  align = 'center',
  capture = 'environment',
  onRemove,
}: {
  open: boolean;
  anchor: HTMLElement | null;
  onClose: () => void;
  onFile: (file: File) => void;
  align?: 'right' | 'left' | 'center';
  /** Câmera de trás (fotos do corpo) ou da frente (foto do perfil). */
  capture?: 'environment' | 'user';
  /** Mostra "Remover foto" quando já tem uma. */
  onRemove?: () => void;
}) {
  const camera = useRef<HTMLInputElement>(null);
  const library = useRef<HTMLInputElement>(null);
  const take = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (f) onFile(f);
  };
  return (
    <>
      <GlassMenu
        open={open}
        anchor={anchor}
        onClose={onClose}
        align={align}
        width={280}
        label="Foto"
        options={[
          { key: 'cam', icon: 'camera', label: 'Tirar foto', onSelect: () => camera.current?.click() },
          { key: 'lib', icon: 'image', label: 'Escolher da fototeca', onSelect: () => library.current?.click() },
          ...(onRemove ? [{ key: 'del', icon: 'x' as const, label: 'Remover foto', onSelect: onRemove }] : []),
        ]}
      />
      <input ref={camera} type="file" accept="image/*" capture={capture} hidden onChange={take} />
      <input ref={library} type="file" accept="image/*" hidden onChange={take} />
    </>
  );
}
