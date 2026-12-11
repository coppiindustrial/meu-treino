import { useEffect, useState } from 'react';
import { disableRestPush, enableRestPush, pushStatus, testRestPush, type PushStatus } from '../lib/push';
import { useDialogs } from './Dialogs';
import { Icon } from './Icon';

const HINT: Partial<Record<PushStatus, string>> = {
  install: 'Abra o app pelo ícone da tela de início para ativar.',
  unsupported: 'Este aparelho não recebe avisos do app.',
  cloud: 'Conecte o Backup na nuvem (em Dados, abaixo) para ativar.',
  denied: 'Bloqueado. Libere em Ajustes › Notificações › Meu Treino.',
};

// Último estado conhecido: o botão já abre ligado ou desligado, em vez de nascer desligado e trocar.
const STATUS_KEY = 'restPushStatus';
const savedStatus = (): PushStatus | null => {
  try {
    return localStorage.getItem(STATUS_KEY) as PushStatus | null;
  } catch {
    return null;
  }
};

/** Linha das Configurações: ligar os avisos de fim do descanso e mandar um aviso de teste; "tile" é a cor do quadradinho do ícone. */
export function RestPushSetting({ tile }: { tile?: string } = {}) {
  const { toast } = useDialogs();
  const [status, setStatusState] = useState<PushStatus | null>(savedStatus);
  const [busy, setBusy] = useState(false);
  // Até confirmar o estado no aparelho o botão não anima (se mudar, muda parado).
  const [settled, setSettled] = useState(false);
  const setStatus = (next: PushStatus) => {
    try {
      localStorage.setItem(STATUS_KEY, next);
    } catch {
      /* sem espaço: só não guarda */
    }
    setStatusState(next);
  };

  useEffect(() => {
    void pushStatus().then((next) => {
      setStatus(next);
      requestAnimationFrame(() => requestAnimationFrame(() => setSettled(true)));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const on = status === 'on';
  const hint = status ? HINT[status] : undefined;

  const toggle = async () => {
    if (!status || !settled || busy) return;
    if (hint) {
      toast(hint);
      return;
    }
    setBusy(true);
    try {
      if (on) {
        await disableRestPush();
        setStatus('off');
        toast('Avisos desligados');
      } else {
        const next = await enableRestPush();
        setStatus(next);
        if (next === 'on') toast('Avisos ligados');
        else if (HINT[next]) toast(HINT[next]!);
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Não foi possível ligar os avisos');
    } finally {
      setBusy(false);
    }
  };

  const test = async () => {
    const ok = await testRestPush();
    toast(ok ? 'Bloqueie a tela: o aviso chega em alguns segundos' : 'Não foi possível mandar o teste');
  };

  return (
    <>
      <button type="button" className="list-item" role="switch" aria-checked={on} aria-busy={busy} onClick={toggle}>
        {tile ? (
          <span className={`ico-tile ${tile}`}>
            <Icon name="bell" size={17} stroke={1.9} />
          </span>
        ) : (
          <Icon name="bell" color="var(--text-2)" />
        )}
        <span className="grow col" style={{ gap: 2 }}>
          <span>{tile ? 'Avisar no fim do descanso' : 'Avisar quando o descanso acabar'}</span>
          {hint && <span className="tiny muted">{hint}</span>}
        </span>
        <span className={`switch${settled ? '' : ' still'}`} aria-hidden="true" aria-checked={on}>
          <span />
        </span>
      </button>
      {on && (
        <button type="button" className="list-item" onClick={test}>
          {tile ? (
            <span className={`ico-tile ${tile}`}>
              <Icon name="bell" size={17} stroke={1.9} />
            </span>
          ) : (
            <Icon name="bell" color="var(--text-2)" />
          )}
          <span className="grow">Mandar um aviso de teste</span>
        </button>
      )}
    </>
  );
}
