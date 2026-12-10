import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Icon, type IconName } from './Icon';
import { Sheet } from './Sheet';

export interface Action {
  icon: IconName;
  label: string;
  /** Explicação curta em cinza, embaixo do nome (só quando ajuda). */
  sub?: string;
  danger?: boolean;
  hidden?: boolean;
  onClick: () => void;
}

/** Grupo arredondado das opções de um menu (o "Excluir" vai num grupo próprio, embaixo). */
export function MenuGroup({ children }: { children: ReactNode }) {
  return <div className="menu-group">{children}</div>;
}

/** Uma opção do menu: ícone simples num círculo leve, nome e, se precisar, a explicação. */
export function MenuItem({
  icon,
  label,
  sub,
  danger,
  to,
  onClick,
}: {
  icon: IconName;
  label: string;
  sub?: string;
  danger?: boolean;
  /** Abre outra tela em vez de fazer uma ação. */
  to?: string;
  onClick?: () => void;
}) {
  const cls = `menu-item${danger ? ' danger' : ''}`;
  const inner = (
    <>
      <span className="menu-icon">
        <Icon name={icon} size={18} stroke={1.8} />
      </span>
      <span className="menu-text">
        <span>{label}</span>
        {sub && <span className="menu-sub">{sub}</span>}
      </span>
    </>
  );
  return to ? (
    <Link to={to} className={cls} onClick={onClick}>
      {inner}
    </Link>
  ) : (
    <button type="button" className={cls} onClick={onClick}>
      {inner}
    </button>
  );
}

/** Menu de opções: nome em cima, opções num grupo e o "Excluir" separado, em vermelho. */
export function ActionMenu({
  open,
  onClose,
  title,
  actions,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  actions: Action[];
}) {
  const visible = actions.filter((a) => !a.hidden);
  const normal = visible.filter((a) => !a.danger);
  const danger = visible.filter((a) => a.danger);
  const item = (a: Action) => (
    <MenuItem
      key={a.label}
      icon={a.icon}
      label={a.label}
      sub={a.sub}
      danger={a.danger}
      onClick={() => {
        onClose();
        // Deixa a janela começar a fechar antes de abrir a confirmação.
        setTimeout(a.onClick, 120);
      }}
    />
  );
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      {normal.length > 0 && <MenuGroup>{normal.map(item)}</MenuGroup>}
      {danger.length > 0 && <MenuGroup>{danger.map(item)}</MenuGroup>}
    </Sheet>
  );
}
