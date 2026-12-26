import { useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useDialogs } from '../components/Dialogs';
import { Icon } from '../components/Icon';
import { BackButton, EmptyState, LoadingScreen, TopBar } from '../components/Layout';
import { SearchBox } from '../components/SearchBox';
import { exerciseOrMissing, normalize, useExercises } from '../lib/exercises';
import { useCachedLiveQuery } from '../lib/liveCache';
import { historyDepth, useSlideNavigate } from '../lib/nav';
import { addWorkoutsToProgram, createProgram, nextLetter } from '../lib/repo';
import { loadPrograms } from '../lib/tabData';
import { exerciseCount, groupWorkouts, programNames, workoutCount, type WorkoutGroup } from '../lib/workoutList';

/**
 * "Seus treinos": escolher treinos já cadastrados para uma rotina (cada uma fica com a sua cópia).
 * Sem rotina no endereço, os escolhidos montam uma rotina nova com o nome de `?nome=`.
 */
export function WorkoutPicker() {
  const { programId = '' } = useParams();
  const [params] = useSearchParams();
  const newName = params.get('nome')?.trim() || 'Minha rotina';
  const go = useSlideNavigate();
  const { toast } = useDialogs();
  const { map } = useExercises();
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [opened, setOpened] = useState<Set<string>>(new Set());
  const saving = useRef(false);

  const data = useCachedLiveQuery('treinos', loadPrograms, []);
  const groups = useMemo(() => {
    if (!data) return [];
    const all = groupWorkouts(data.programs, data.workouts, data.items);
    // Os que a rotina já tem vão para o fim.
    const inside = (g: WorkoutGroup) => Number(g.programs.some((p) => p.id === programId));
    return all.sort((a, b) => inside(a) - inside(b));
  }, [data, programId]);

  if (!data) return <LoadingScreen back="/treinos" />;
  const program = data.programs.find((p) => p.id === programId);
  if (programId && !program) {
    return (
      <main className="screen no-tabs">
        <TopBar left={<BackButton to="/treinos" />} />
        <EmptyState title="Rotina não encontrada" action={{ label: 'Ver rotinas', to: '/treinos' }} />
      </main>
    );
  }

  // A letra que cada escolhido vai ganhar, na ordem do toque.
  const taken = data.workouts.filter((w) => !!program && w.programId === program.id).map((w) => ({ letter: w.letter }));
  const letters = selected.map(() => {
    const letter = nextLetter(taken);
    taken.push({ letter });
    return letter;
  });
  const names = (g: WorkoutGroup) => g.items.map((it) => exerciseOrMissing(map, it.exerciseId).name);
  const q = normalize(query.trim());
  const shown = q ? groups.filter((g) => normalize([g.workout.name, ...names(g)].join(' ')).includes(q)) : groups;

  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const toggleOpen = (id: string) =>
    setOpened((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const confirm = async () => {
    if (selected.length === 0 || saving.current) return;
    saving.current = true;
    if (program) {
      await addWorkoutsToProgram(program.id, selected);
      toast(selected.length === 1 ? 'Treino adicionado' : `${selected.length} treinos adicionados`);
      if (historyDepth() > 0) go(-1);
      else go(`/ficha/${program.id}`, { dir: 'back', replace: true });
      return;
    }
    const id = await createProgram(newName);
    await addWorkoutsToProgram(id, selected);
    toast('Rotina criada');
    go(`/ficha/${id}`, { replace: true });
  };

  return (
    <main className="screen no-tabs tight picker">
      <TopBar left={<BackButton to={program ? `/ficha/${program.id}` : '/treinos'} />} title="Seus treinos" />
      <p className="small muted wp-for">
        Para <b>{program?.name ?? newName}</b>
      </p>
      <SearchBox value={query} onChange={setQuery} placeholder="Buscar treino ou exercício" />

      {groups.length === 0 ? (
        <EmptyState title="Nenhum treino cadastrado" text="Crie o primeiro treino e ele aparece aqui para usar em outras rotinas." />
      ) : shown.length === 0 ? (
        <EmptyState title="Nada encontrado" text="Nenhum treino com esse nome ou exercício." />
      ) : (
        <div className="wp-list">
          {shown.map((g) => {
            const id = g.workout.id;
            const order = selected.indexOf(id);
            const open = opened.has(id);
            const here = !!program && g.programs.includes(program);
            return (
              <div key={id} className="wp-item">
                <div className="wp-row">
                  <button type="button" className="wp-main" aria-pressed={order >= 0} onClick={() => toggle(id)}>
                    {/* A letra que o treino vai ter na rotina. */}
                    <span className={`wp-check ${order >= 0 ? 'on' : ''}`}>{order >= 0 && <span>{letters[order]}</span>}</span>
                    <span className="wp-text">
                      <span className="wp-name ellipsis">{g.workout.name}</span>
                      <span className="wp-sub ellipsis">
                        {exerciseCount(g.items.length)} · {here ? 'já está nesta rotina' : programNames(g)}
                      </span>
                    </span>
                  </button>
                  {g.items.length > 0 && (
                    <button type="button" className={`wp-chev ${open ? 'open' : ''}`} aria-expanded={open} aria-label={`Exercícios de ${g.workout.name}`} onClick={() => toggleOpen(id)}>
                      <Icon name="down" size={17} stroke={2.4} />
                    </button>
                  )}
                </div>
                {/* Fechada continua na tela com altura zero, para abrir e fechar deslizando. */}
                <div className={`wp-body ${open ? 'open' : ''}`} inert={!open}>
                  <div>
                    <p>{names(g).join(', ')}</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {selected.length > 0 && (
        <div className="bottom-bar">
          <div className="bottom-bar-inner">
            <button type="button" className="btn big primary grow" onClick={() => void confirm()}>
              {program ? `Adicionar ${workoutCount(selected.length)}` : `Criar rotina com ${workoutCount(selected.length)}`}
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
