import { useState, type ReactNode } from 'react';
import { useSlideNavigate } from '../lib/nav';
import { createWorkout } from '../lib/repo';
import { workoutCount } from '../lib/workoutList';
import type { Program } from '../lib/types';
import { useDialogs } from './Dialogs';
import { GlassMenu } from './Glass';
import { MenuGroup, MenuItem } from './ActionMenu';
import { Sheet } from './Sheet';

/** Pergunta o nome, cria o treino e abre. Sem rotina (`''`), ele fica só em "Todos os treinos". */
export function useNewWorkout(): (programId: string) => Promise<void> {
  const go = useSlideNavigate();
  const { prompt } = useDialogs();
  return async (programId) => {
    const name = await prompt({ title: 'Novo treino', label: 'Nome do treino', placeholder: 'Peito e tríceps' });
    if (name === null) return;
    const id = await createWorkout(programId, name.trim() || 'Novo treino');
    go(`/treino/${id}`);
  };
}

/**
 * "Adicionar treino" numa rotina: o menu de vidro nasce do botão tocado e oferece criar um novo ou usar um
 * que já existe. Sem nenhum treino cadastrado ainda, vai direto para criar. Ponha `menu` na tela.
 */
export function useAddWorkout(hasWorkouts: boolean): { add: (programId: string, anchor: HTMLElement) => void; menu: ReactNode } {
  const go = useSlideNavigate();
  const create = useNewWorkout();
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<{ programId: string; anchor: HTMLElement } | null>(null);
  return {
    add: (programId, anchor) => {
      if (!hasWorkouts) return void create(programId);
      setTarget({ programId, anchor });
      setOpen(true);
    },
    menu: (
      <GlassMenu
        open={open}
        anchor={target?.anchor ?? null}
        onClose={() => setOpen(false)}
        label="Adicionar treino"
        options={[
          { key: 'novo', icon: 'plus', label: 'Criar treino novo', onSelect: () => target && void create(target.programId) },
          { key: 'meus', icon: 'list', label: 'Usar um treino que já tenho', onSelect: () => target && go(`/ficha/${target.programId}/escolher`) },
        ]}
      />
    ),
  };
}

/** Escolher para qual rotina vai a cópia de um treino. */
export function ProgramSheet({
  open,
  onClose,
  programs,
  countOf,
  has,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  programs: Program[];
  countOf: (programId: string) => number;
  /** Rotinas que já têm este treino. */
  has: Set<string>;
  onPick: (program: Program) => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title="Adicionar a qual rotina?">
      <MenuGroup>
        {programs.map((p) => (
          <MenuItem
            key={p.id}
            icon="plus"
            label={p.name}
            sub={[
              p.status === 'active' ? 'Ativa' : p.status === 'ready' ? 'Pronta para usar' : 'Encerrada',
              has.has(p.id) ? 'já tem este treino' : workoutCount(countOf(p.id)),
            ].join(' · ')}
            onClick={() => {
              onClose();
              onPick(p);
            }}
          />
        ))}
      </MenuGroup>
    </Sheet>
  );
}
