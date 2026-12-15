import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { Sheet } from './Sheet';

interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

interface PromptOptions {
  title: string;
  label?: string;
  initial?: string;
  placeholder?: string;
  confirmLabel?: string;
  inputMode?: 'text' | 'numeric' | 'decimal';
}

interface ChooseOptions {
  title: string;
  message?: string;
  /** A primeira fica em destaque (azul). */
  options: { key: string; label: string }[];
  cancelLabel?: string;
}

interface ToastOptions {
  /** Botão no aviso (ex.: "Desfazer"). */
  action?: { label: string; onClick: () => void };
  ms?: number;
}

interface Dialogs {
  confirm: (opts: ConfirmOptions) => Promise<boolean>;
  prompt: (opts: PromptOptions) => Promise<string | null>;
  choose: (opts: ChooseOptions) => Promise<string | null>;
  toast: (message: string, opts?: ToastOptions) => void;
}

const Ctx = createContext<Dialogs | null>(null);

export function useDialogs(): Dialogs {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('DialogProvider ausente');
  return ctx;
}

export function DialogProvider({ children }: { children: ReactNode }) {
  const [confirmState, setConfirmState] = useState<ConfirmOptions | null>(null);
  const [promptState, setPromptState] = useState<PromptOptions | null>(null);
  const [chooseState, setChooseState] = useState<ChooseOptions | null>(null);
  const [promptValue, setPromptValue] = useState('');
  const [toastMsg, setToastMsg] = useState<{ message: string; action?: ToastOptions['action'] } | null>(null);
  const resolver = useRef<((v: unknown) => void) | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const confirm = useCallback((opts: ConfirmOptions) => {
    setConfirmState(opts);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve as (v: unknown) => void;
    });
  }, []);

  const prompt = useCallback((opts: PromptOptions) => {
    setPromptState(opts);
    setPromptValue(opts.initial ?? '');
    return new Promise<string | null>((resolve) => {
      resolver.current = resolve as (v: unknown) => void;
    });
  }, []);

  const choose = useCallback((opts: ChooseOptions) => {
    setChooseState(opts);
    return new Promise<string | null>((resolve) => {
      resolver.current = resolve as (v: unknown) => void;
    });
  }, []);

  const toast = useCallback((message: string, opts?: ToastOptions) => {
    setToastMsg({ message, action: opts?.action });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(null), opts?.ms ?? (opts?.action ? 4000 : 2200));
  }, []);

  const closeConfirm = (value: boolean) => {
    setConfirmState(null);
    resolver.current?.(value);
    resolver.current = null;
  };

  const closeChoose = (value: string | null) => {
    setChooseState(null);
    resolver.current?.(value);
    resolver.current = null;
  };

  const closePrompt = (value: string | null) => {
    setPromptState(null);
    resolver.current?.(value);
    resolver.current = null;
  };

  return (
    <Ctx.Provider value={{ confirm, prompt, choose, toast }}>
      {children}
      <Sheet open={!!confirmState} onClose={() => closeConfirm(false)} title={confirmState?.title} hideClose center>
        {confirmState?.message && <p className="sheet-message">{confirmState.message}</p>}
        <div className="cta-stack">
          <button
            type="button"
            className={`btn cta block ${confirmState?.danger ? 'danger-solid' : 'primary'}`}
            onClick={() => closeConfirm(true)}
          >
            {confirmState?.confirmLabel ?? 'Confirmar'}
          </button>
          <button type="button" className="btn cta block soft" onClick={() => closeConfirm(false)}>
            {confirmState?.cancelLabel ?? 'Cancelar'}
          </button>
        </div>
      </Sheet>
      <Sheet open={!!chooseState} onClose={() => closeChoose(null)} title={chooseState?.title} hideClose center>
        {chooseState?.message && <p className="sheet-message">{chooseState.message}</p>}
        <div className="cta-stack">
          {chooseState?.options.map((o, i) => (
            <button key={o.key} type="button" className={`btn cta block ${i === 0 ? 'primary' : 'soft'}`} onClick={() => closeChoose(o.key)}>
              {o.label}
            </button>
          ))}
          <button type="button" className="btn cta block soft" onClick={() => closeChoose(null)}>
            {chooseState?.cancelLabel ?? 'Cancelar'}
          </button>
        </div>
      </Sheet>
      <Sheet open={!!promptState} onClose={() => closePrompt(null)} title={promptState?.title} center>
        <form
          className="sheet-form"
          onSubmit={(e) => {
            e.preventDefault();
            closePrompt(promptValue);
          }}
        >
          <label className="field">
            {/* O nome do campo vai dentro dele, junto do exemplo. */}
            <input
              className="input sheet-input"
              autoFocus
              value={promptValue}
              aria-label={promptState?.label ?? promptState?.title}
              placeholder={
                promptState?.label && promptState.placeholder
                  ? `${promptState.label}, ex.: ${promptState.placeholder}`
                  : (promptState?.placeholder ?? promptState?.label)
              }
              inputMode={promptState?.inputMode}
              autoComplete="off"
              autoCapitalize="sentences"
              enterKeyHint="done"
              onChange={(e) => setPromptValue(e.target.value)}
            />
          </label>
          <button type="submit" className="btn cta block primary">
            {promptState?.confirmLabel ?? 'Salvar'}
          </button>
        </form>
      </Sheet>
      {toastMsg && (
        <div className={`toast ${toastMsg.action ? 'with-action' : ''}`} role="status">
          <span>{toastMsg.message}</span>
          {toastMsg.action && (
            <button
              type="button"
              className="toast-action"
              onClick={() => {
                const act = toastMsg.action;
                setToastMsg(null);
                if (toastTimer.current) clearTimeout(toastTimer.current);
                act?.onClick();
              }}
            >
              {toastMsg.action.label}
            </button>
          )}
        </div>
      )}
    </Ctx.Provider>
  );
}
