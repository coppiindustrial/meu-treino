type SplashWindow = Window & {
  /** Termina quando o nome já se juntou e a abertura pode sair (index.html). */
  __splashIntro?: Promise<void>;
};

/** Quanto da subida do logo (1 s, no CSS do index.html) passa antes de a abertura começar a sumir. */
const HANDOFF_MS = 620;
/** Tempo do sumiço (transição de #splash.out). */
const OUT_MS = 320;

/**
 * Tira a abertura (o logo e o nome no index.html) quando a primeira tela já tem conteúdo e o nome já se
 * juntou; o logo segue subindo devagar enquanto ela some, sem parar. No máximo 3 s depois de o app carregar.
 */
export function hideSplash(): void {
  const splash = document.getElementById('splash');
  if (!splash) return;
  const loaded = performance.now();
  // O ponto da subida vem da própria animação; sem ela (parada, ou navegador sem getAnimations), do relógio.
  const rise = splash.querySelector('.mark')?.getAnimations?.()[0];
  let introDone = false;
  void ((window as SplashWindow).__splashIntro ?? Promise.resolve()).then(() => {
    introDone = true;
  });
  const tick = () => {
    const now = performance.now();
    const main = document.querySelector('main');
    const ready =
      !!main &&
      main.childElementCount > 0 &&
      !main.hasAttribute('data-loading') &&
      ![...main.querySelectorAll('[data-loading]')].some((el) => !el.closest('[hidden]'));
    const t = rise?.currentTime;
    const handoff = rise && typeof t === 'number' ? t >= HANDOFF_MS : introDone;
    if ((ready && handoff) || now - loaded > 3000) {
      splash.classList.add('out');
      setTimeout(() => splash.remove(), OUT_MS);
      return;
    }
    setTimeout(tick, 16);
  };
  tick();
}

/**
 * Recarrega para usar a versão nova do app. Com a abertura ainda na tela, espera o nome se juntar, e a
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
