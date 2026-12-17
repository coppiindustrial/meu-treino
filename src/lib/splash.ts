type SplashWindow = Window & {
  /** Avisa a abertura (index.html) que o código do app carregou: a animação pode começar. */
  __splashGo?: () => void;
  /** Termina quando a animação de entrada acabou. */
  __splashIntro?: Promise<void>;
};

/** Depois que a animação termina, o nome fica pelo menos este tempo na tela antes de a abertura sair. */
const HOLD_MS = 200;

/**
 * Chama `fn` (montar o app) depois da animação de entrada. A abertura só anima quando o código do app
 * já carregou (este aviso) e o app só monta quando ela termina: durante a subida do ícone o aparelho fica
 * livre. Sem abertura, chama na hora.
 */
export function afterSplashIntro(fn: () => void): void {
  const w = window as SplashWindow;
  const intro = w.__splashIntro;
  if (!document.getElementById('splash') || !intro) return fn();
  w.__splashGo?.();
  // Um respiro depois do fim, para o último quadro da animação sair antes do trabalho de montar.
  void intro.then(() => setTimeout(fn, 32));
}

/**
 * Tira a abertura (o logo e o nome no index.html) quando a primeira tela já tem conteúdo e a animação
 * terminou há pelo menos HOLD_MS; no máximo 3 s depois de o app carregar.
 */
export function hideSplash(): void {
  const splash = document.getElementById('splash');
  if (!splash) return;
  const loaded = performance.now();
  let introEnd: number | undefined;
  void ((window as SplashWindow).__splashIntro ?? Promise.resolve()).then(() => {
    introEnd = performance.now();
  });
  const tick = () => {
    const now = performance.now();
    const main = document.querySelector('main');
    const ready =
      !!main &&
      main.childElementCount > 0 &&
      !main.hasAttribute('data-loading') &&
      ![...main.querySelectorAll('[data-loading]')].some((el) => !el.closest('[hidden]'));
    if ((ready && introEnd !== undefined && now - introEnd >= HOLD_MS) || now - loaded > 3000) {
      splash.classList.add('out');
      setTimeout(() => splash.remove(), 200);
      return;
    }
    setTimeout(tick, 16);
  };
  tick();
}

/**
 * Recarrega para usar a versão nova do app. Com a abertura ainda na tela, espera a animação terminar, e a
 * abertura da página nova já aparece pronta, parada: antes, a animação recomeçava do meio da tela.
 */
export function reloadForUpdate(): void {
  try {
    sessionStorage.setItem('splash-still', '1');
  } catch {
    // Sem sessionStorage: a abertura anima de novo.
  }
  const intro = document.getElementById('splash') ? (window as SplashWindow).__splashIntro : undefined;
  if (intro) void intro.then(() => window.location.reload());
  else window.location.reload();
}
