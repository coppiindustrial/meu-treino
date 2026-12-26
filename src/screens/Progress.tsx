import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ExerciseSummary, ExerciseTimeline, newSummaryMemo, type SummaryMemo } from '../components/ExerciseProgress';
import { Icon } from '../components/Icon';
import { EmptyState } from '../components/Layout';
import { useCachedLiveQuery } from '../lib/liveCache';
import { ExerciseThumb } from '../components/Media';
import { Sheet } from '../components/Sheet';
import { TitleMenu } from '../components/TitleMenu';
import { exerciseOrMissing, normalize, useExercises, type ExerciseView } from '../lib/exercises';
import { muscleName } from '../lib/muscles';
import { dayMonth } from '../lib/format';
import { exerciseHistory } from '../lib/stats';
import { BodyPanel } from './Body';
import { loadUsedExercises } from '../lib/tabData';

type ProgressTab = 'cargas' | 'corpo';

/**
 * Aba Progresso: Cargas e Corpo numa tela só. O título é o menu que troca entre elas e as duas partes
 * ficam montadas (com os dados já carregados); trocar só desliza o conteúdo. Antes eram duas telas
 * e cada troca remontava tudo do zero: o topo sumia enquanto os dados carregavam ("pisca e volta").
 */
export function Progress() {
  const [params, setParams] = useSearchParams();
  const tab: ProgressTab = params.get('aba') === 'corpo' ? 'corpo' : 'cargas';
  // Direção da entrada do conteúdo: vazio na primeira abertura (sem animação).
  const [enter, setEnter] = useState('');

  const pick = (next: ProgressTab) => {
    if (next === tab) return;
    setEnter(next === 'corpo' ? 'from-right' : 'from-left');
    const p = new URLSearchParams(params);
    if (next === 'corpo') p.set('aba', 'corpo');
    else p.delete('aba');
    setParams(p, { replace: true });
    window.scrollTo(0, 0);
  };

  return (
    <main className="screen tight">
      <header className="tab-head">
        <TitleMenu
          title={tab === 'corpo' ? 'Corpo' : 'Cargas'}
          value={tab}
          options={[
            { key: 'cargas', label: 'Cargas' },
            { key: 'corpo', label: 'Corpo' },
          ]}
          onChange={pick}
          width={220}
        />
        {tab === 'corpo' && (
          <Link to="/progresso/medidas/nova" className="glass circle" aria-label="Registrar medidas">
            <Icon name="plus" size={22} stroke={2.4} />
          </Link>
        )}
      </header>
      <div className={`seg-panel ${tab === 'cargas' ? enter : ''}`} hidden={tab !== 'cargas'}>
        <LoadsPanel />
      </div>
      <div className={`seg-panel ${tab === 'corpo' ? enter : ''}`} hidden={tab !== 'corpo'}>
        <BodyPanel />
      </div>
    </main>
  );
}

type LoadsView = 'resumo' | 'historico';

/**
 * O que a aba Cargas mostrou por último. Ao voltar de outra tela (ex.: o resumo de um treino do histórico)
 * ela abre no mesmo exercício, na mesma parte e no mesmo gráfico, em vez de montar tudo de novo e piscar.
 */
const loadsMemo: { chosen: string | null; view: LoadsView; summary: SummaryMemo } = { chosen: null, view: 'resumo', summary: newSummaryMemo() };

/** Parte Cargas: o exercício escolhido com o Resumo e o Histórico, iguais aos da tela do exercício. */
function LoadsPanel() {
  const { map, ready } = useExercises();
  const [chosen, setChosen] = useState<string | null>(loadsMemo.chosen);
  const [view, setView] = useState<LoadsView>(loadsMemo.view);
  // Direção da entrada ao trocar entre Resumo e Histórico: vazio na primeira abertura (sem animação).
  const [enter, setEnter] = useState('');
  const choose = (id: string) => {
    loadsMemo.chosen = id;
    // Outro exercício começa no primeiro gráfico; o período continua.
    loadsMemo.summary = { ...newSummaryMemo(), period: loadsMemo.summary.period };
    setEnter('');
    setChosen(id);
  };
  const changeView = (v: LoadsView) => {
    if (v === view) return;
    loadsMemo.view = v;
    setEnter(v === 'historico' ? 'from-right' : 'from-left');
    setView(v);
  };

  // Exercícios já feitos (do mais recente para o mais antigo) e a data do último treino de cada um.
  const used = useCachedLiveQuery('progresso', loadUsedExercises, []);

  const selected = chosen ?? used?.ids[0] ?? null;
  const history = useCachedLiveQuery(`progresso:${selected ?? ''}`, async () => (selected ? exerciseHistory(selected) : []), [selected]);

  // Só na primeira vez: a troca de tela espera os dados (data-loading) em vez de mostrar a tela vazia.
  if (!used || !ready || history === undefined) return <div data-loading="" />;

  const ex = selected ? exerciseOrMissing(map, selected) : null;
  if (used.ids.length === 0 || !ex) {
    return <EmptyState title="Ainda sem registros" text="Finalize seu primeiro treino para ver a evolução das cargas aqui." />;
  }

  return (
    <>
      <div className="row between" style={{ gap: 8 }}>
        <ExerciseChooser ex={ex} used={used.ids.map((id) => exerciseOrMissing(map, id))} last={used.last} onPick={choose} />
        <Link to={`/exercicio/${ex.id}`} className="small accent-text" style={{ fontWeight: 600, flex: 'none' }}>
          Ver exercício
        </Link>
      </div>
      <section className="stack" style={{ gap: 0 }}>
        <div className="line-tabs section-tabs" role="tablist" aria-label="Evolução do exercício">
          {(
            [
              ['resumo', 'Resumo'],
              ['historico', 'Histórico'],
            ] as const
          ).map(([v, label]) => (
            <button key={v} type="button" role="tab" aria-selected={view === v} className={view === v ? 'on' : ''} onClick={() => changeView(v)}>
              {label}
            </button>
          ))}
          <span className="line-tabs-bar" aria-hidden="true" style={{ transform: view === 'historico' ? 'translateX(100%)' : 'none' }} />
        </div>
        <div key={`${view}-${ex.id}`} className={`seg-panel ${enter}`}>
          {view === 'resumo' ? (
            <div className="stack">
              <ExerciseSummary ex={ex} history={history} memo={loadsMemo.summary} />
            </div>
          ) : (
            <div className="tl">
              <ExerciseTimeline history={history} />
            </div>
          )}
        </div>
      </section>
    </>
  );
}

/** Nome do exercício com ⌄ (abre a janela) e a janela com busca, recentes e grupos para trocar. */
function ExerciseChooser({ ex, used, last, onPick }: { ex: ExerciseView; used: ExerciseView[]; last: Record<string, string>; onPick: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const recent = used.slice(0, 5);
  const q = normalize(query.trim());
  const found = q ? used.filter((e) => normalize(e.name).includes(q)) : [];
  const rest = used.slice(5);
  const groups = new Map<string, ExerciseView[]>();
  for (const e of rest) {
    const key = muscleName(e.primary);
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  const pick = (id: string) => {
    onPick(id);
    setOpen(false);
    setQuery('');
  };
  const row = (e: ExerciseView) => (
    <button key={e.id} type="button" className="chooser-row" onClick={() => pick(e.id)}>
      <span className="chooser-thumb">
        <ExerciseThumb exercise={e} />
      </span>
      <span className="col grow" style={{ gap: 1, minWidth: 0 }}>
        <span className="ellipsis" style={{ fontWeight: 600 }}>
          {e.name}
        </span>
        <span className="tiny muted">
          {muscleName(e.primary)}
          {last[e.id] ? ` · ${dayMonth(last[e.id])}` : ''}
        </span>
      </span>
      {e.id === ex.id && <Icon name="check" size={18} stroke={3} color="var(--accent)" />}
    </button>
  );

  return (
    <>
      <button type="button" className={`chooser-title ${open ? 'open' : ''}`} aria-expanded={open} onClick={() => setOpen(true)} aria-label={`Exercício: ${ex.name}. Trocar`}>
        <span className="ex-avatar mini">
          <ExerciseThumb exercise={ex} />
        </span>
        <span className="ellipsis">{ex.name}</span>
        <span className="caret">
          <Icon name="caret" size={13} stroke={2.5} color="var(--accent)" />
        </span>
      </button>

      <Sheet open={open} onClose={() => setOpen(false)} title="Escolher exercício" subtitle="Só aparecem os que você já fez">
        <label className="search">
          <Icon name="search" size={20} />
          <input type="search" value={query} placeholder="Buscar exercício" aria-label="Buscar exercício" onChange={(e) => setQuery(e.target.value)} />
        </label>
        <div className="chooser-list">
          {q ? (
            found.length ? (
              <div className="chooser-group">{found.map(row)}</div>
            ) : (
              <p className="small muted" style={{ padding: '12px 4px' }}>
                Nenhum exercício feito com esse nome.
              </p>
            )
          ) : (
            <>
              <span className="chooser-label">Recentes</span>
              <div className="chooser-group">{recent.map(row)}</div>
              {[...groups.entries()].map(([name, list]) => (
                <div key={name}>
                  <span className="chooser-label">{name}</span>
                  <div className="chooser-group">{list.map(row)}</div>
                </div>
              ))}
            </>
          )}
        </div>
      </Sheet>
    </>
  );
}
