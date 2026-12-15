import { db } from './db';
import { primeLiveQuery } from './liveCache';
import { sessionMinutes } from './format';
import { getActiveProgram, getActiveSession, getProfile, itemsOf, workoutsOf } from './repo';
import { countRecords, doneSessions, exerciseHistory } from './stats';

/*
 * O que cada aba busca no banco do celular. Fica aqui (e não dentro das telas) para o app buscar tudo
 * logo depois de abrir: a primeira visita a cada aba já encontra a tela pronta, sem piscar.
 */

/** Início: a rotina ativa, os treinos dela, a semana e o último peso. */
export async function loadHome() {
  const [program, sessions, active, profile] = await Promise.all([
    getActiveProgram(),
    doneSessions(),
    getActiveSession(),
    getProfile(),
  ]);
  const workouts = program ? await workoutsOf(program.id) : [];
  const itemsByWorkout = await Promise.all(workouts.map((w) => itemsOf(w.id)));
  const bodies = (await db.bodyEntries.filter((b) => !b.deleted && b.weight !== null).toArray()).sort((a, b) =>
    a.date < b.date ? 1 : -1,
  );
  return { program, sessions, active, profile, workouts, itemsByWorkout, weight: bodies[0]?.weight ?? null };
}

/** Treinos: as rotinas, os treinos e os exercícios de cada um. */
export async function loadPrograms() {
  const programs = (await db.programs.filter((p) => !p.deleted).toArray()).sort((a, b) => b.createdAt - a.createdAt);
  const workouts = await db.workouts.filter((w) => !w.deleted).toArray();
  const items = await db.workoutItems.filter((i) => !i.deleted).toArray();
  const sessions = await doneSessions();
  return { programs, workouts, items, sessions };
}

/** Calendário: os treinos feitos e o perfil (meta da semana). */
export async function loadCalendar() {
  return { sessions: await doneSessions(), profile: await getProfile() };
}

/** Perfil: os dados da pessoa. */
export async function loadProfile() {
  return getProfile();
}

/** Perfil: os três números (treinos, horas, recordes) e o último peso. */
export async function loadProfileStats() {
  const sessions = await doneSessions();
  const minutes = sessions.reduce((sum, s) => sum + (sessionMinutes(s.startedAt, s.endedAt) ?? 0), 0);
  const bodies = (await db.bodyEntries.filter((b) => !b.deleted && b.weight !== null).toArray()).sort((a, b) => (a.date < b.date ? 1 : -1));
  return {
    count: sessions.length,
    // doneSessions vem do mais novo para o mais antigo: o último é o primeiro treino.
    since: sessions.length > 0 ? sessions[sessions.length - 1].date : null,
    minutes,
    records: await countRecords(),
    weight: bodies[0]?.weight ?? null,
  };
}

/** Progresso: os exercícios já feitos (do mais recente para o mais antigo) e o último dia de cada um. */
export async function loadUsedExercises() {
  const sessions = await db.sessions.filter((s) => !s.deleted && s.status === 'done').toArray();
  const dates = new Map(sessions.map((s) => [s.id, s.date]));
  const items = await db.sessionItems.filter((i) => !i.deleted && dates.has(i.sessionId) && i.sets.some((x) => x.done)).toArray();
  const last: Record<string, string> = {};
  for (const it of items) {
    const d = dates.get(it.sessionId)!;
    if (!last[it.exerciseId] || d > last[it.exerciseId]) last[it.exerciseId] = d;
  }
  const ids = Object.entries(last)
    .sort((a, b) => (a[1] < b[1] ? 1 : -1))
    .map(([id]) => id);
  return { ids, last };
}

/** Logo depois de abrir o app, busca o que as abas mostram (uma de cada vez, sem atrapalhar a tela aberta). */
export async function primeTabs(): Promise<void> {
  await primeLiveQuery('inicio', loadHome);
  await primeLiveQuery('treinos', loadPrograms);
  await primeLiveQuery('calendario', loadCalendar);
  await primeLiveQuery('perfil', loadProfile);
  await primeLiveQuery('perfil-numeros', loadProfileStats);
  // Progresso abre no exercício feito mais recentemente.
  const used = await primeLiveQuery('progresso', loadUsedExercises);
  const first = used?.ids[0];
  await primeLiveQuery(`progresso:${first ?? ''}`, async () => (first ? exerciseHistory(first) : []));
}
