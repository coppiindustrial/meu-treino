import { useState } from 'react';
import { Link } from 'react-router-dom';
import { exerciseOrMissing, normalize, useExercises } from '../lib/exercises';
import { useSlideNavigate } from '../lib/nav';
import { addWorkoutsToProgram, copyWorkout, deleteWorkout, updateWorkout } from '../lib/repo';
import type { Program, Workout, WorkoutItem } from '../lib/types';
import { exerciseCount, groupWorkouts, NO_PROGRAM, programNames, sortPrograms, type WorkoutGroup } from '../lib/workoutList';
import { ActionMenu } from './ActionMenu';
import { ProgramSheet, useNewWorkout } from './AddWorkout';
import { useDialogs } from './Dialogs';
import { Icon } from './Icon';
import { EmptyState } from './Layout';
import { SearchBox } from './SearchBox';

/** "Todos os treinos": os treinos cadastrados em qualquer rotina (e os sem rotina), para gerenciar. */
export function AllWorkouts({ programs, workouts, items }: { programs: Program[]; workouts: Workout[]; items: WorkoutItem[] }) {
  const go = useSlideNavigate();
  const { prompt, confirm, toast } = useDialogs();
  const { map } = useExercises();
  const create = useNewWorkout();
  const [query, setQuery] = useState('');
  // O treino do menu continua guardado enquanto as janelas fecham.
  const [current, setCurrent] = useState<WorkoutGroup | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);

  const groups = groupWorkouts(programs, workouts, items);
  const q = normalize(query.trim());
  const shown = q
    ? groups.filter((g) => normalize([g.workout.name, ...g.items.map((it) => exerciseOrMissing(map, it.exerciseId).name)].join(' ')).includes(q))
    : groups;

  if (groups.length === 0) {
    return (
      <EmptyState
        title="Nenhum treino ainda"
        text="Os treinos que você criar aparecem aqui, para usar em qualquer rotina."
        action={{ label: 'Criar treino', onClick: () => void create(NO_PROGRAM) }}
      />
    );
  }

  const send = async (g: WorkoutGroup, p: Program) => {
    await addWorkoutsToProgram(p.id, [g.workout.id]);
    toast(`Adicionado em ${p.name}`);
    go(`/ficha/${p.id}`);
  };

  const rename = async (g: WorkoutGroup) => {
    const name = (await prompt({ title: 'Renomear treino', label: 'Nome do treino', initial: g.workout.name }))?.trim();
    if (!name) return;
    for (const w of g.all) await updateWorkout(w.id, { name });
  };

  const duplicate = async (g: WorkoutGroup) => {
    await copyWorkout(g.workout.id, NO_PROGRAM, `${g.workout.name} (cópia)`);
    toast('Cópia criada');
  };

  const remove = async (g: WorkoutGroup) => {
    const from = g.programs.length ? `Ele sai de: ${programNames(g)}. ` : '';
    const ok = await confirm({
      title: `Excluir ${g.workout.name}?`,
      message: `${from}Os exercícios montados nele serão apagados. O que você já treinou continua no histórico.`,
      confirmLabel: 'Excluir treino',
      danger: true,
    });
    if (!ok) return;
    for (const w of g.all) await deleteWorkout(w.id);
    toast('Treino excluído');
  };

  return (
    <>
      <SearchBox value={query} onChange={setQuery} placeholder="Buscar treino ou exercício" />
      {shown.length === 0 ? (
        <EmptyState title="Nada encontrado" text="Nenhum treino com esse nome ou exercício." />
      ) : (
        <div className="aw-list">
          {shown.map((g) => (
            <div key={g.workout.id} className="aw-row">
              <Link to={`/treino/${g.workout.id}`} className="aw-main tap-row">
                <span className="wp-name ellipsis">{g.workout.name}</span>
                <span className="wp-sub ellipsis">
                  {exerciseCount(g.items.length)} · {programNames(g)}
                </span>
              </Link>
              <button
                type="button"
                className="aw-more"
                aria-label={`Opções de ${g.workout.name}`}
                onClick={() => {
                  setCurrent(g);
                  setMenuOpen(true);
                }}
              >
                <Icon name="more" size={20} />
              </button>
            </div>
          ))}
        </div>
      )}

      <ActionMenu
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        title={current?.workout.name}
        actions={
          current
            ? [
                { icon: 'plus', label: 'Adicionar a uma rotina', sub: 'Uma cópia, sem mexer no original', hidden: programs.length === 0, onClick: () => setSendOpen(true) },
                { icon: 'pencil', label: 'Renomear', sub: current.programs.length > 1 ? 'Muda o nome nas rotinas em que ele está' : undefined, onClick: () => void rename(current) },
                { icon: 'copy', label: 'Duplicar', onClick: () => void duplicate(current) },
                { icon: 'x', label: 'Excluir treino', danger: true, onClick: () => void remove(current) },
              ]
            : []
        }
      />
      <ProgramSheet
        open={sendOpen}
        onClose={() => setSendOpen(false)}
        programs={sortPrograms(programs)}
        countOf={(id) => workouts.filter((w) => w.programId === id).length}
        has={new Set(current?.programs.map((p) => p.id))}
        onPick={(p) => current && void send(current, p)}
      />
    </>
  );
}
