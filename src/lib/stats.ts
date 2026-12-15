import { cardioTotals, isCardio } from './cardio';
import { db } from './db';
import { loadText } from './equipment';
import type { DistUnit, DoneSet, LoadUnit, LogType, Session, SessionItem } from './types';

export interface HistoryPoint {
  sessionId: string;
  itemId: string;
  /** Nome do treino (ex.: "A · Peito e Tríceps"). */
  title: string;
  /** O exercício entrou durante o treino, fora da ficha. */
  extra: boolean;
  date: string;
  startedAt: number | null;
  unit: LoadUnit;
  best: number | null;
  bestReps: number | null;
  sets: DoneSet[];
  logType?: LogType;
  distUnit: DistUnit;
  /** A melhor série é unilateral (todas as séries de trabalho foram de um lado por vez). */
  uni: boolean;
}

const isUni = (s: { uni?: boolean }) => !!s.uni;

/**
 * Unilateral e bilateral não se comparam (a carga unilateral é de cada lado). O treino conta como
 * unilateral só quando todas as séries de trabalho feitas foram unilaterais.
 */
export function mainlyUni(sets: DoneSet[]): boolean {
  const work = sets.filter((s) => s.done && s.type !== 'A');
  return work.length > 0 && work.every(isUni);
}

/**
 * Séries que contam para a carga do treino: as normais/até a falha feitas, só as do mesmo jeito (uni ou
 * bilateral). Sem nenhuma assim, vale qualquer série feita que não seja aquecimento (ex.: só drop).
 */
export function workSets(sets: DoneSet[], uni = mainlyUni(sets)): DoneSet[] {
  const mine = sets.filter((s) => isUni(s) === uni);
  const work = mine.filter((s) => s.done && (s.type === 'N' || s.type === 'F'));
  return work.length ? work : mine.filter((s) => s.done && s.type !== 'A');
}

/** Menor carga entre as mesmas séries da melhor (sem aquecimento nem drop): a série mais leve do treino. */
export function lightestLoad(sets: DoneSet[], uni = mainlyUni(sets)): number | null {
  const loads = workSets(sets, uni)
    .map((s) => s.load)
    .filter((v): v is number => v !== null && v !== undefined);
  return loads.length ? Math.min(...loads) : null;
}

/** Melhor série: maior carga entre as séries normais/até a falha feitas (só as do mesmo jeito: uni ou bilateral). */
export function bestSet(sets: DoneSet[], uni = mainlyUni(sets)): { load: number | null; reps: number | null } {
  const pool = workSets(sets, uni);
  let best: DoneSet | undefined;
  for (const s of pool) {
    if (s.load === null || s.load === undefined) continue;
    if (!best || s.load > (best.load ?? 0) || (s.load === best.load && (s.reps ?? 0) > (best.reps ?? 0))) best = s;
  }
  if (!best) {
    const reps = pool.reduce((m, s) => Math.max(m, s.reps ?? 0), 0);
    return { load: null, reps: reps || null };
  }
  return { load: best.load, reps: best.reps };
}

/** Maior carga feita: "25 kg", "12,5 kg cada lado" ou os dois, se o exercício teve séries dos dois jeitos. */
export function bestLoadsText(sets: DoneSet[], unit: LoadUnit): string {
  return [false, true]
    .map((uni) => {
      const b = bestSet(sets, uni);
      return b.load !== null ? `${loadText(b.load, unit)}${uni ? ' cada lado' : ''}` : '';
    })
    .filter(Boolean)
    .join(' · ');
}

/** O treino só com as séries de um jeito (unilateral ou bilateral); null se não teve nenhuma assim. */
export function pointInMode(p: HistoryPoint, uni: boolean): HistoryPoint | null {
  const sets = p.sets.filter((s) => isUni(s) === uni);
  if (sets.length === 0) return null;
  const b = bestSet(sets, uni);
  return { ...p, sets, uni, best: b.load, bestReps: b.reps };
}

/** Se o histórico tem séries de trabalho bilaterais e/ou unilaterais. */
export function historyModes(points: HistoryPoint[]): { bi: boolean; uni: boolean } {
  const work = points.flatMap((p) => p.sets.filter((s) => s.type !== 'A'));
  return { bi: work.some((s) => !isUni(s)), uni: work.some(isUni) };
}

/** Carga × repetições de uma série; na unilateral, conta os dois lados. */
export function setVolume(s: DoneSet): number {
  return (s.load ?? 0) * (s.reps ?? 0) * (isUni(s) ? 2 : 1);
}

/** Volume em kg (carga × repetições), ignorando aquecimento. Placas não entram. */
export function volumeKg(sets: DoneSet[], unit: LoadUnit): number {
  if (unit === 'placa') return 0;
  const factor = unit === 'lb' ? 0.4536 : 1;
  return sets
    .filter((s) => s.done && s.type !== 'A')
    .reduce((sum, s) => sum + setVolume(s) * factor, 0);
}

/** Volume dos exercícios anotados em placa: nº da placa × repetições, ignorando aquecimento. Não soma com kg. */
export function volumePlates(sets: DoneSet[], unit: LoadUnit): number {
  if (unit !== 'placa') return 0;
  return sets.filter((s) => s.done && s.type !== 'A').reduce((sum, s) => sum + setVolume(s), 0);
}

function sortKey(s: Pick<Session, 'date' | 'startedAt'>): string {
  return `${s.date}|${String(s.startedAt ?? 0).padStart(15, '0')}`;
}

/** Histórico de um exercício, do mais antigo para o mais recente (só treinos concluídos). */
export async function exerciseHistory(exerciseId: string): Promise<HistoryPoint[]> {
  const items = await db.sessionItems.where('exerciseId').equals(exerciseId).filter((i) => !i.deleted).toArray();
  if (items.length === 0) return [];
  const sessions = await db.sessions.bulkGet([...new Set(items.map((i) => i.sessionId))]);
  const map = new Map(sessions.filter((s): s is Session => !!s && !s.deleted).map((s) => [s.id, s]));
  const points: (HistoryPoint & { key: string })[] = [];
  for (const it of items) {
    const s = map.get(it.sessionId);
    if (!s || s.status !== 'done') continue;
    if (!it.sets.some((x) => x.done)) continue;
    const uni = mainlyUni(it.sets);
    const b = bestSet(it.sets, uni);
    points.push({
      key: sortKey(s),
      sessionId: s.id,
      itemId: it.id,
      title: s.title,
      extra: !!it.extra,
      date: s.date,
      startedAt: s.startedAt,
      unit: it.unit ?? 'kg',
      best: b.load,
      bestReps: b.reps,
      sets: it.sets.filter((x) => x.done),
      logType: it.logType,
      distUnit: it.distUnit ?? 'km',
      uni,
    });
  }
  return points.sort((a, b) => (a.key < b.key ? -1 : 1)).map(({ key: _k, ...p }) => p);
}

/** Treinos concluídos, do mais recente para o mais antigo. */
export async function doneSessions(): Promise<Session[]> {
  const list = await db.sessions.filter((s) => !s.deleted && s.status === 'done').toArray();
  return list.sort((a, b) => (sortKey(a) < sortKey(b) ? 1 : -1));
}

/** Uma vez em que o treino da ficha foi feito: os totais para o gráfico da tela do treino. */
export interface WorkoutRun {
  date: string;
  /** Volume em kg (sem aquecimento e sem os exercícios anotados em placa). */
  volume: number;
  /** Repetições das séries de trabalho (sem aquecimento e sem cardio). */
  reps: number;
  sets: number;
  /** Duração em minutos (vazio quando não dá para saber). */
  minutes: number | null;
}

/** Histórico de um treino da ficha, do mais antigo para o mais recente (só treinos concluídos). */
export async function workoutHistory(workoutId: string): Promise<WorkoutRun[]> {
  const sessions = await db.sessions.where('workoutId').equals(workoutId).filter((s) => !s.deleted && s.status === 'done').toArray();
  if (sessions.length === 0) return [];
  sessions.sort((a, b) => (sortKey(a) < sortKey(b) ? -1 : 1));
  const items = await db.sessionItems.where('sessionId').anyOf(sessions.map((s) => s.id)).filter((i) => !i.deleted).toArray();
  const bySession = new Map<string, SessionItem[]>();
  for (const it of items) bySession.set(it.sessionId, [...(bySession.get(it.sessionId) ?? []), it]);
  const runs: WorkoutRun[] = [];
  for (const s of sessions) {
    const list = bySession.get(s.id) ?? [];
    const st = summarize(list);
    if (st.setsDone === 0) continue;
    const reps = list
      .filter((it) => !isCardio(it.logType))
      .reduce((sum, it) => sum + it.sets.filter((x) => x.done && x.type !== 'A').reduce((n, x) => n + (x.reps ?? 0), 0), 0);
    const minutes = s.startedAt && s.endedAt && s.endedAt > s.startedAt ? (s.endedAt - s.startedAt) / 60000 : null;
    runs.push({ date: s.date, volume: st.volume, reps, sets: st.setsDone, minutes });
  }
  return runs;
}

export interface SessionStats {
  exercisesDone: number;
  /** Exercícios feitos que vieram da ficha e que entraram durante o treino. */
  planExercises: number;
  extraExercises: number;
  /** Séries de trabalho feitas (sem aquecimento). */
  setsDone: number;
  warmupsDone: number;
  /** Volume em kg e quantos exercícios entraram nele. */
  volume: number;
  volumeExercises: number;
  /** Volume em placas (nº da placa × reps) e quantos exercícios entraram nele. */
  plateVolume: number;
  plateExercises: number;
  km: number;
  cardioSecs: number;
}

export function summarize(items: SessionItem[]): SessionStats {
  const st: SessionStats = {
    exercisesDone: 0,
    planExercises: 0,
    extraExercises: 0,
    setsDone: 0,
    warmupsDone: 0,
    volume: 0,
    volumeExercises: 0,
    plateVolume: 0,
    plateExercises: 0,
    km: 0,
    cardioSecs: 0,
  };
  for (const it of items) {
    const done = it.sets.filter((s) => s.done);
    const warmups = done.filter((s) => s.type === 'A').length;
    st.setsDone += done.length - warmups;
    st.warmupsDone += warmups;
    const unit = it.unit ?? 'kg';
    const kg = isCardio(it.logType) ? 0 : volumeKg(it.sets, unit);
    const plates = isCardio(it.logType) ? 0 : volumePlates(it.sets, unit);
    st.volume += kg;
    st.plateVolume += plates;
    if (kg > 0) st.volumeExercises += 1;
    if (plates > 0) st.plateExercises += 1;
    const c = cardioTotals(it.sets, it.distUnit ?? 'km');
    st.km += c.km;
    st.cardioSecs += c.secs;
    if (it.done || done.length > 0) {
      st.exercisesDone += 1;
      if (it.extra) st.extraExercises += 1;
      else st.planExercises += 1;
    }
  }
  st.volume = Math.round(st.volume);
  st.plateVolume = Math.round(st.plateVolume);
  return st;
}

/** Quantas vezes você bateu um recorde de carga: cada exercício conta na mesma unidade,
    com bilateral e unilateral separados (como no resumo do treino). */
export async function countRecords(): Promise<number> {
  const sessions = (await doneSessions()).slice().reverse();
  const ids = new Set(sessions.map((s) => s.id));
  const items = await db.sessionItems.filter((i) => !i.deleted && ids.has(i.sessionId)).toArray();
  const bySession = new Map<string, SessionItem[]>();
  for (const it of items) {
    const list = bySession.get(it.sessionId);
    if (list) list.push(it);
    else bySession.set(it.sessionId, [it]);
  }
  const best = new Map<string, number>();
  let n = 0;
  for (const s of sessions) {
    for (const it of bySession.get(s.id) ?? []) {
      for (const uni of [false, true]) {
        const b = bestSet(it.sets, uni);
        if (b.load === null) continue;
        const key = `${it.exerciseId}|${it.unit ?? 'kg'}|${uni}`;
        const prev = best.get(key);
        if (prev !== undefined && b.load > prev) n++;
        if (prev === undefined || b.load > prev) best.set(key, b.load);
      }
    }
  }
  return n;
}

export interface RecordHit {
  exerciseId: string;
  load: number;
  reps: number | null;
  unit: LoadUnit;
  previous: number;
  /** Recorde da carga de cada lado (séries unilaterais). */
  uni: boolean;
}

/** Recordes batidos num treino (comparando com os treinos anteriores do mesmo exercício). */
export async function sessionRecords(session: Session, items: SessionItem[]): Promise<RecordHit[]> {
  const hits: RecordHit[] = [];
  const key = sortKey(session);
  // Um histórico por exercício, todos ao mesmo tempo (antes eram dois por exercício, um depois do outro).
  const histories = await Promise.all(items.map((it) => exerciseHistory(it.exerciseId)));
  for (const [idx, it] of items.entries()) {
    const history = histories[idx];
    // Unilateral e bilateral têm recordes separados.
    for (const uni of [false, true]) {
      const b = bestSet(it.sets, uni);
      if (b.load === null) continue;
      let previous: number | null = null;
      for (const p of history) {
        if (p.sessionId === session.id) continue;
        if (sortKey(p) >= key) continue;
        const q = pointInMode(p, uni);
        if (!q || q.unit !== (it.unit ?? 'kg') || q.best === null) continue;
        previous = previous === null ? q.best : Math.max(previous, q.best);
      }
      if (previous !== null && b.load > previous) {
        hits.push({ exerciseId: it.exerciseId, load: b.load, reps: b.reps, unit: it.unit ?? 'kg', previous, uni });
      }
    }
  }
  return hits;
}
