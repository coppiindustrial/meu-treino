import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { mmss } from '../lib/format';
import { cancelRestPush, moveRestPush, scheduleRestPush } from '../lib/push';
import { beep, unlockAudio } from '../lib/sound';
import { Icon } from './Icon';

interface RestState {
  endsAt: number | null;
  total: number;
  /** A próxima série, para o aviso no app (ex.: "Supino reto · série 3 · 75 kg"). */
  line?: string | null;
}

/** Aviso de "descanso acabou" à vista (some sozinho depois de alguns segundos). */
export interface RestDone {
  at: number;
  line: string | null;
}

interface RestApi extends RestState {
  /** `next` é o texto do aviso no iPhone (ex.: "Próxima série: Supino reto"); `line`, o do aviso no app. */
  start: (seconds: number, next?: string, line?: string | null) => void;
  add: (seconds: number) => void;
  stop: () => void;
  done: RestDone | null;
  dismiss: () => void;
}

const Ctx = createContext<RestApi | null>(null);
const LS_KEY = 'mt.rest';

export function useRest(): RestApi {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('RestTimerProvider ausente');
  return ctx;
}

function readState(): RestState {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) {
      const s = JSON.parse(raw) as RestState;
      if (s.endsAt && s.endsAt > Date.now()) return s;
    }
  } catch {
    // sem armazenamento
  }
  return { endsAt: null, total: 0 };
}

export function RestTimerProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<RestState>(readState);
  const stateRef = useRef(state);
  stateRef.current = state;
  const [done, setDone] = useState<RestDone | null>(null);

  const persist = (s: RestState) => {
    setState(s);
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(s));
    } catch {
      // sem armazenamento
    }
  };

  const start = useCallback((seconds: number, next?: string, line?: string | null) => {
    unlockAudio();
    const endsAt = Date.now() + seconds * 1000;
    setDone(null);
    persist({ endsAt, total: seconds, line: line ?? null });
    scheduleRestPush(endsAt, next ?? 'Hora da próxima série.');
  }, []);

  const add = useCallback((seconds: number) => {
    const s = stateRef.current;
    if (!s.endsAt) return;
    const next = { endsAt: s.endsAt + seconds * 1000, total: Math.max(1, s.total + seconds) };
    persist(next);
    moveRestPush(next.endsAt);
  }, []);

  const stop = useCallback(() => {
    persist({ endsAt: null, total: 0 });
    cancelRestPush();
  }, []);

  /** O tempo acabou com o app aberto: troca o cronômetro pelo aviso. */
  const finish = useCallback(() => {
    setDone({ at: Date.now(), line: stateRef.current.line ?? null });
    persist({ endsAt: null, total: 0 });
    cancelRestPush();
  }, []);

  const dismiss = useCallback(() => setDone(null), []);

  useEffect(() => {
    if (!done) return;
    const id = setTimeout(() => setDone(null), 5000);
    return () => clearTimeout(id);
  }, [done]);

  return (
    <Ctx.Provider value={{ ...state, start, add, stop, done, dismiss }}>
      {children}
      <RestBar finish={finish} />
    </Ctx.Provider>
  );
}

/**
 * Barra do descanso embaixo. Nas abas, com a faixa do treino no menu, ela fica escondida (o descanso
 * aparece na própria faixa), mas continua montada: é ela que vê o tempo acabar e apita.
 */
function RestBar({ finish }: { finish: () => void }) {
  const rest = useRest();
  const [now, setNow] = useState(Date.now());
  const alerted = useRef<number | null>(null);

  useEffect(() => {
    if (!rest.endsAt) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [rest.endsAt]);

  useEffect(() => {
    if (rest.endsAt && now >= rest.endsAt && alerted.current !== rest.endsAt) {
      alerted.current = rest.endsAt;
      // Só apita na hora certa. Se o descanso acabou com o app fechado, quem avisou foi a notificação.
      if (now - rest.endsAt < 2000) beep();
      finish();
    }
  }, [now, rest.endsAt, finish]);

  if (rest.endsAt) {
    const left = (rest.endsAt - now) / 1000;
    const frac = rest.total > 0 ? Math.min(1, Math.max(0, left / rest.total)) : 0;
    return (
      <div className="rest-bar" role="timer" aria-live="off">
        <span className="rest-progress" aria-hidden="true" style={{ transform: `scaleX(${frac})` }} />
        <Icon name="timer" size={22} />
        <div className="col grow">
          <span className="tiny muted">Descanso</span>
          <span className="rest-time">{mmss(left)}</span>
        </div>
        <button type="button" className="btn small soft" onClick={() => rest.add(-15)} aria-label="Menos 15 segundos">
          −15
        </button>
        <button type="button" className="btn small soft" onClick={() => rest.add(15)} aria-label="Mais 15 segundos">
          +15
        </button>
        <button type="button" className="btn small primary" onClick={rest.stop}>
          Pular
        </button>
      </div>
    );
  }
  if (rest.done) {
    // Vidro escuro no mesmo lugar do cronômetro, com o ✓ azul e a próxima série.
    return (
      <div className="rest-bar done" role="status">
        <span className="rest-done-ic" aria-hidden="true">
          <Icon name="check" size={19} stroke={3.2} />
        </span>
        <span className="col grow" style={{ minWidth: 0 }}>
          <span className="rest-done-title">Descanso acabou</span>
          <span className="rest-done-next ellipsis">{rest.done.line ?? 'Hora da próxima série'}</span>
        </span>
        <button type="button" className="pill-primary rest-ok" onClick={rest.dismiss}>
          Ok
        </button>
      </div>
    );
  }
  return null;
}
