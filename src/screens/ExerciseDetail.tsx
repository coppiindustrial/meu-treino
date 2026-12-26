import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ExerciseSummary, ExerciseTimeline } from '../components/ExerciseProgress';
import { useDialogs } from '../components/Dialogs';
import { Icon } from '../components/Icon';
import { BackButton, EmptyState, LoadingScreen, TopBar } from '../components/Layout';
import { GlassMenu } from '../components/Glass';
import type { IconName } from '../components/Icon';
import { ExerciseMedia, ExerciseThumb } from '../components/Media';
import { MuscleFigure } from '../components/MuscleFigure';
import { isCardio, LOG_TYPES, logTypeName } from '../lib/cardio';
import { equipmentName, UNITS } from '../lib/equipment';
import { useExercises } from '../lib/exercises';
import { isGroup, muscleName } from '../lib/muscles';
import { savePref } from '../lib/repo';
import { exerciseHistory } from '../lib/stats';
import type { LoadUnit, LogType } from '../lib/types';

/** Ícone de cada tipo de registro no menu de Ajustes. */
const LOG_ICONS: Record<LogType, IconName> = { carga: 'dumbbell', tempo: 'timer', tempo_km: 'flag', tiros: 'flame' };

const TABS = ['Resumo', 'Histórico', 'Instruções', 'Ajustes'] as const;
const TAB_SLUGS = ['resumo', 'historico', 'instrucoes', 'ajustes'];

export function ExerciseDetail() {
  const { exerciseId = '' } = useParams();
  const { map, ready } = useExercises();
  const { toast } = useDialogs();
  // A aba fica no endereço (?aba=historico): ao voltar de um treino aberto pelo Histórico, ela reabre ali.
  const [params, setParams] = useSearchParams();
  const tab = Math.max(0, TAB_SLUGS.indexOf(params.get('aba') ?? 'resumo'));
  const setTab = (i: number) => {
    const next = new URLSearchParams(params);
    if (i === 0) next.delete('aba');
    else next.set('aba', TAB_SLUGS[i]);
    setParams(next, { replace: true });
  };
  const history = useLiveQuery(() => exerciseHistory(exerciseId), [exerciseId]);
  const ex = map.get(exerciseId);

  const [note, setNote] = useState('');
  const [video, setVideo] = useState('');
  // Menu de vidro aberto na aba Ajustes (tipo de registro ou unidade) e a linha de onde ele nasce.
  const [ajMenu, setAjMenu] = useState<'type' | 'unit' | null>(null);
  const [ajAnchor, setAjAnchor] = useState<HTMLElement | null>(null);
  const openAj = (kind: 'type' | 'unit', el: HTMLElement) => {
    setAjAnchor(el);
    setAjMenu(kind);
  };
  useEffect(() => {
    setNote(ex?.note ?? '');
    setVideo(ex?.custom ? '' : ex?.videoUrl ?? '');
  }, [ex?.id, ex?.note, ex?.videoUrl, ex?.custom]);

  if (!ready) return <LoadingScreen back="/exercicios" />;
  if (!ex) {
    return (
      <main className="screen no-tabs">
        <TopBar left={<BackButton />} />
        <EmptyState title="Exercício não encontrado" action={{ label: 'Ver biblioteca', to: '/exercicios' }} />
      </main>
    );
  }

  const cardio = isCardio(ex.logType);
  const all = history ?? [];

  const saveUnit = async (u: LoadUnit) => {
    await savePref(ex.id, { unit: u });
    toast('Unidade salva');
  };

  return (
    <main className="screen no-tabs tight">
      <TopBar
        left={<BackButton />}
        title="Exercício"
        right={
          ex.custom ? (
            <Link to={`/exercicios/${ex.id}/editar`} className="glass pill">
              Editar
            </Link>
          ) : undefined
        }
      />
      <div className="row" style={{ gap: 12 }}>
        <span className="ex-avatar big">
          <ExerciseThumb exercise={ex} />
        </span>
        <div className="col" style={{ gap: 2, minWidth: 0 }}>
          <h1 className="h1" style={{ fontSize: 20 }}>
            {ex.name}
          </h1>
          <span className="small muted">
            {muscleName(ex.primary)} · {equipmentName(ex.equipment)}
            {cardio ? ` · ${logTypeName(ex.logType)}` : ''}
          </span>
        </div>
      </div>

      <div className="ex-tabs" role="tablist">
        {TABS.map((t, i) => (
          <button key={t} type="button" role="tab" aria-selected={tab === i} className={tab === i ? 'on' : ''} onClick={() => setTab(i)}>
            {t}
          </button>
        ))}
        <span className="ex-tabs-line" style={{ transform: `translateX(${tab * 100}%)` }} aria-hidden="true" />
      </div>

      {tab === 0 && (
        <div className="stack fade-in" key="resumo">
          <ExerciseSummary key={ex.id} ex={ex} history={all} />
        </div>
      )}

      {tab === 1 && (
        <div className="tl fade-in" key="hist">
          <ExerciseTimeline history={all} />
        </div>
      )}

      {tab === 2 && (
        <div className="stack-lg fade-in" key="inst">
          <ExerciseMedia exercise={ex} height={230} />
          {ex.steps.length > 0 && (
            <section className="stack">
              <span className="label">Como fazer</span>
              <ol className="steps">
                {ex.steps.map((s, i) => (
                  <li key={i}>
                    <span className="n">{i + 1}</span>
                    <span>{s}</span>
                  </li>
                ))}
              </ol>
            </section>
          )}
          {ex.tips && (
            <div className="card flat stack" style={{ gap: 4 }}>
              <span className="label">Dicas</span>
              <span style={{ lineHeight: 1.5 }}>{ex.tips}</span>
            </div>
          )}
          <section className="stack">
            <span className="label">Músculos</span>
            <div className="card row" style={{ gap: 14 }}>
              <span className="figure-wrap" style={{ width: 72, height: 72, minWidth: 72 }}>
                {/* Cardio, alongamento e mobilidade não são um músculo: o desenho mostra o primeiro que trabalha. */}
                <MuscleFigure muscle={isGroup(ex.primary) && ex.secondary[0] ? ex.secondary[0] : ex.primary} size={72} />
              </span>
              <span className="col" style={{ gap: 3 }}>
                {isGroup(ex.primary) ? (
                  <>
                    <span style={{ fontWeight: 600 }}>{muscleName(ex.primary)}</span>
                    {ex.secondary.length > 0 && <span className="small muted">Trabalha: {ex.secondary.map(muscleName).join(', ')}</span>}
                  </>
                ) : (
                  <>
                    <span style={{ fontWeight: 600 }}>Principal: {muscleName(ex.primary)}</span>
                    {ex.secondary.length > 0 && <span className="small muted">Também trabalha: {ex.secondary.map(muscleName).join(', ')}</span>}
                  </>
                )}
                <span className="small muted">Equipamento: {equipmentName(ex.equipment)}</span>
              </span>
            </div>
          </section>
          <label className="field">
            <span className="label">Sua anotação</span>
            <textarea
              className="textarea"
              value={note}
              placeholder="Pegada com o dedo mínimo na marca da barra"
              onChange={(e) => setNote(e.target.value)}
              onBlur={() => {
                if (note !== (ex.note ?? '')) void savePref(ex.id, { note: note.trim() });
              }}
            />
          </label>
          {!ex.custom && (
            <label className="field">
              <span className="label">Seu vídeo de referência (opcional)</span>
              <input
                className="input"
                type="url"
                value={video}
                placeholder="Link do YouTube"
                onChange={(e) => setVideo(e.target.value)}
                onBlur={() => {
                  if (video !== (ex.videoUrl ?? '')) void savePref(ex.id, { videoUrl: video.trim() || undefined });
                }}
              />
            </label>
          )}
        </div>
      )}

      {tab === 3 && (
        <div className="stack-lg fade-in" key="ajustes">
          {/* Duas linhas; tocar abre um menu de vidro com as opções. */}
          <div>
            <div className="list-group">
              <button type="button" className="aj-row" aria-expanded={ajMenu === 'type'} onClick={(e) => openAj('type', e.currentTarget)}>
                <span className="gmenu-icon">
                  <Icon name="list" size={17} stroke={1.8} />
                </span>
                <span>Registro</span>
                <span className="aj-value">{logTypeName(ex.logType)}</span>
                <Icon name="next" size={16} stroke={2.2} color="var(--muted)" />
              </button>
              {ex.logType !== 'tempo' && (
                <button type="button" className="aj-row" aria-expanded={ajMenu === 'unit'} onClick={(e) => openAj('unit', e.currentTarget)}>
                  <span className="gmenu-icon">
                    <Icon name={cardio ? 'ruler' : 'weight'} size={17} stroke={1.8} />
                  </span>
                  <span>{cardio ? 'Distância em' : 'Carga em'}</span>
                  <span className="aj-value">{cardio ? (ex.distUnit === 'm' ? 'Metros' : 'Quilômetros') : UNITS.find((u) => u.id === ex.unit)?.name}</span>
                  <Icon name="next" size={16} stroke={2.2} color="var(--muted)" />
                </button>
              )}
            </div>
            <p className="aj-note">Anota {LOG_TYPES.find((t) => t.id === ex.logType)?.desc ?? 'kg e repetições'}.</p>
          </div>
          <GlassMenu
            open={ajMenu === 'type'}
            anchor={ajAnchor}
            onClose={() => setAjMenu(null)}
            width="anchor"
            label="Tipo de registro"
            options={LOG_TYPES.map((t) => ({
              key: t.id,
              label: t.name,
              sub: t.desc,
              icon: LOG_ICONS[t.id],
              checked: ex.logType === t.id,
              onSelect: () => {
                if (t.id !== ex.logType) void savePref(ex.id, { logType: t.id }).then(() => toast('Tipo de registro salvo'));
              },
            }))}
          />
          <GlassMenu
            open={ajMenu === 'unit'}
            anchor={ajAnchor}
            onClose={() => setAjMenu(null)}
            width="anchor"
            label={cardio ? 'Distância em' : 'Carga em'}
            options={
              cardio
                ? (['km', 'm'] as const).map((u) => ({
                    key: u,
                    label: u === 'km' ? 'Quilômetros' : 'Metros',
                    checked: ex.distUnit === u,
                    onSelect: () => void savePref(ex.id, { distUnit: u }),
                  }))
                : UNITS.map((u) => ({ key: u.id, label: u.name, checked: ex.unit === u.id, onSelect: () => saveUnit(u.id) }))
            }
          />
        </div>
      )}
    </main>
  );
}
