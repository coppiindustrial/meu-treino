import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useDialogs } from '../components/Dialogs';
import { Icon } from '../components/Icon';
import { BackButton, TopBar } from '../components/Layout';
import { ExerciseThumb } from '../components/Media';
import { EquipmentPicker, MusclePicker } from '../components/Pickers';
import { db } from '../lib/db';
import { equipmentName } from '../lib/equipment';
import { exerciseOrMissing, normalize, useExercises } from '../lib/exercises';
import { muscleName } from '../lib/muscles';
import { historyDepth, markAdded, useSlideNavigate, withTransition } from '../lib/nav';
import {
  addExercisesToSession,
  addExercisesToWorkout,
  getActiveSession,
  replaceSessionItemExercise,
  replaceWorkoutItemExercise,
  sessionSetsKeepable,
} from '../lib/repo';
import type { EquipmentId, MuscleId } from '../lib/types';

type Mode = 'browse' | 'workout' | 'session' | 'replace' | 'sessionReplace' | 'pick';

/** Modo "pick": abre por cima de outra tela (sem trocar de página) e devolve o exercício escolhido. */
export interface PickReplace {
  currentId: string;
  note: string;
  onPick: (exerciseId: string) => void;
  onClose: () => void;
}

export function ExercisePicker({ mode, pick }: { mode: Mode; pick?: PickReplace }) {
  const { workoutId = '', itemId = '' } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const go = useSlideNavigate();
  const { toast, choose } = useDialogs();
  const isReplace = mode === 'replace' || mode === 'sessionReplace' || mode === 'pick';
  const { list, map } = useExercises();
  const [query, setQuery] = useState('');
  const [muscle, setMuscle] = useState<MuscleId | null>(null);
  const [equipment, setEquipment] = useState<EquipmentId | null>(null);
  const [muscleOpen, setMuscleOpen] = useState(false);
  const [equipOpen, setEquipOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);

  // Substituir: o exercício que vai sair (a lista começa pelos do mesmo músculo).
  const replacingDb = useLiveQuery<{ exerciseId: string } | undefined>(
    () => (!itemId ? undefined : mode === 'replace' ? db.workoutItems.get(itemId) : mode === 'sessionReplace' ? db.sessionItems.get(itemId) : undefined),
    [mode, itemId],
  );
  const pickId = pick?.currentId;
  const replacing = useMemo(() => (pickId ? { exerciseId: pickId } : replacingDb), [pickId, replacingDb]);
  const current = replacing ? exerciseOrMissing(map, replacing.exerciseId) : null;
  const presetDone = useRef(false);
  useEffect(() => {
    if (!current || presetDone.current || current.primary === undefined) return;
    presetDone.current = true;
    setMuscle(current.primary);
  }, [current]);
  const usage = useLiveQuery(async () => {
    const items = await db.sessionItems.filter((i) => !i.deleted).toArray();
    const counts: Record<string, number> = {};
    for (const it of items) counts[it.exerciseId] = (counts[it.exerciseId] ?? 0) + 1;
    return counts;
  }, []);

  const filtered = useMemo(() => {
    const q = normalize(query.trim());
    const out = list.filter((e) => {
      if (muscle && e.primary !== muscle && !e.secondary.includes(muscle)) return false;
      if (equipment && e.equipment !== equipment) return false;
      if (q && !normalize(e.name).includes(q)) return false;
      if (replacing && e.id === replacing.exerciseId) return false;
      return true;
    });
    if (muscle) {
      // Primeiro os que têm o músculo como principal
      out.sort((a, b) => Number(b.primary === muscle) - Number(a.primary === muscle));
    }
    return out;
  }, [list, query, muscle, equipment, replacing]);

  const recent = useMemo(() => {
    if (!usage || query || muscle || equipment || mode === 'browse' || isReplace) return [];
    return list
      .filter((e) => (usage[e.id] ?? 0) > 0)
      .sort((a, b) => (usage[b.id] ?? 0) - (usage[a.id] ?? 0))
      .slice(0, 6);
  }, [usage, list, query, muscle, equipment, mode, isReplace]);

  const adding = mode === 'workout' || mode === 'session';

  // Um segundo toque enquanto troca não substitui de novo nem volta duas telas.
  const replacingNow = useRef(false);
  const replaceWith = async (exerciseId: string) => {
    if (replacingNow.current) return;
    replacingNow.current = true;
    if (mode === 'pick') {
      pick?.onPick(exerciseId);
      return;
    }
    if (mode === 'sessionReplace') {
      const item = await db.sessionItems.get(itemId);
      const done = item?.sets.filter((s) => s.done).length ?? 0;
      let keep = false;
      if (item && done > 0) {
        const canKeep = await sessionSetsKeepable(itemId, exerciseId);
        const was = exerciseOrMissing(map, item.exerciseId).name;
        const choice = await choose({
          title: 'Trocar o exercício?',
          message: canKeep
            ? `Você já fez ${done} ${done === 1 ? 'série' : 'séries'} de ${was}. Elas podem continuar no exercício novo ou ser apagadas.`
            : `Você já fez ${done} ${done === 1 ? 'série' : 'séries'} de ${was}. O exercício novo anota de outro jeito, então elas serão apagadas.`,
          options: canKeep
            ? [
                { key: 'keep', label: 'Trocar e manter as séries' },
                { key: 'clear', label: 'Trocar e começar do zero' },
              ]
            : [{ key: 'clear', label: 'Trocar e começar do zero' }],
        });
        if (!choice) {
          replacingNow.current = false;
          return;
        }
        keep = choice === 'keep';
      }
      await replaceSessionItemExercise(itemId, exerciseId, keep);
      toast(`Trocado por ${exerciseOrMissing(map, exerciseId).name}`);
      withTransition('back', () => {
        if (window.history.state && window.history.state.idx > 0) navigate(-1);
        else navigate('/sessao', { replace: true });
      });
      return;
    }
    await replaceWorkoutItemExercise(itemId, exerciseId);
    toast('Exercício substituído');
    withTransition('back', () => {
      if (window.history.state && window.history.state.idx > 0) navigate(-1);
      else navigate(`/treino/${workoutId}?editar=1`, { replace: true });
    });
  };
  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));

  const confirmAdd = async () => {
    if (selected.length === 0) return;
    if (mode === 'workout') {
      await addExercisesToWorkout(workoutId, selected);
      toast(selected.length === 1 ? 'Exercício adicionado' : `${selected.length} exercícios adicionados`);
      // Volta pelo histórico (sem abrir outra cópia do treino); o treino abre em edição pelo aviso.
      markAdded(workoutId);
      if (historyDepth() > 0) go(-1);
      else go(`/treino/${workoutId}?editar=1&novo=1`, { dir: 'back', replace: true });
    } else {
      const s = await getActiveSession();
      if (s) await addExercisesToSession(s.id, selected);
      if (historyDepth() > 0) go(-1);
      else go('/sessao', { dir: 'back', replace: true });
    }
  };

  const createLink =
    mode === 'workout' ? `/exercicios/novo?treino=${workoutId}` : mode === 'session' ? '/exercicios/novo?sessao=1' : '/exercicios/novo';
  const backTo =
    mode === 'workout'
      ? `/treino/${workoutId}`
      : mode === 'replace'
        ? `/treino/${workoutId}?editar=1`
        : mode === 'session' || mode === 'sessionReplace'
          ? '/sessao'
          : '/treinos';

  // Linhas no estilo de lista (sem cartões): foto redonda, nome e músculo; a ordem aparece ao escolher.
  const rowBody = (e: (typeof list)[number]) => (
    <>
      <ExerciseThumb exercise={e} size="round" />
      <span className="xp-text">
        <span className="xp-name">
          {e.name}
          {e.custom && <span className="chip soft-accent">Seu</span>}
        </span>
        <span className="xp-sub">{muscleName(e.primary)}</span>
      </span>
    </>
  );

  const row = (e: (typeof list)[number]) => {
    if (isReplace) {
      return (
        <div key={e.id} className="xp-row">
          <button type="button" className="xp-main" onClick={() => replaceWith(e.id)}>
            {rowBody(e)}
            <Icon name="swap" size={20} color="var(--accent)" />
          </button>
        </div>
      );
    }
    if (!adding) {
      return (
        <div key={e.id} className="xp-row">
          <Link to={`/exercicio/${e.id}`} className="xp-main">
            {rowBody(e)}
            <Icon name="next" size={18} color="var(--muted)" />
          </Link>
        </div>
      );
    }
    const order = selected.indexOf(e.id) + 1;
    const on = order > 0;
    return (
      <div key={e.id} className={`xp-row ${on ? 'on' : ''}`}>
        <button type="button" className="xp-main" aria-pressed={on} onClick={() => toggle(e.id)}>
          {rowBody(e)}
        </button>
        {on ? (
          <button type="button" className="xp-side xp-order" aria-label={`Tirar ${e.name}`} onClick={() => toggle(e.id)}>
            <span>{order}</span>
          </button>
        ) : (
          <Link to={`/exercicio/${e.id}`} className="xp-side xp-info" aria-label={`Ver ${e.name}`}>
            <Icon name="info" size={22} stroke={1.8} />
          </Link>
        )}
      </div>
    );
  };

  return (
    <main className="screen no-tabs tight picker">
      <TopBar
        left={
          pick ? (
            <button type="button" className="glass circle" aria-label="Voltar" onClick={pick.onClose}>
              <Icon name="arrowLeft" size={22} />
            </button>
          ) : (
            <BackButton to={backTo} />
          )
        }
        title={isReplace ? 'Substituir exercício' : adding ? 'Adicionar exercício' : 'Exercícios'}
        right={
          pick ? undefined : (
            <Link to={createLink} className="glass circle" aria-label="Criar exercício">
              <Icon name="plus" size={22} stroke={2.4} />
            </Link>
          )
        }
      />
      {current && (
        <p className="small muted" style={{ margin: 0 }}>
          No lugar de <b style={{ color: 'var(--text)' }}>{current.name}</b>. {pick ? pick.note : mode === 'sessionReplace' ? 'Só muda o treino de hoje; a rotina continua igual.' : 'As séries e a anotação continuam.'}
        </p>
      )}

      <label className="search">
        <Icon name="search" size={20} />
        <input
          type="search"
          placeholder="Buscar exercício"
          aria-label="Buscar exercício"
          autoFocus={params.get('buscar') === '1'}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query && (
          <button type="button" className="icon-btn ghost" style={{ width: 32, minWidth: 32, height: 32 }} aria-label="Limpar busca" onClick={() => setQuery('')}>
            <Icon name="x" size={18} />
          </button>
        )}
      </label>

      <div className="grid-2" style={{ gap: 8 }}>
        <button type="button" className={`filter-btn ${equipment ? 'on' : ''}`} onClick={() => setEquipOpen(true)}>
          <span className="ellipsis">{equipment ? equipmentName(equipment) : 'Equipamentos'}</span>
        </button>
        <button type="button" className={`filter-btn ${muscle ? 'on' : ''}`} onClick={() => setMuscleOpen(true)}>
          <span className="ellipsis">{muscle ? muscleName(muscle) : 'Músculos'}</span>
        </button>
      </div>

      {recent.length > 0 && (
        <section className="xp-list">
          <h2 className="xp-head">Mais usados</h2>
          {recent.map(row)}
        </section>
      )}

      {filtered.length === 0 ? (
        <div className="empty">
          <span className="title">Nada encontrado</span>
          {!pick && (
            <>
              <span className="small">Não achou? Crie o seu com foto ou link do YouTube.</span>
              <Link to={createLink} className="btn primary">
                Criar exercício
              </Link>
            </>
          )}
        </div>
      ) : (
        <section className="xp-list">
          {recent.length > 0 && <h2 className="xp-head">Todos os exercícios</h2>}
          {filtered.map(row)}
        </section>
      )}

      {filtered.length > 0 && !pick && (
        <div className="notice">
          <div className="col grow">
            <span style={{ fontWeight: 700 }}>Não achou o exercício?</span>
            <span className="small muted">Crie o seu com foto da galeria ou link do YouTube.</span>
          </div>
          <Link to={createLink} className="btn small soft">
            Criar
          </Link>
        </div>
      )}

      {adding && selected.length > 0 && (
        <div className="bottom-bar">
          <div className="bottom-bar-inner">
            <button type="button" className="btn big primary grow" onClick={confirmAdd}>
              Adicionar {selected.length} {selected.length === 1 ? 'exercício' : 'exercícios'}
            </button>
          </div>
        </div>
      )}

      <MusclePicker open={muscleOpen} onClose={() => setMuscleOpen(false)} value={muscle} onSelect={setMuscle} allowAll />
      <EquipmentPicker open={equipOpen} onClose={() => setEquipOpen(false)} value={equipment} onSelect={setEquipment} allowAll />
    </main>
  );
}
