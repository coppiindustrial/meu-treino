import { useState } from 'react';
import { GlassMenu } from './Glass';
import { Icon, type IconName } from './Icon';
import { isCardio, LOG_TYPES, logTypeName } from '../lib/cardio';
import { UNITS } from '../lib/equipment';
import type { DistUnit, LoadUnit, LogType } from '../lib/types';

const LOG_ICONS: Record<LogType, IconName> = { carga: 'dumbbell', tempo: 'timer', tempo_km: 'flag', tiros: 'flame' };

/**
 * Duas pílulas de vidro no alto da janela de um exercício: "Registro" e "Carga em" (ou "Distância em").
 * Cada uma abre um menu de vidro saindo dela. Sem onUnit, a carga não aparece (só o registro).
 */
export function LogPills({
  logType,
  distUnit,
  unit,
  onType,
  onDistUnit,
  onUnit,
}: {
  logType: LogType;
  distUnit: DistUnit;
  unit?: LoadUnit;
  onType: (t: LogType) => void;
  onDistUnit: (u: DistUnit) => void;
  onUnit?: (u: LoadUnit) => void;
}) {
  // O menu nasce da fileira das pílulas (largura das duas juntas), não só da pílula tocada.
  const [menu, setMenu] = useState<{ kind: 'type' | 'unit'; el: HTMLElement } | null>(null);
  const open = (kind: 'type' | 'unit', pill: HTMLElement) => setMenu({ kind, el: pill.parentElement ?? pill });
  const cardio = isCardio(logType);
  const showUnit = logType !== 'tempo' && (cardio || !!onUnit);
  return (
    <>
      <div className={`ex-pills ${showUnit ? '' : 'one'}`}>
        <button type="button" className="ex-pill" aria-expanded={menu?.kind === 'type'} onClick={(e) => open('type', e.currentTarget)}>
          <span className="grow">
            <small>Registro</small>
            <b>{logTypeName(logType)}</b>
          </span>
          <Icon name="updown" size={16} stroke={2.2} color="var(--muted)" />
        </button>
        {showUnit && (
          <button type="button" className="ex-pill" aria-expanded={menu?.kind === 'unit'} onClick={(e) => open('unit', e.currentTarget)}>
            <span className="grow">
              <small>{cardio ? 'Distância em' : 'Carga em'}</small>
              <b>{cardio ? (distUnit === 'm' ? 'Metros' : 'Quilômetros') : UNITS.find((u) => u.id === unit)?.name}</b>
            </span>
            <Icon name="updown" size={16} stroke={2.2} color="var(--muted)" />
          </button>
        )}
      </div>
      <GlassMenu
        open={menu?.kind === 'type'}
        anchor={menu?.el ?? null}
        onClose={() => setMenu(null)}
        width="anchor"
        label="Tipo de registro"
        options={LOG_TYPES.map((t) => ({
          key: t.id,
          label: t.name,
          sub: t.desc,
          icon: LOG_ICONS[t.id],
          checked: logType === t.id,
          onSelect: () => {
            if (t.id !== logType) onType(t.id);
          },
        }))}
      />
      <GlassMenu
        open={menu?.kind === 'unit'}
        anchor={menu?.el ?? null}
        onClose={() => setMenu(null)}
        width="anchor"
        label={cardio ? 'Distância em' : 'Carga em'}
        options={
          cardio
            ? (['km', 'm'] as const).map((u) => ({ key: u, label: u === 'km' ? 'Quilômetros' : 'Metros', checked: distUnit === u, onSelect: () => onDistUnit(u) }))
            : UNITS.map((u) => ({ key: u.id, label: u.name, checked: unit === u.id, onSelect: () => onUnit?.(u.id) }))
        }
      />
    </>
  );
}
