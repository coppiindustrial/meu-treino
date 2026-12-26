import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useSlideNavigate } from '../lib/nav';
import { useDialogs } from '../components/Dialogs';
import { MenuGroup, MenuItem } from '../components/ActionMenu';
import { useAddWorkout, useNewWorkout } from '../components/AddWorkout';
import { AllWorkouts } from '../components/AllWorkouts';
import { GlassMenu } from '../components/Glass';
import { Icon } from '../components/Icon';
import { EmptyState, LoadingScreen } from '../components/Layout';
import { LongPressSort } from '../components/LongPressSort';
import { Sheet } from '../components/Sheet';
import { useCachedLiveQuery } from '../lib/liveCache';
import { loadPrograms } from '../lib/tabData';
import { dayMonth, fullDate, toISODate } from '../lib/format';
import { activateProgram, createProgram, reorderPrograms } from '../lib/repo';
import type { Program, Workout } from '../lib/types';
import { NO_PROGRAM, sortPrograms } from '../lib/workoutList';

export function Programs() {
  const go = useSlideNavigate();
  const { prompt, confirm, toast } = useDialogs();
  const [newOpen, setNewOpen] = useState(false);
  // O título troca entre as rotinas e todos os treinos. Fica no endereço: voltar de um treino cai na mesma lista.
  const [params, setParams] = useSearchParams();
  const showAll = params.get('ver') === 'todos';
  const [titleAnchor, setTitleAnchor] = useState<HTMLElement | null>(null);
  const [titleOpen, setTitleOpen] = useState(false);
  // Outras rotinas abertas no chevron.
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const toggle = (id: string) =>
    setExpanded((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const data = useCachedLiveQuery('treinos', loadPrograms, []);
  const addTo = useAddWorkout((data?.workouts.length ?? 0) > 0);
  const newWorkout = useNewWorkout();

  if (!data) return <LoadingScreen tabs />;
  const { programs, workouts, items, sessions } = data;
  const active = programs.find((p) => p.status === 'active');
  const others = sortPrograms(programs.filter((p) => p.status !== 'active'));
  const itemCount = (wId: string) => items.filter((i) => i.workoutId === wId).length;
  const workoutsOf = (pId: string) => workouts.filter((w) => w.programId === pId).sort((a, b) => a.position - b.position);
  const sessionCount = (pId: string) => sessions.filter((s) => s.programId === pId).length;
  const lastDone = (wId: string) => sessions.find((s) => s.workoutId === wId);


  const newProgram = () => setNewOpen(true);

  const newEmptyProgram = async () => {
    setNewOpen(false);
    const name = await prompt({ title: 'Nova rotina', label: 'Nome da rotina', placeholder: 'Hipertrofia · outubro' });
    if (name === null) return;
    const id = await createProgram(name);
    go(`/ficha/${id}`);
  };

  // Rotina nova com treinos que já existem: primeiro o nome, depois a escolha (só é criada no fim).
  const newFromMine = async () => {
    setNewOpen(false);
    const name = await prompt({ title: 'Nova rotina', label: 'Nome da rotina', placeholder: 'Hipertrofia · outubro', confirmLabel: 'Escolher treinos' });
    if (name === null) return;
    go(`/treinos/escolher?nome=${encodeURIComponent(name.trim())}`);
  };

  const view = (all: boolean) => {
    if (all === showAll) return;
    setParams(all ? { ver: 'todos' } : {}, { replace: true });
    window.scrollTo(0, 0);
  };

  const activate = async (p: Program) => {
    const ok = await confirm({
      title: `Ativar "${p.name}"?`,
      message: active
        ? `A rotina "${active.name}" será encerrada. O histórico dela continua guardado.`
        : 'Ela passa a definir o seu próximo treino.',
      confirmLabel: 'Ativar rotina',
    });
    if (!ok) return;
    await activateProgram(p.id);
    toast('Rotina ativada');
  };

  const workoutRow = (w: Workout) => {
    const last = lastDone(w.id);
    const count = itemCount(w.id);
    return (
      <Link key={w.id} to={`/treino/${w.id}`} className="row tap-row workout-line">
        <div className="letter">{w.letter}</div>
        <div className="col grow">
          <div className="row" style={{ gap: 8 }}>
            <span className="ellipsis" style={{ fontWeight: 700 }}>
              {w.name}
            </span>
          </div>
          <span className="tiny muted">
            {count} {count === 1 ? 'exercício' : 'exercícios'}
            {last ? ` · feito em ${dayMonth(last.date)}` : ''}
          </span>
        </div>
        <Icon name="next" size={20} color="var(--muted)" />
      </Link>
    );
  };

  return (
    <main className="screen">
      <header className="tab-head">
        <h1 className="h1">
          <button
            type="button"
            className="title-menu"
            aria-haspopup="menu"
            aria-expanded={titleOpen}
            onClick={(e) => {
              setTitleAnchor(e.currentTarget);
              setTitleOpen(true);
            }}
          >
            {showAll ? 'Todos os treinos' : 'Treinos'}
            <Icon name="down" size={18} stroke={2.6} />
          </button>
        </h1>
        <div className="actions">
          {!showAll && (
            <Link to="/exercicios?buscar=1" className="glass circle" aria-label="Buscar exercício">
              <Icon name="search" size={21} />
            </Link>
          )}
          <button
            type="button"
            className="glass circle"
            aria-label={showAll ? 'Novo treino' : 'Nova rotina'}
            onClick={() => (showAll ? void newWorkout(NO_PROGRAM) : newProgram())}
          >
            <Icon name="plus" size={22} stroke={2.4} />
          </button>
        </div>
      </header>
      <GlassMenu
        open={titleOpen}
        anchor={titleAnchor}
        onClose={() => setTitleOpen(false)}
        align="left"
        width={250}
        label="Ver"
        options={[
          { key: 'rotinas', label: 'Rotinas', checked: !showAll, onSelect: () => view(false) },
          { key: 'todos', label: 'Todos os treinos', checked: showAll, onSelect: () => view(true) },
        ]}
      />

      {showAll && <AllWorkouts programs={programs} workouts={workouts} items={items} />}

      {!showAll && programs.length === 0 && (
        <EmptyState
          title="Nenhuma rotina ainda"
          text="Uma rotina reúne os treinos que você está seguindo (A, B, C…). Deixe as próximas prontas e ative quando for trocar."
          action={{ label: 'Criar minha primeira rotina', onClick: newProgram }}
        />
      )}

      {!showAll && active && (
        <section className="card accent">
          <Link to={`/ficha/${active.id}`} className="tap-head row between" aria-label={`Abrir a rotina ${active.name}`}>
            <span className="col" style={{ minWidth: 0 }}>
              <span className="display ellipsis" style={{ fontSize: 20 }}>
                {active.name}
              </span>
              <span className="tiny muted">
                {active.startedAt ? `Desde ${dayMonth(toISODate(new Date(active.startedAt)))} · ` : ''}
                {sessionCount(active.id)} {sessionCount(active.id) === 1 ? 'treino feito' : 'treinos feitos'}
              </span>
            </span>
            <span className="active-tag">
              <i aria-hidden="true" />
              Ativa
            </span>
          </Link>
          {workoutsOf(active.id).map(workoutRow)}
          <button type="button" className="card-row-btn" onClick={(e) => addTo.add(active.id, e.currentTarget)}>
            <Icon name="plus" /> Adicionar treino
          </button>
        </section>
      )}

      {!showAll && others.length > 0 && (
        <section className="stack">
          <div className="section-head">
            <h2 className="h2">Outras rotinas</h2>
          </div>
          {/* Todas num cartão só, com linhas finas; o chevron abre os treinos da rotina e o "Ativar". */}
          <LongPressSort ids={others.map((p) => p.id)} onReorder={(ids) => void reorderPrograms(ids)} className="other-list">
            {(id) => {
              const p = others.find((x) => x.id === id)!;
              const ws = workoutsOf(p.id);
              const open = expanded.has(p.id);
              const status =
                p.status === 'ready'
                  ? `Pronta para usar · ${ws.length} ${ws.length === 1 ? 'treino' : 'treinos'}`
                  : `Encerrada${p.endedAt ? ` em ${fullDate(toISODate(new Date(p.endedAt)))}` : ''} · ${sessionCount(p.id)} no histórico`;
              return (
                <div className={`other-prog ${open ? 'open' : ''}`}>
                  <button type="button" className={`other-head ${open ? 'open' : ''}`} aria-expanded={open} onClick={() => toggle(p.id)}>
                    <span className="col grow" style={{ minWidth: 0 }}>
                      <span className="ellipsis" style={{ fontWeight: 500 }}>
                        {p.name}
                      </span>
                      <span className="tiny muted">{status}</span>
                    </span>
                    <span className="caret">
                      <Icon name="caret" size={13} stroke={2.5} color={open ? 'var(--accent)' : 'var(--muted)'} />
                    </span>
                  </button>
                  {/* Sempre na tela, fechada com altura 0: abre e fecha deslizando (CSS). */}
                  <div className="other-collapse" inert={!open}>
                    <div className="other-clip">
                    <div className="other-body">
                      {ws.map((w) => {
                        const last = lastDone(w.id);
                        const count = itemCount(w.id);
                        return (
                          <Link key={w.id} to={`/treino/${w.id}`} className="other-workout tap-row" draggable={false}>
                            <span className="letter-tile sm">{w.letter}</span>
                            <span className="col grow" style={{ minWidth: 0 }}>
                              <span className="ellipsis" style={{ fontWeight: 500 }}>
                                {w.name}
                              </span>
                              <span className="tiny muted">
                                {count} {count === 1 ? 'exercício' : 'exercícios'}
                                {last ? ` · feito em ${dayMonth(last.date)}` : ''}
                              </span>
                            </span>
                            <Icon name="next" size={18} color="var(--muted)" />
                          </Link>
                        );
                      })}
                      {ws.length === 0 && <span className="small muted other-workout">Nenhum treino nesta rotina.</span>}
                      <div className="other-foot">
                        <Link to={`/ficha/${p.id}`} className="other-open" draggable={false}>
                          Abrir rotina
                          <Icon name="next" size={16} stroke={2.2} />
                        </Link>
                        <button type="button" className="other-activate" onClick={() => activate(p)}>
                          Ativar
                        </button>
                      </div>
                    </div>
                    </div>
                  </div>
                </div>
              );
            }}
          </LongPressSort>
        </section>
      )}

      {addTo.menu}
      <Sheet open={newOpen} onClose={() => setNewOpen(false)} title="Nova rotina">
        <MenuGroup>
          <MenuItem icon="plus" label="Criar do zero" sub="Monte os treinos escolhendo os exercícios" onClick={newEmptyProgram} />
          {workouts.length > 0 && (
            <MenuItem icon="list" label="Usar meus treinos" sub="Escolha entre os que você já cadastrou" onClick={newFromMine} />
          )}
          <MenuItem
            icon="paste"
            label="Colar treino pronto"
            sub="Cole o texto e o app monta a rotina sozinho"
            onClick={() => {
              setNewOpen(false);
              go('/treinos/colar');
            }}
          />
        </MenuGroup>
      </Sheet>
    </main>
  );
}
