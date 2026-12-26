import { useState } from 'react';
import { GlassMenu } from './Glass';
import { Icon } from './Icon';

/**
 * Título de aba que também é menu: o nome da tela com a seta azul num círculo cinza. Tocar abre o vidro
 * com as telas daquela aba (Treinos: Rotinas | Todos os treinos; Progresso: Cargas | Corpo).
 */
export function TitleMenu<K extends string>({
  title,
  value,
  options,
  onChange,
  width,
}: {
  title: string;
  value: K;
  options: { key: K; label: string }[];
  onChange: (key: K) => void;
  width: number;
}) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <h1 className="h1">
        <button
          type="button"
          className="title-menu"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={(e) => {
            setAnchor(e.currentTarget);
            setOpen(true);
          }}
        >
          {title}
          <span className="title-arrow">
            <Icon name="down" size={18} stroke={2.6} />
          </span>
        </button>
      </h1>
      <GlassMenu
        open={open}
        anchor={anchor}
        onClose={() => setOpen(false)}
        align="left"
        width={width}
        label="Ver"
        options={options.map((o) => ({ key: o.key, label: o.label, checked: o.key === value, onSelect: () => onChange(o.key) }))}
      />
    </>
  );
}
