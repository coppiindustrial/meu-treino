import { useCachedLiveQuery } from '../lib/liveCache';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ActionMenu } from '../components/ActionMenu';
import { useAddWorkout } from '../components/AddWorkout';
import { useDialogs } from '../components/Dialogs';
import { Icon } from '../components/Icon';
import { BackButton, EmptyState, LoadingScreen, TopBar } from '../components/Layout';
import { LongPressSort } from '../components/LongPressSort';
import { useSlideNavigate } from '../lib/nav';
import { db } from '../lib/db';
import { useExercises } from '../lib/exercises';
import { dayMonth, fullDate, relativeDay, toISODate, todayISO } from '../lib/format';
import {
  activateProgram,
  archiveProgram,
  deleteProgram,
  duplicateProgram,
  getActiveSession,
  itemsOf,
  renameProgram,
  reorderWorkouts,
  startSession,
  workoutsOf,
} from '../lib/repo';
import { workoutCount } from '../lib/workoutList';

export function ProgramDetail() {
  const { programId = '' } = useParams();
  const go = useSlideNavigate();
  const { prompt, confirm, choose, toast } = useDialogs();
  const [menuOpen, setMenuOpen] = useState(false);
  const { map } = useExercises();

  const data = useCachedLiveQuery(`rotina:${programId}`, async () => {
    const program = await db.programs.get(programId);
    const workouts = await workoutsOf(programId);
    const items = await Promise.all(workouts.map((w) => itemsOf(w.id)));
    const done = (await db.sessions.where('programId').equals(programId).filter((s) => !s.deleted && s.status === 'done').toArray()).sort(
      (a, b) => (a.date === b.date ? (b.startedAt ?? 0) - (a.startedAt ?? 0) : a.date < b.date ? 1 : -1),
    );
    const running = await getActiveSession();
    const anyWorkout = !!(await db.workouts.filter((w) => !w.deleted).first());
    return { program, workouts, items, done, running, anyWorkout };
  }, [programId]);
  const addTo = useAddWorkout(!!data?.anyWorkout);

  if (!data) return <LoadingScreen back="/treinos" />;
  const { program, workouts, items, done, running } = data;
  const sessions = done.length;
  if (!program || program.deleted) {
    return (
      <main className="screen no-tabs">
        <TopBar left={<BackButton to="/treinos" label="Treinos" />} />
        <EmptyState title="Rotina não encontrada" action={{ label: 'Ver rotinas', to: '/treinos' }} />
      </main>
    );
  }

  const statusText =
    program.status === 'active'
      ? `Ativa${program.startedAt ? ` desde ${dayMonth(toISODate(new Date(program.startedAt)))}` : ''}`
      : program.status === 'ready'
        ? 'Pronta para usar'
        : `Encerrada${program.endedAt ? ` em ${fullDate(toISODate(new Date(program.endedAt)))}` : ''}`;

  const isActive = program.status === 'active';
  // Último dia feito de cada treino (as sessões já vêm da mais nova para a mais velha).
  const lastDone = new Map<string, string>();
  for (const s of done) if (s.workoutId && !lastDone.has(s.workoutId)) lastDone.set(s.workoutId, s.date);
  // Média por semana desde o começo da rotina (ou do primeiro treino feito).
  const firstDay = program.startedAt ? toISODate(new Date(program.startedAt)) : done[done.length - 1]?.date;
  const weeks = firstDay ? Math.max(1, (Date.parse(todayISO()) - Date.parse(firstDay)) / (7 * 86400000)) : 1;
  const perWeek = (sessions / weeks).toLocaleString('pt-BR', { maximumFractionDigits: 1 });

  const start = async (workoutId: string) => {
    await startSession(workoutId);
    go('/sessao');
  };

  const rename = async () => {
    const name = await prompt({ title: 'Renomear rotina', label: 'Nome da rotina', initial: program.name });
    if (name !== null) await renameProgram(program.id, name);
  };

  const activate = async () => {
    const ok = await confirm({
      title: 'Ativar esta rotina?',
      message: 'A rotina ativa atual será encerrada. O histórico dela continua guardado.',
      confirmLabel: 'Ativar rotina',
    });
    if (!ok) return;
    await activateProgram(program.id);
    toast('Rotina ativada');
  };

  const archive = async () => {
    const ok = await confirm({
      title: 'Encerrar esta rotina?',
      message: 'Ela sai do Início, mas o histórico e os treinos continuam guardados. Você pode ativá-la de novo quando quiser.',
      confirmLabel: 'Encerrar rotina',
    });
    if (ok) await archiveProgram(program.id);
  };

  const duplicate = async () => {
    const ok = await confirm({
      title: 'Duplicar esta rotina?',
      message: `Uma cópia de "${program.name}" será criada com todos os treinos, pronta para usar.`,
      confirmLabel: 'Duplicar',
    });
    if (!ok) return;
    const id = await duplicateProgram(program.id);
    toast('Cópia criada');
    go(`/ficha/${id}`);
  };

  const remove = async () => {
    // Com treinos dentro, dá para guardar os treinos em "Todos os treinos".
    let keep = false;
    if (workouts.length > 0) {
      const choice = await choose({
        title: 'Excluir esta rotina?',
        message: `Ela tem ${workoutCount(workouts.length)}. Quer guardar em "Todos os treinos" para usar em outra rotina? O que você já treinou continua no histórico.`,
        options: [
          { key: 'keep', label: 'Excluir e guardar os treinos' },
          { key: 'all', label: 'Excluir a rotina e os treinos' },
        ],
      });
      if (!choice) return;
      keep = choice === 'keep';
    } else {
      const ok = await confirm({
        title: 'Excluir esta rotina?',
        message: 'Os treinos que você já fez continuam no histórico.',
        confirmLabel: 'Excluir rotina',
        danger: true,
      });
      if (!ok) return;
    }
    await deleteProgram(program.id, keep);
    go('/treinos', { dir: 'back', replace: true });
  };

  return (
    <main className="screen no-tabs">
      <TopBar
        left={<BackButton to="/treinos" />}
        title="Rotina"
        right={
          <>
            <button type="button" className="glass circle" aria-label="Adicionar treino" onClick={(e) => addTo.add(program.id, e.currentTarget)}>
              <Icon name="plus" size={22} stroke={2.4} />
            </button>
            <button type="button" className="glass circle" aria-label="Opções da rotina" onClick={() => setMenuOpen(true)}>
              <Icon name="more" size={22} />
            </button>
          </>
        }
      />
      <div className="col" style={{ alignItems: 'flex-start' }}>
        {isActive ? (
          <span className="active-tag">
            <i aria-hidden="true" />
            {statusText}
          </span>
        ) : (
          <span className="chip outline">{statusText}</span>
        )}
        <h1 className="h1" style={{ marginTop: 6 }}>
          {program.name}
        </h1>
        <span className="small muted">
          {workouts.length} {workouts.length === 1 ? 'treino' : 'treinos'}
        </span>
        {/* Números da rotina em pílulas: feitos, último e média por semana. */}
        <div className="rt-meta">
          <span>
            <b>{sessions}</b> {sessions === 1 ? 'feito' : 'feitos'}
          </span>
          {done[0] && (
            <span>
              Último: <b>{['hoje', 'ontem'].includes(relativeDay(done[0].date)) ? relativeDay(done[0].date) : dayMonth(done[0].date)}</b>
            </span>
          )}
          {sessions > 0 && (
            <span>
              <b>{perWeek}</b> por semana
            </span>
          )}
        </div>
      </div>

      <section className="stack">
        {workouts.length === 0 && (
          <EmptyState title="Nenhum treino nesta rotina" text="Crie o Treino A e escolha os exercícios." />
        )}
        <LongPressSort ids={workouts.map((w) => w.id)} onReorder={(ids) => void reorderWorkouts(program.id, ids)}>
          {(id) => {
            const i = workouts.findIndex((x) => x.id === id);
            const w = workouts[i];
            const list = items[i];
            const last = lastDone.get(w.id);
            return (
              // Cartão do treino: tocar no alto abre; o botão embaixo começa (só na rotina ativa).
              <div className="rt-card">
                <Link to={`/treino/${w.id}`} className="rt-head" draggable={false}>
                  <div className="letter">{w.letter}</div>
                  <div className="col grow" style={{ minWidth: 0 }}>
                    <span className="rt-name">
                      <span className="ellipsis">{w.name}</span>
                    </span>
                    <span className="tiny muted">
                      {list.length} {list.length === 1 ? 'exercício' : 'exercícios'}
                      {last ? ` · feito em ${dayMonth(last)}` : ''}
                    </span>
                  </div>
                  <Icon name="next" size={20} color="var(--muted)" />
                </Link>
                <p className="rt-exs">
                  {list.length === 0 ? 'Nenhum exercício ainda' : list.map((it) => map.get(it.exerciseId)?.name ?? 'Exercício').join(', ')}
                </p>
                {isActive && !running && list.length > 0 && (
                  <button type="button" className="routine-start soft" onClick={() => void start(w.id)}>
                    Iniciar treino
                  </button>
                )}
              </div>
            );
          }}
        </LongPressSort>
        <button type="button" className="rt-add" onClick={(e) => addTo.add(program.id, e.currentTarget)}>
          <Icon name="plus" size={20} /> Adicionar treino
        </button>
      </section>

      {addTo.menu}
      <ActionMenu
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        title={program.name}
        actions={[
          { icon: 'sort', label: 'Reordenar treinos', hidden: workouts.length < 2, onClick: () => go(`/ficha/${program.id}/reordenar`) },
          { icon: 'check', label: 'Ativar esta rotina', hidden: program.status === 'active', onClick: activate },
          { icon: 'pencil', label: 'Renomear rotina', onClick: rename },
          { icon: 'copy', label: 'Duplicar rotina', onClick: duplicate },
          { icon: 'archive', label: 'Encerrar rotina', hidden: program.status !== 'active', onClick: archive },
          { icon: 'x', label: 'Excluir rotina', danger: true, onClick: remove },
        ]}
      />
    </main>
  );
}
