import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Link } from 'react-router-dom';
import { useSlideNavigate } from '../lib/nav';
import { useDialogs } from '../components/Dialogs';
import { MenuGroup, MenuItem } from '../components/ActionMenu';
import { Icon } from '../components/Icon';
import { EmptyState, LoadingScreen } from '../components/Layout';
import { ExerciseThumb } from '../components/Media';
import { cardioElapsed, useCardio, useCardioNow } from '../components/CardioTimer';
import { useRest } from '../components/RestTimer';
import { Ring } from '../components/Ring';
import { IntervalConfigButtons, intervalTotal, TirosRunner } from '../components/Intervals';
import { RestSheet, SetRow, SetTypeSheet, UniChip } from '../components/SetRow';
import { ReorderHint, ReorderList, type ReorderEntry } from '../components/ReorderScreen';
import { SwipeRow } from '../components/SwipeRow';
import { LogPills } from '../components/LogPills';
import { Sheet, useSheetDismiss } from '../components/Sheet';
import { formatDuration, isCardio, logTypeName } from '../lib/cardio';
import { db } from '../lib/db';
import { loadText, setLabels } from '../lib/equipment';
import { exerciseOrMissing, useExercises } from '../lib/exercises';
import { num, pad2 } from '../lib/format';
import { useNow, useStatusBarColor, useWakeLock } from '../lib/hooks';
import {
  addSet,
  deleteSession,
  finishSession,
  getActiveSession,
  getProfile,
  reorderSessionItems,
  removeSessionItem,
  removeSet,
  sessionItemsOf,
  setSessionItemDone,
  setItemDistUnit,
  setItemLogType,
  setSessionItemUnit,
  setSetUni,
  toggleSessionSuperset,
  updateSessionItem,
  updateSet,
} from '../lib/repo';
import { summarize } from '../lib/stats';
import type { DoneSet, SessionItem } from '../lib/types';
import { groupSupersets, restText } from '../lib/workout';

function elapsedText(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor(s / 60) % 60;
  if (h > 0) return `${h}h ${pad2(m)}min`;
  return `${m}min ${pad2(s % 60)}s`;
}

export function ActiveSession() {
  const go = useSlideNavigate();
  const { confirm, toast } = useDialogs();
  const rest = useRest();
  const cardioTimer = useCardio();
  const { map } = useExercises();
  const now = useNow(1000);
  const [typeMenu, setTypeMenu] = useState<{ itemId: string; index: number } | null>(null);
  const [restFor, setRestFor] = useState<string | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [reorderOpen, setReorderOpen] = useState(false);
  // Anotação aberta pelo botão Nota (com texto, ela aparece sempre).
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const noteShown = (it: SessionItem) => !!it.note || noteFor === it.id;
  // Abre o campo e já põe o cursor nele ainda dentro do toque, para o iPhone abrir o teclado.
  const openNote = (id: string) => {
    flushSync(() => setNoteFor(id));
    document.getElementById(`note-${id}`)?.focus();
  };

  const data = useLiveQuery(async () => {
    const session = await getActiveSession();
    const items = session ? await sessionItemsOf(session.id) : [];
    const workout = session?.workoutId ? await db.workouts.get(session.workoutId) : undefined;
    const profile = await getProfile();
    return { session, items, workout, profile };
  }, []);
  useWakeLock(!!data?.session);
  // A barra do relógio fica da cor do topo do treino (--session-head no CSS).
  useStatusBarColor('#1c1c1e', !!data?.session);

  if (!data) return <LoadingScreen back="/" />;
  const { session, items, workout, profile } = data;
  if (!session) {
    return (
      <main className="screen no-tabs session-screen">
        <EmptyState title="Nenhum treino em andamento" text="Comece um treino pela tela Início." action={{ label: 'Ir para o Início', to: '/' }} />
      </main>
    );
  }

  const defaultRest = workout?.restSeconds ?? profile.restSeconds;
  const restOf = (it: SessionItem) => it.restSeconds ?? defaultRest;
  const stats = summarize(items);
  const elapsed = session.startedAt ? (now - session.startedAt) / 1000 : 0;
  const groups = groupSupersets(items);

  const onToggleSet = async (it: SessionItem, index: number, s: DoneSet, values: Partial<DoneSet>) => {
    const willBeDone = !s.done;
    await updateSet(it.id, index, { ...values, done: willBeDone });
    if (!willBeDone) return;
    const group = groups.find((g) => g.some((x) => x.id === it.id)) ?? [it];
    const pos = group.findIndex((x) => x.id === it.id);
    if (group.length > 1 && pos < group.length - 1) {
      toast(`Agora: ${exerciseOrMissing(map, group[pos + 1].exerciseId).name}`);
      return;
    }
    const seconds = restOf(it);
    if (seconds > 0) {
      const n = nextInfo(it, index);
      rest.start(seconds, n.push, n.line);
    }
  };

  /** Cronômetro do cardio concluído: grava o tempo na série, marca como feita e abre o km para digitar. */
  const finishCardio = (it: SessionItem, withDist: boolean) => {
    const r = cardioTimer.finish();
    if (!r) return;
    const s = it.sets[r.setIndex];
    if (!s) return;
    // Foca ainda dentro do toque: só assim o iPhone abre o teclado.
    const input = withDist ? document.querySelector<HTMLInputElement>(`[data-dist="${it.id}:${r.setIndex}"]`) : null;
    input?.focus();
    const save = s.done ? updateSet(it.id, r.setIndex, { secs: r.secs }) : onToggleSet(it, r.setIndex, s, { secs: r.secs });
    void save.then(() => {
      if (input && document.activeElement === input) setTimeout(() => input.select(), 50);
    });
  };

  const deleteSet = (itemId: string, index: number) => {
    cardioTimer.setRemoved(itemId, index);
    return removeSet(itemId, index);
  };

  /**
   * Fim do descanso: o texto do aviso do iPhone (`push`) e a linha do aviso no app (`line`, com o exercício,
   * a série e a carga), da próxima série deste exercício ou do próximo exercício.
   */
  const nextInfo = (it: SessionItem, index: number): { push: string; line: string | null } => {
    const lineOf = (x: SessionItem, j: number) => {
      const s = x.sets[j];
      const label = setLabels(x.sets.map((y) => y.type))[j];
      const load = s.load ?? s.prevLoad ?? null;
      const loadPart = load && !isCardio(x.logType) ? ` · ${loadText(load, x.unit)}` : '';
      return `${exerciseOrMissing(map, x.exerciseId).name} · série ${label}${loadPart}`;
    };
    const j = it.sets.findIndex((x, k) => k !== index && !x.done);
    if (j >= 0) return { push: `Próxima série: ${exerciseOrMissing(map, it.exerciseId).name}`, line: lineOf(it, j) };
    const next = items.find((x) => x.id !== it.id && !x.done && x.sets.some((y) => !y.done));
    if (!next) return { push: 'Hora de continuar o treino.', line: null };
    return { push: `Próximo exercício: ${exerciseOrMissing(map, next.exerciseId).name}`, line: lineOf(next, next.sets.findIndex((y) => !y.done)) };
  };

  const finish = async () => {
    // Pergunta sempre (um toque sem querer não conclui), mostrando o que foi feito.
    const empty = items.filter((i) => !i.sets.some((s) => s.done) && !i.done).length;
    const planItems = items.filter((i) => !i.extra).length;
    const parts = [
      elapsedText(elapsed),
      `${stats.setsDone} ${stats.setsDone === 1 ? 'série' : 'séries'}`,
      `${stats.planExercises} de ${planItems} ${planItems === 1 ? 'exercício' : 'exercícios'}`,
    ];
    const warning =
      items.length === 0 || empty === items.length
        ? 'Nenhuma série foi marcada.'
        : empty > 0
          ? `${empty} ${empty === 1 ? 'exercício ficou' : 'exercícios ficaram'} sem nenhuma série marcada.`
          : '';
    const ok = await confirm({
      title: 'Concluir o treino?',
      message: [parts.join(' · '), warning].filter(Boolean).join('\n'),
      confirmLabel: 'Concluir treino',
      cancelLabel: 'Continuar treinando',
    });
    if (!ok) return;
    await finishSession(session.id);
    rest.stop();
    cardioTimer.cancel();
    go(`/sessao/${session.id}/resumo`, { replace: true });
  };

  const discard = async () => {
    const ok = await confirm({
      title: 'Descartar este treino?',
      message: 'Tudo que foi marcado nele será apagado e ele não entra no calendário.',
      confirmLabel: 'Descartar treino',
      danger: true,
    });
    if (!ok) return;
    await deleteSession(session.id);
    rest.stop();
    cardioTimer.cancel();
    go('/', { dir: 'back', replace: true });
  };

  const menuItem = items.find((i) => i.id === menuFor);
  const menuIndex = menuItem ? items.indexOf(menuItem) : -1;
  const typeItem = typeMenu ? items.find((i) => i.id === typeMenu.itemId) : undefined;
  const typeSet = typeItem && typeMenu ? typeItem.sets[typeMenu.index] : undefined;
  const restItem = items.find((i) => i.id === restFor);

  const card = (it: SessionItem) => {
    const ex = exerciseOrMissing(map, it.exerciseId);
    const labels = setLabels(it.sets.map((s) => s.type));
    const unitLabel = it.unit === 'placa' ? 'Placa' : it.unit;
    const logType = it.logType ?? ex.logType;
    const distUnit = it.distUnit ?? ex.distUnit;
    const cardio = isCardio(logType);
    return (
      <section key={it.id} className="ex-card">
        <div className="ex-head">
          <Link to={`/exercicio/${it.exerciseId}`} className="ex-title">
            <span className="ex-avatar">
              <ExerciseThumb exercise={ex} />
            </span>
            <span className="ex-name">{ex.name}</span>
          </Link>
          <button
            type="button"
            className={`check-circle sm ${it.done ? 'on' : ''}`}
            aria-pressed={it.done}
            aria-label={it.done ? `Desmarcar ${ex.name}` : `Marcar todas as séries de ${ex.name}`}
            onClick={() => setSessionItemDone(it.id, !it.done)}
          >
            <Icon name="check" size={18} stroke={3} className="check-draw" />
          </button>
          <button type="button" className="icon-btn ghost" aria-label={`Opções de ${ex.name}`} onClick={() => setMenuFor(it.id)}>
            <Icon name="more" />
          </button>
        </div>
        <div className="chip-row">
          {cardio && (
            <span className="log-tag">
              {logType === 'tiros' && <Icon name="bolt" size={15} />}
              {logTypeName(logType)}
            </span>
          )}
          {logType === 'tiros' && (
            <span className="log-tag">
              <Icon name="timer" size={15} /> Total: {formatDuration(intervalTotal(it.interval))}
            </span>
          )}
          {logType !== 'tiros' && (
            <button type="button" className="rest-link" onClick={() => setRestFor(it.id)}>
              <Icon name="timer" size={16} /> Descanso: {restText(restOf(it))}
            </button>
          )}
          <button type="button" className={`chip-btn ${noteShown(it) ? 'on' : ''}`} aria-expanded={noteShown(it)} onClick={() => openNote(it.id)}>
            <Icon name="note" size={16} /> Nota
          </button>
          {!cardio && <UniChip sets={it.sets} />}
        </div>
        {noteShown(it) && <NoteField item={it} onEmpty={() => setNoteFor((cur) => (cur === it.id ? null : cur))} />}
        {logType === 'tiros' && (
          <div className="stack">
            <IntervalConfigButtons value={it.interval} onChange={(interval) => updateSessionItem(it.id, { interval })} />
            <TirosRunner itemId={it.id} config={it.interval} onFinished={(n) => toast(`${n} tiros concluídos`)} />
          </div>
        )}
        <div className="sets">
          {(logType !== 'tiros' || it.sets.length > 0) && (
            <div className={`set-row head ${cardio ? (logType === 'tempo' ? 'c-t' : 'c-tk') : ''}`}>
              <span style={{ textAlign: 'center' }}>{logType === 'tiros' ? 'Tiro' : 'Série'}</span>
              <span style={{ textAlign: 'center' }}>Anterior</span>
              {!cardio && <span style={{ textAlign: 'center' }}>{unitLabel}</span>}
              {!cardio && <span style={{ textAlign: 'center' }}>Reps</span>}
              {cardio && logType !== 'tempo' && <span style={{ textAlign: 'center' }}>{distUnit}</span>}
              {cardio && <span style={{ textAlign: 'center' }}>Tempo</span>}
              {/* ✓ maior que as letras sem deixar a linha mais alta (a margem negativa come a sobra). */}
              <span style={{ display: 'flex', justifyContent: 'center', margin: '-2px 0' }}>
                <Icon name="check" size={18} stroke={1.6} />
              </span>
            </div>
          )}
          {it.sets.map((s, i) => (
            <SwipeRow key={i} onDelete={() => deleteSet(it.id, i)}>
              <SetRow
                label={labels[i]}
                set={s}
                unit={it.unit}
                name={ex.name}
                logType={logType}
                distUnit={distUnit}
                fieldId={`${it.id}:${i}`}
                onOpenMenu={() => setTypeMenu({ itemId: it.id, index: i })}
                onCommit={(changes) => updateSet(it.id, i, changes)}
                onToggle={(values) => onToggleSet(it, i, s, values)}
              />
            </SwipeRow>
          ))}
          {(logType === 'tempo' || logType === 'tempo_km') && (
            <CardioPanel item={it} label={ex.name} onFinish={() => finishCardio(it, logType === 'tempo_km')} />
          )}
          {logType !== 'tiros' && (
            <button type="button" className="btn soft small block" onClick={() => addSet(it.id)}>
              <Icon name="plus" /> Adicionar série
            </button>
          )}
        </div>
      </section>
    );
  };

  return (
    <main className="screen no-tabs tight session-live">
      <div className="topbar sticky-top">
        <Link to="/" data-nav="back" className="glass circle" aria-label="Recolher o treino (ele continua)">
          <Icon name="down" size={22} />
        </Link>
        <span className="topbar-title col" style={{ gap: 0, alignItems: 'center', minWidth: 0 }}>
          <span>Registrar treino</span>
          <span className="tiny muted ellipsis" style={{ maxWidth: '100%', fontWeight: 500 }}>
            {session.title}
          </span>
        </span>
        <button type="button" className="pill-primary" onClick={finish}>
          Concluir
        </button>
      </div>

      <div className="stats-row" style={{ gridTemplateColumns: `repeat(${stats.volume > 0 && stats.km > 0 ? 4 : 3}, minmax(0, 1fr))` }}>
        <div>
          <span>Duração</span>
          <b style={{ color: 'var(--accent)' }}>{elapsedText(elapsed)}</b>
        </div>
        {(stats.volume > 0 || stats.km === 0) && (
          <div>
            <span>Volume</span>
            <b>{num(stats.volume, 0)} kg</b>
          </div>
        )}
        {stats.km > 0 && (
          <div>
            <span>Distância</span>
            <b>{num(stats.km, 2)} km</b>
          </div>
        )}
        <div>
          <span>Séries</span>
          <b>{stats.setsDone}</b>
        </div>
      </div>

      {items.length === 0 && (
        <div className="session-empty">
          <Icon name="kettlebell" size={48} stroke={1.7} />
          <span className="title">Treino livre</span>
          <span>Adicione os exercícios conforme for fazendo.</span>
        </div>
      )}

      {groups.map((g) =>
        g.length === 1 ? (
          card(g[0])
        ) : (
          <div key={g[0].id} className="ss-group">
            <span className="ss-label">Superset</span>
            {g.map(card)}
          </div>
        ),
      )}

      <Link to="/sessao/adicionar" className="btn primary block session-btn">
        <Icon name="plus" /> Adicionar exercício
      </Link>
      <button type="button" className="btn block danger session-btn" onClick={discard}>
        Descartar treino
      </button>

      <SetTypeSheet
        open={!!typeMenu}
        onClose={() => setTypeMenu(null)}
        current={typeSet?.type}
        subtitle={typeItem ? exerciseOrMissing(map, typeItem.exerciseId).name : undefined}
        uni={typeSet?.uni}
        onPick={async (t) => {
          if (typeMenu) await updateSet(typeMenu.itemId, typeMenu.index, { type: t });
          setTypeMenu(null);
        }}
        onUni={
          typeItem && !isCardio(typeItem.logType ?? exerciseOrMissing(map, typeItem.exerciseId).logType)
            ? (uni) => typeMenu && setSetUni(typeMenu.itemId, typeMenu.index, uni)
            : undefined
        }
        onRemove={async () => {
          if (typeMenu) await deleteSet(typeMenu.itemId, typeMenu.index);
          setTypeMenu(null);
        }}
      />

      <RestSheet
        open={!!restItem}
        onClose={() => setRestFor(null)}
        value={restItem ? restOf(restItem) : defaultRest}
        onPick={async (s) => {
          if (restItem) await updateSessionItem(restItem.id, { restSeconds: s });
          setRestFor(null);
        }}
      />

      <Sheet open={!!menuItem} onClose={() => setMenuFor(null)} title={menuItem ? exerciseOrMissing(map, menuItem.exerciseId).name : undefined}>
        {menuItem && (
          <>
            <LogPills
              logType={menuItem.logType ?? exerciseOrMissing(map, menuItem.exerciseId).logType}
              distUnit={menuItem.distUnit ?? exerciseOrMissing(map, menuItem.exerciseId).distUnit}
              unit={menuItem.unit}
              onType={(t) => void setItemLogType('sessionItems', menuItem.id, menuItem.exerciseId, t)}
              onDistUnit={(u) => void setItemDistUnit('sessionItems', menuItem.id, menuItem.exerciseId, u)}
              onUnit={(u) => void setSessionItemUnit(menuItem.id, menuItem.exerciseId, u)}
            />
            <MenuGroup>
              <MenuItem icon="swap" label="Substituir exercício" to={`/sessao/substituir/${menuItem.id}`} onClick={() => setMenuFor(null)} />
              <MenuItem icon="chart" label="Ver exercício e progresso" to={`/exercicio/${menuItem.exerciseId}`} onClick={() => setMenuFor(null)} />
              {items.length > 1 && (
                <MenuItem
                  icon="sort"
                  label="Reordenar exercícios"
                  onClick={() => {
                    setMenuFor(null);
                    setReorderOpen(true);
                  }}
                />
              )}
              {menuIndex < items.length - 1 && (
                <MenuItem
                  icon="link"
                  label={menuItem.supersetNext ? 'Separar do superset' : 'Fazer superset com o próximo'}
                  onClick={async () => {
                    await toggleSessionSuperset(menuItem.id);
                    setMenuFor(null);
                  }}
                />
              )}
            </MenuGroup>
            <MenuGroup>
              <MenuItem
                icon="x"
                label="Tirar do treino"
                danger
                onClick={async () => {
                  const ok = await confirm({ title: 'Tirar este exercício do treino?', confirmLabel: 'Tirar', danger: true });
                  if (!ok) return;
                  if (cardioTimer.state?.itemId === menuItem.id) cardioTimer.cancel();
                  await removeSessionItem(menuItem.id);
                  setMenuFor(null);
                }}
              />
            </MenuGroup>
          </>
        )}
      </Sheet>

      {reorderOpen && <ReorderSheet sessionId={session.id} items={items} onClose={() => setReorderOpen(false)} />}
    </main>
  );
}

/** Como o exercício está no treino, para a lista de reordenar. */
function progressText(it: SessionItem): { detail: string; detailOk?: boolean } {
  const done = it.sets.filter((s) => s.done).length;
  if (it.done || (it.sets.length > 0 && done === it.sets.length)) return { detail: '✓ Feito', detailOk: true };
  if (done > 0) return { detail: `${done}/${it.sets.length} séries` };
  return { detail: 'Não começado' };
}

/**
 * Reordenar no treino: a mesma lista da rotina, numa aba por cima do treino. Muda só este treino
 * (a rotina continua igual), e o ⊖ tira o exercício do treino.
 */
function ReorderSheet(props: { sessionId: string; items: SessionItem[]; onClose: () => void }) {
  return (
    <Sheet open onClose={props.onClose} hideClose>
      <ReorderSheetBody {...props} />
    </Sheet>
  );
}

function ReorderSheetBody({ sessionId, items }: { sessionId: string; items: SessionItem[] }) {
  const onClose = useSheetDismiss();
  const { map } = useExercises();
  const { confirm, toast } = useDialogs();
  const cardioTimer = useCardio();
  const [order, setOrder] = useState(() => items.map((it) => it.id));

  const inSuperset = new Set<string>();
  items.forEach((it, i) => {
    if (it.supersetNext && items[i + 1]) {
      inSuperset.add(it.id);
      inSuperset.add(items[i + 1].id);
    }
  });
  const entries: ReorderEntry[] = items.map((it) => ({
    id: it.id,
    name: exerciseOrMissing(map, it.exerciseId).name,
    ss: inSuperset.has(it.id),
    ...progressText(it),
  }));

  const save = async () => {
    const same = order.length === items.length && order.every((id, i) => items[i].id === id);
    if (same) return onClose();
    const removed = items.filter((it) => !order.includes(it.id));
    const withSets = removed.filter((it) => it.sets.some((s) => s.done));
    if (withSets.length > 0) {
      const ok = await confirm({
        title: withSets.length === 1 ? `Tirar ${exerciseOrMissing(map, withSets[0].exerciseId).name} do treino?` : `Tirar ${withSets.length} exercícios do treino?`,
        message: 'As séries já marcadas serão apagadas.',
        confirmLabel: 'Tirar',
        danger: true,
      });
      if (!ok) return;
    }
    if (removed.some((it) => cardioTimer.state?.itemId === it.id)) cardioTimer.cancel();
    await reorderSessionItems(sessionId, order);
    toast(removed.length > 0 ? `Ordem salva · ${removed.length} ${removed.length === 1 ? 'tirado' : 'tirados'}` : 'Ordem salva');
    onClose();
  };

  return (
    <>
      <div className="reorder-head">
        <button type="button" className="text-btn" style={{ justifySelf: 'start' }} onClick={onClose}>
          Cancelar
        </button>
        <span className="sheet-title">Reordenar</span>
        <button type="button" className="pill-primary" onClick={() => void save()}>
          Concluído
        </button>
      </div>
      <ReorderHint remove="tira do treino" />
      <ReorderList
        entries={entries}
        order={order}
        onOrder={setOrder}
        lead={(entry) => (
          <span className="ex-avatar">
            <ExerciseThumb exercise={exerciseOrMissing(map, items.find((x) => x.id === entry.id)?.exerciseId ?? '')} />
          </span>
        )}
      />
    </>
  );
}

/** Cronômetro do cardio dentro do card: iniciar na próxima série, ver o tempo, pausar e concluir. */
function CardioPanel({ item, label, onFinish }: { item: SessionItem; label: string; onFinish: () => void }) {
  const timer = useCardio();
  const st = timer.state;
  const mine = st?.itemId === item.id;
  const now = useCardioNow(mine && st?.startedAt !== null);

  if (!mine) {
    const index = item.sets.findIndex((s) => !s.done);
    if (index < 0) return null;
    const s = item.sets[index];
    const target = s.targetSecs ?? s.prevSecs ?? null;
    if (st) {
      return <p className="tiny muted cardio-busy">O cronômetro está contando em {st.label}.</p>;
    }
    return (
      <button type="button" className="cardio-start" onClick={() => timer.start(item.id, index, label, target)}>
        <span className="cardio-play" aria-hidden="true">
          <Icon name="play" size={20} />
        </span>
        <span className="col" style={{ gap: 1, alignItems: 'flex-start' }}>
          <span style={{ fontWeight: 700 }}>Iniciar cronômetro</span>
          <span className="tiny muted">
            {item.sets.length > 1 ? `Série ${index + 1}` : 'Conta o tempo da série'}
            {target ? ` · meta ${formatDuration(target)}, avisa ao chegar` : ''}
          </span>
        </span>
      </button>
    );
  }

  return <CardioRun item={item} now={now} onFinish={onFinish} />;
}

/**
 * Cronômetro rodando, no exercício: anel que enche até a meta com o tempo no meio, pausar à esquerda e
 * concluir à direita. Enquanto ele está à vista, a pílula do cardio embaixo some (marca no <html>).
 */
function CardioRun({ item, now, onFinish }: { item: SessionItem; now: number; onFinish: () => void }) {
  const timer = useCardio();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const root = document.documentElement;
    // Desconta o topo fixo do treino e a parte de baixo, onde fica a pílula.
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) root.dataset.cardioCard = 'on';
        else delete root.dataset.cardioCard;
      },
      { rootMargin: '-120px 0px -90px 0px', threshold: 0.3 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      delete root.dataset.cardioCard;
    };
  }, []);

  const st = timer.state;
  if (!st) return null;
  const running = st.startedAt !== null;
  const secs = Math.floor(cardioElapsed(st, now) / 1000);
  const target = st.targetSecs;
  // Sem meta, o anel dá uma volta por minuto (como um cronômetro).
  const frac = target ? secs / target : (secs % 60) / 60;
  const serie = item.sets.length > 1 ? `Série ${st.setIndex + 1} · ` : '';
  const status = st.alerted
    ? 'Meta atingida · continua contando'
    : !running
      ? 'Pausado'
      : target && secs < target
        ? `Faltam ${formatDuration(target - secs)}`
        : 'Contando';
  return (
    <div className="cardio-run" role="timer" aria-live="off" ref={ref}>
      <div className="cardio-row">
        <button type="button" className="glass circle cardio-side" onClick={running ? timer.pause : timer.resume} aria-label={running ? 'Pausar' : 'Continuar'}>
          <Icon name={running ? 'pause' : 'play'} size={22} stroke={2.6} />
        </button>
        <Ring size={104} stroke={7} frac={frac} tone={st.alerted ? 'success' : 'accent'} className={`cardio-ring${target ? '' : ' free'}`}>
          <span className="cardio-time">{formatDuration(secs) || '0:00'}</span>
          <span className="cardio-of">{target ? `de ${formatDuration(target)}` : 'sem meta'}</span>
        </Ring>
        <button type="button" className="pill-primary cardio-side" onClick={onFinish} aria-label="Concluir a série">
          <Icon name="check" size={24} stroke={3} />
        </button>
      </div>
      <span className="cardio-foot">
        {serie}
        {status} ·{' '}
        <button type="button" className="cardio-cancel" onClick={timer.cancel} aria-label="Cancelar sem salvar">
          Cancelar
        </button>
      </span>
    </div>
  );
}

/** Anotação do exercício: aparece quando já tem texto ou depois de tocar em "Nota". Vazia, some ao sair do campo. */
function NoteField({ item, onEmpty }: { item: SessionItem; onEmpty: () => void }) {
  const [note, setNote] = useState(item.note ?? '');
  useEffect(() => setNote(item.note ?? ''), [item.note]);
  return (
    <label className="ex-note-row">
      <Icon name="note" size={16} />
      <input
        id={`note-${item.id}`}
        className="ex-note"
        value={note}
        placeholder="Adicionar anotação…"
        aria-label="Anotação do exercício"
        enterKeyHint="done"
        onChange={(e) => setNote(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
        onBlur={() => {
          const clean = note.trim();
          if (clean !== (item.note ?? '')) void updateSessionItem(item.id, { note: clean });
          if (!clean) onEmpty();
        }}
      />
    </label>
  );
}

