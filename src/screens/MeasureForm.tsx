import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useSlideNavigate } from '../lib/nav';
import { useDialogs } from '../components/Dialogs';
import { DatePopover, PhotoMenu } from '../components/Glass';
import { Icon } from '../components/Icon';
import { LoadingScreen, TopBar } from '../components/Layout';
import { MEASURE_HOWTO, MeasureBody, MeasureGuideSheet, type MeasureTag } from '../components/MeasureGuide';
import { db } from '../lib/db';
import { fromISODate, monthName, num, parseNum, todayISO } from '../lib/format';
import { compressImage } from '../lib/images';
import { MEASURES } from '../lib/measures';
import { deleteBodyEntry, saveBodyEntry } from '../lib/repo';

/** "10 de dez. de 2026" */
function dateText(iso: string): string {
  const d = fromISODate(iso);
  return `${d.getDate()} de ${monthName(d.getMonth()).slice(0, 3)}. de ${d.getFullYear()}`;
}

export function MeasureForm() {
  const { entryId } = useParams();
  const go = useSlideNavigate();
  const { confirm, toast } = useDialogs();

  const data = useLiveQuery(async () => {
    const all = (await db.bodyEntries.filter((b) => !b.deleted).toArray()).sort((a, b) => (a.date < b.date ? 1 : -1));
    const entry = entryId ? all.find((e) => e.id === entryId) : undefined;
    return { all, entry };
  }, [entryId]);

  const [date, setDate] = useState(todayISO());
  const [weight, setWeight] = useState('');
  const [fat, setFat] = useState('');
  const [values, setValues] = useState<Record<string, string>>({});
  const [photo, setPhoto] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  // Medida escolhida no corpo (a do campo grande).
  const [sel, setSel] = useState(MEASURES[0].key);
  const [guideOpen, setGuideOpen] = useState(false);
  // Calendário e menu da foto de vidro: qual está aberto e de onde ele nasce.
  const [pop, setPop] = useState<{ kind: 'date' | 'photo'; el: HTMLElement } | null>(null);

  useEffect(() => {
    if (!data || loaded) return;
    const e = data.entry;
    if (e) {
      setDate(e.date);
      setWeight(e.weight !== null ? num(e.weight, 2) : '');
      setFat(e.bodyFat !== null ? num(e.bodyFat, 2) : '');
      setValues(Object.fromEntries(Object.entries(e.measures ?? {}).map(([k, v]) => [k, num(v, 2)])));
      setPhoto(e.photo ?? null);
    }
    setLoaded(true);
  }, [data, loaded]);

  if (!data) return <LoadingScreen back="/progresso?aba=corpo" />;
  const all = data.all;

  // Valor anterior de cada campo (do registro mais recente antes desta data).
  const previous = (pick: (e: (typeof all)[number]) => number | null | undefined) => {
    const e = all.find((x) => x.id !== entryId && x.date <= date && pick(x) !== null && pick(x) !== undefined);
    return e ? pick(e) : null;
  };

  const save = async () => {
    const measures: Record<string, number> = {};
    for (const [k, v] of Object.entries(values)) {
      const n = parseNum(v);
      if (n !== null) measures[k] = n;
    }
    await saveBodyEntry({
      id: data.entry?.id,
      date,
      weight: parseNum(weight),
      bodyFat: parseNum(fat),
      measures,
      photo,
    });
    toast('Medidas salvas');
    go('/progresso?aba=corpo', { dir: 'back', replace: true });
  };

  const remove = async () => {
    if (!data.entry) return;
    const ok = await confirm({ title: 'Apagar este registro?', confirmLabel: 'Apagar', danger: true });
    if (!ok) return;
    await deleteBodyEntry(data.entry.id);
    go('/progresso?aba=corpo', { dir: 'back', replace: true });
  };

  // Última medida em cinza dentro do campo; ao digitar, aparece a diferença para ela.
  const one = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const diffOf = (value: string, prev: number | null | undefined, unit: string) => {
    const typed = parseNum(value);
    const diff = typed !== null && prev !== null && prev !== undefined ? Math.round((typed - prev) * 10) / 10 : 0;
    if (diff === 0) return null;
    return (
      <span className="m-diff" aria-label={`${diff > 0 ? 'Mais' : 'Menos'} ${one(Math.abs(diff))} ${unit} que a última`}>
        {diff > 0 ? '+' : '−'}
        {one(Math.abs(diff))}
      </span>
    );
  };

  const bodyRow = (label: string, id: string, value: string, onChange: (v: string) => void, prev: number | null | undefined, unit: string) => {
    const hasPrev = prev !== null && prev !== undefined;
    return (
      <div key={id} className="list-item m-row">
        <label htmlFor={id} className="grow">
          {label}
        </label>
        <span className="m-value">
          {diffOf(value, prev, unit)}
          <input
            id={id}
            className="m-input"
            inputMode="decimal"
            value={value}
            placeholder={hasPrev ? one(prev) : '—'}
            aria-label={hasPrev ? `${label}, última: ${one(prev)} ${unit}` : label}
            onChange={(e) => onChange(e.target.value)}
          />
          <span className="m-unit">{unit}</span>
        </span>
      </div>
    );
  };

  // Etiquetas em volta do corpo: o número digitado agora ou, em cinza, a última medida.
  const prevOf = (key: string) => previous((e) => e.measures?.[key]);
  const tags: MeasureTag[] = MEASURES.map((m) => {
    const typed = parseNum(values[m.key] ?? '');
    const prev = prevOf(m.key);
    return {
      key: m.key,
      short: m.name.replace(/ (direit|esquerd)[oa]$/, (_, side: string) => (side === 'direit' ? ' D' : ' E')),
      value: typed !== null ? one(typed) : prev !== null && prev !== undefined ? one(prev) : '',
      typed: typed !== null,
    };
  });
  const selIdx = Math.max(0, MEASURES.findIndex((m) => m.key === sel));
  const selM = MEASURES[selIdx];
  const selPrev = prevOf(selM.key);
  const hasSelPrev = selPrev !== null && selPrev !== undefined;
  const selValue = values[selM.key] ?? '';
  // "Próxima" não tira o teclado: o campo é o mesmo, só troca a medida.
  const next = () => setSel(MEASURES[(selIdx + 1) % MEASURES.length].key);

  return (
    <main className="screen no-tabs">
      <TopBar
        left={
          <button type="button" className="glass circle" aria-label="Cancelar" onClick={() => go(-1)}>
            <Icon name="x" size={20} />
          </button>
        }
        title={data.entry ? 'Editar medidas' : 'Registrar medidas'}
        right={
          <button type="button" className="pill-primary" onClick={save}>
            Salvar
          </button>
        }
      />

      <div className="list-group">
        <button type="button" className="list-item m-row" aria-expanded={pop?.kind === 'date'} onClick={(e) => setPop({ kind: 'date', el: e.currentTarget })}>
          <span className="grow">Data</span>
          <span className="date-btn" aria-expanded={pop?.kind === 'date'}>
            {dateText(date)}
          </span>
        </button>
      </div>

      <MeasureBody tags={tags} selected={selM.key} onPick={setSel} />

      {/* A medida escolhida: o número grande, a última em cinza e o "Como medir" logo abaixo. */}
      <section className="mb-panel" aria-live="polite">
        <div className="mb-panel-head">
          <label htmlFor="m-sel" className="mb-panel-name">
            {selM.name}
          </label>
          <span className="mb-last">{hasSelPrev ? `Última: ${one(selPrev)} cm` : 'Primeira medida'}</span>
        </div>
        <div className="mb-field">
          <input
            id="m-sel"
            className="mb-input"
            inputMode="decimal"
            value={selValue}
            placeholder={hasSelPrev ? one(selPrev) : '0,0'}
            onChange={(e) => setValues((cur) => ({ ...cur, [selM.key]: e.target.value }))}
          />
          {diffOf(selValue, selPrev, 'cm')}
          <span className="mb-unit">cm</span>
        </div>
        <div className="mb-howto-head">
          <button type="button" className="mb-howto" onClick={() => setGuideOpen(true)}>
            <Icon name="tape" size={15} stroke={1.8} />
            Como medir
            <Icon name="next" size={13} stroke={2.4} />
          </button>
          <button type="button" className="mb-next" onPointerDown={(e) => e.preventDefault()} onClick={next}>
            Próxima
            <Icon name="next" size={14} stroke={2.4} />
          </button>
        </div>
        <p className="mb-howto-text">{MEASURE_HOWTO[selM.key]}</p>
      </section>

      <div className="list-group">
        {bodyRow('Peso', 'm-peso', weight, setWeight, previous((e) => e.weight), 'kg')}
        {bodyRow('Gordura corporal', 'm-gordura', fat, setFat, previous((e) => e.bodyFat), '%')}
      </div>

      <div className="field">
        <span className="label">Foto de progresso</span>
        {photo ? (
          <div style={{ position: 'relative' }}>
            <img src={photo} alt="Foto de progresso" style={{ width: '100%', borderRadius: 12 }} />
            <button type="button" className="btn small soft" style={{ position: 'absolute', top: 8, right: 8 }} onClick={() => setPhoto(null)}>
              Remover
            </button>
          </div>
        ) : (
          <button type="button" className="btn big line block" onClick={(e) => setPop({ kind: 'photo', el: e.currentTarget })}>
            <Icon name="photoAdd" size={20} stroke={1.6} /> Adicionar foto
          </button>
        )}
      </div>

      <DatePopover
        open={pop?.kind === 'date'}
        anchor={pop?.el ?? null}
        onClose={() => setPop(null)}
        value={date}
        onChange={setDate}
        max={todayISO()}
        marked={new Set(all.filter((e) => e.id !== entryId).map((e) => e.date))}
      />
      <PhotoMenu
        open={pop?.kind === 'photo'}
        anchor={pop?.el ?? null}
        onClose={() => setPop(null)}
        onFile={async (f) => {
          try {
            setPhoto(await compressImage(f, 1100, 0.75));
          } catch (err) {
            toast(err instanceof Error ? err.message : 'Não foi possível usar essa foto');
          }
        }}
      />

      <p className="small muted" style={{ textAlign: 'center' }}>
        Preencha só o que quiser medir.
      </p>

      {data.entry && (
        <button type="button" className="btn block danger" onClick={remove}>
          <Icon name="trash" size={18} /> Apagar registro
        </button>
      )}
      <MeasureGuideSheet measure={guideOpen ? selM.key : null} name={selM.name} onClose={() => setGuideOpen(false)} />
    </main>
  );
}
