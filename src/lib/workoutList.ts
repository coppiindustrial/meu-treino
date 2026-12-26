import type { Program, Workout, WorkoutItem } from './types';

/** Treino cadastrado sem rotina: fica guardado na lista até ir para alguma. */
export const NO_PROGRAM = '';

/** Um treino de "Todos os treinos". Cópias iguais em rotinas diferentes aparecem uma vez só. */
export interface WorkoutGroup {
  /** O treino que abre ao tocar (o da rotina ativa, se houver). */
  workout: Workout;
  items: WorkoutItem[];
  /** Todas as cópias iguais, contando a de cima. */
  all: Workout[];
  /** Rotinas em que está, na ordem da tela Treinos (vazio: sem rotina). */
  programs: Program[];
}

/** Ordem da tela Treinos: a ativa primeiro, depois "Outras rotinas" como estão arrumadas. */
export function sortPrograms(programs: Program[]): Program[] {
  return [...programs].sort(
    (a, b) =>
      Number(b.status === 'active') - Number(a.status === 'active') ||
      (a.position ?? -1) - (b.position ?? -1) ||
      b.createdAt - a.createdAt,
  );
}

/** O que faz dois treinos serem iguais: o nome e tudo o que está montado neles (a letra não conta). */
export function signature(w: Workout, items: WorkoutItem[]): string {
  return JSON.stringify([
    w.name.trim().toLowerCase(),
    w.restSeconds,
    items.map((i) => [
      i.exerciseId,
      i.sets,
      i.supersetNext,
      i.note ?? '',
      i.repMode ?? '',
      i.restSeconds ?? null,
      i.logType ?? '',
      i.distUnit ?? '',
      i.interval ?? null,
    ]),
  ]);
}

export function groupWorkouts(programs: Program[], workouts: Workout[], items: WorkoutItem[]): WorkoutGroup[] {
  const byWorkout = new Map<string, WorkoutItem[]>();
  for (const it of items) byWorkout.set(it.workoutId, [...(byWorkout.get(it.workoutId) ?? []), it]);
  const groups = new Map<string, WorkoutGroup>();
  const add = (w: Workout, program?: Program) => {
    const list = (byWorkout.get(w.id) ?? []).sort((a, b) => a.position - b.position);
    const key = signature(w, list);
    const g = groups.get(key);
    if (!g) {
      groups.set(key, { workout: w, items: list, all: [w], programs: program ? [program] : [] });
      return;
    }
    g.all.push(w);
    if (program && !g.programs.includes(program)) g.programs.push(program);
  };
  const of = (programId: string) => workouts.filter((w) => w.programId === programId).sort((a, b) => a.position - b.position);
  for (const p of sortPrograms(programs)) for (const w of of(p.id)) add(w, p);
  for (const w of of(NO_PROGRAM)) add(w);
  return [...groups.values()];
}

export const exerciseCount = (n: number): string => `${n} ${n === 1 ? 'exercício' : 'exercícios'}`;
export const workoutCount = (n: number): string => `${n} ${n === 1 ? 'treino' : 'treinos'}`;
export const programNames = (g: WorkoutGroup): string => g.programs.map((p) => p.name).join(', ') || 'Sem rotina';
