import { Icon } from './Icon';

/** Campo de busca com o X para limpar. */
export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="search">
      <Icon name="search" size={20} />
      <input type="search" placeholder={placeholder} aria-label={placeholder} autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} />
      {value && (
        <button type="button" className="icon-btn ghost" style={{ width: 32, minWidth: 32, height: 32 }} aria-label="Limpar busca" onClick={() => onChange('')}>
          <Icon name="x" size={18} />
        </button>
      )}
    </label>
  );
}
