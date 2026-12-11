import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { historyDepth, markAdded, useSlideNavigate } from '../lib/nav';
import { useDialogs } from '../components/Dialogs';
import { PhotoMenu } from '../components/Glass';
import { Icon } from '../components/Icon';
import { TopBar } from '../components/Layout';
import { EquipmentPicker, MuscleMultiPicker, MusclePicker } from '../components/Pickers';
import { Sheet } from '../components/Sheet';
import { db } from '../lib/db';
import { equipmentName, UNITS } from '../lib/equipment';
import { compressImage } from '../lib/images';
import { muscleName } from '../lib/muscles';
import {
  addExercisesToSession,
  addExercisesToWorkout,
  deleteCustomExercise,
  getActiveSession,
  saveCustomExercise,
} from '../lib/repo';
import type { EquipmentId, LoadUnit, MuscleId } from '../lib/types';

export function NewExercise() {
  const { exerciseId } = useParams();
  const [params] = useSearchParams();
  const addToWorkout = params.get('treino');
  const addToSession = params.get('sessao') === '1';
  const go = useSlideNavigate();
  const { toast, confirm } = useDialogs();

  const existing = useLiveQuery(() => (exerciseId ? db.customExercises.get(exerciseId) : undefined), [exerciseId]);
  const workout = useLiveQuery(() => (addToWorkout ? db.workouts.get(addToWorkout) : undefined), [addToWorkout]);

  const [name, setName] = useState('');
  const [primary, setPrimary] = useState<MuscleId | null>(null);
  const [secondary, setSecondary] = useState<MuscleId[]>([]);
  const [equipment, setEquipment] = useState<EquipmentId>('maquina');
  const [unit, setUnit] = useState<LoadUnit>('kg');
  const [videoUrl, setVideoUrl] = useState('');
  const [tips, setTips] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [addNow, setAddNow] = useState(true);
  const [primaryOpen, setPrimaryOpen] = useState(false);
  const [secondaryOpen, setSecondaryOpen] = useState(false);
  const [equipOpen, setEquipOpen] = useState(false);
  const [unitOpen, setUnitOpen] = useState(false);
  const tipsRef = useRef<HTMLTextAreaElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Menu de vidro da foto: qual das duas fotos e o quadro de onde ele nasce.
  const [photoMenu, setPhotoMenu] = useState<{ slot: number; el: HTMLElement } | null>(null);
  // A foto escolhida chega depois de o menu fechar: guarda aqui para qual quadro ela vai.
  const photoSlot = useRef(0);

  useEffect(() => {
    if (!existing) return;
    setName(existing.name);
    setPrimary(existing.primary);
    setSecondary(existing.secondary);
    setEquipment(existing.equipment);
    setUnit(existing.unit);
    setVideoUrl(existing.videoUrl ?? '');
    setTips(existing.tips ?? '');
    setPhotos(existing.photos ?? []);
  }, [existing]);

  // As dicas crescem conforme o texto (sem caixa nem barra de rolagem).
  useLayoutEffect(() => {
    const t = tipsRef.current;
    if (!t) return;
    t.style.height = 'auto';
    t.style.height = `${t.scrollHeight}px`;
  }, [tips]);

  const pickPhoto = async (slot: number, file: File | undefined) => {
    if (!file) return;
    try {
      const data = await compressImage(file);
      setPhotos((prev) => {
        const next = [...prev];
        next[slot] = data;
        return next.filter(Boolean);
      });
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Não foi possível usar essa foto');
    }
  };

  const save = async () => {
    if (!name.trim()) {
      setError('Dê um nome ao exercício.');
      return;
    }
    if (!primary) {
      setError('Escolha o músculo principal.');
      return;
    }
    setBusy(true);
    const id = await saveCustomExercise({
      id: existing?.id,
      name: name.trim(),
      primary,
      secondary: secondary.filter((m) => m !== primary),
      equipment,
      unit,
      photos,
      videoUrl: videoUrl.trim() || undefined,
      tips: tips.trim() || undefined,
    });
    if (!existing && addNow && addToWorkout) {
      await addExercisesToWorkout(addToWorkout, [id]);
      toast('Exercício criado e adicionado');
      // Veio pelo seletor: volta duas telas (sem deixar o seletor nem uma cópia do treino no histórico).
      markAdded(addToWorkout);
      if (historyDepth() >= 2) go(-2);
      else go(`/treino/${addToWorkout}?editar=1&novo=1`, { dir: 'back', replace: true });
      return;
    }
    if (!existing && addNow && addToSession) {
      const s = await getActiveSession();
      if (s) await addExercisesToSession(s.id, [id]);
      if (historyDepth() >= 2) go(-2);
      else go('/sessao', { dir: 'back', replace: true });
      return;
    }
    toast(existing ? 'Exercício salvo' : 'Exercício criado');
    go(`/exercicio/${id}`, { dir: existing ? 'back' : 'forward', replace: true });
  };

  const remove = async () => {
    if (!existing) return;
    const ok = await confirm({
      title: 'Excluir este exercício?',
      message: 'Ele sai da biblioteca. Os treinos já feitos com ele continuam no histórico.',
      confirmLabel: 'Excluir exercício',
      danger: true,
    });
    if (!ok) return;
    await deleteCustomExercise(existing.id);
    go('/exercicios', { dir: 'back', replace: true });
  };

  const canAdd = !existing && (addToWorkout || addToSession);

  const unitName = UNITS.find((u) => u.id === unit)?.name ?? 'kg';

  // Linha no estilo dos Ajustes do iPhone: nome à esquerda, valor em cinza e a seta.
  const setRow = (label: string, value: string, onClick: () => void, empty = false) => (
    <button type="button" className="list-item pref-row" onClick={onClick}>
      <span className="grow">{label}</span>
      <span className={`pref-value ellipsis ${empty ? 'todo' : ''}`}>{value}</span>
      <Icon name="next" size={16} stroke={2.4} color="var(--border-3)" />
    </button>
  );

  return (
    <main className="screen no-tabs ex-form">
      <TopBar
        left={
          <button type="button" className="glass pill accent-text" onClick={() => go(-1)}>
            Cancelar
          </button>
        }
        title={existing ? 'Editar exercício' : 'Novo exercício'}
        right={
          <button type="button" className="pill-primary" onClick={save} disabled={busy}>
            Salvar
          </button>
        }
      />

      <label className="name-field">
        <input
          className="name-input"
          value={name}
          placeholder="Nome do exercício"
          aria-label="Nome do exercício"
          enterKeyHint="done"
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
        />
        <span className="tiny muted">Ex.: Supino na máquina articulada</span>
      </label>

      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}

      <div className="grid-2">
        {['Início do movimento', 'Fim do movimento'].map((label, slot) => (
          <div key={label} style={{ position: 'relative' }}>
            <button
              type="button"
              className="photo-cell photo-add"
              style={{ aspectRatio: 'auto', height: 96, width: '100%' }}
              onClick={(e) => {
                photoSlot.current = slot;
                setPhotoMenu({ slot, el: e.currentTarget });
              }}
            >
              {photos[slot] ? (
                <img src={photos[slot]} alt={label} style={{ position: 'absolute', inset: 0 }} />
              ) : (
                <>
                  <Icon name="photoAdd" size={24} stroke={1.6} />
                  {label}
                </>
              )}
            </button>
            {photos[slot] && (
              <button
                type="button"
                className="icon-btn round"
                style={{ position: 'absolute', top: 6, right: 6, width: 32, height: 32, minWidth: 32 }}
                aria-label={`Remover foto: ${label}`}
                onClick={() => setPhotos((prev) => prev.filter((_, i) => i !== slot))}
              >
                <Icon name="x" size={16} />
              </button>
            )}
          </div>
        ))}
      </div>
      <PhotoMenu
        open={!!photoMenu}
        anchor={photoMenu?.el ?? null}
        onClose={() => setPhotoMenu(null)}
        onFile={(f) => void pickPhoto(photoSlot.current, f)}
      />

      <div className="list-group">
        {setRow('Músculo principal', primary ? muscleName(primary) : 'Escolher', () => setPrimaryOpen(true), !primary)}
        {setRow(
          'Outros músculos',
          secondary.length ? secondary.map((m) => muscleName(m).toLowerCase()).join(', ') : 'Opcional',
          () => setSecondaryOpen(true),
        )}
        {setRow('Equipamento', equipmentName(equipment), () => setEquipOpen(true))}
        {setRow('Anotar carga em', unitName, () => setUnitOpen(true))}
      </div>

      <div className="list-group">
        <label className="list-item pref-row">
          <span className="pref-label">Vídeo do YouTube</span>
          <input
            className="pref-input"
            type="url"
            inputMode="url"
            value={videoUrl}
            placeholder="Colar link"
            aria-label="Link do vídeo do YouTube"
            onChange={(e) => setVideoUrl(e.target.value)}
          />
        </label>
        <label className="list-item pref-row tall">
          <span>Dicas de execução</span>
          <textarea
            ref={tipsRef}
            className="pref-textarea"
            rows={1}
            value={tips}
            placeholder="Ex.: banco na posição 4, cotovelos levemente dobrados"
            aria-label="Dicas de execução"
            onChange={(e) => setTips(e.target.value)}
          />
        </label>
      </div>

      {canAdd && (
        <div className="list-group">
          <div className="list-item pref-row">
            <div className="col grow" style={{ gap: 2 }}>
              <span>{addToWorkout ? `Adicionar ao treino ${workout?.letter ?? ''} agora` : 'Adicionar ao treino de agora'}</span>
              <span className="tiny muted">Também fica na sua biblioteca</span>
            </div>
            <button type="button" role="switch" aria-checked={addNow} aria-label="Adicionar ao treino agora" className="switch" onClick={() => setAddNow((v) => !v)}>
              <span />
            </button>
          </div>
        </div>
      )}

      {existing && (
        <button type="button" className="btn block danger" onClick={remove}>
          <Icon name="trash" size={18} /> Excluir exercício
        </button>
      )}

      <Sheet open={unitOpen} onClose={() => setUnitOpen(false)} title="Anotar carga em">
        <div className="list-group">
          {UNITS.map((u) => (
            <button
              type="button"
              key={u.id}
              className="list-item pref-row"
              aria-pressed={unit === u.id}
              onClick={() => {
                setUnit(u.id);
                setUnitOpen(false);
              }}
            >
              <span className="grow">{u.name}</span>
              {unit === u.id && <Icon name="check" size={20} stroke={2.6} color="var(--accent)" />}
            </button>
          ))}
        </div>
        <p className="tiny muted" style={{ margin: '10px 4px 0' }}>
          Use “Nº da placa” para polias e máquinas que só mostram o número.
        </p>
      </Sheet>
      <EquipmentPicker open={equipOpen} onClose={() => setEquipOpen(false)} value={equipment} onSelect={(id) => {
          if (id) setEquipment(id);
        }} />
      <MusclePicker open={primaryOpen} onClose={() => setPrimaryOpen(false)} value={primary} onSelect={(m) => setPrimary(m)} title="Músculo principal" />
      <MuscleMultiPicker open={secondaryOpen} onClose={() => setSecondaryOpen(false)} values={secondary} onChange={setSecondary} exclude={primary} />
    </main>
  );
}
