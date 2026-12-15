type SplashWindow = Window & { __splashAt?: number };

/** Fim da animação de entrada (atraso de 0,12 s + 0,42 s das letras), contado do começo dela. */
const INTRO_MS = 560;

/**
 * Chama `fn` quando a animação de entrada terminou: o app monta depois dela, para não disputar o
 * aparelho com a animação (sobra tempo, a abertura fica pelo menos 0,75 s). Sem abertura, chama na hora.
 */
export function afterSplashIntro(fn: () => void): void {
  if (!document.getElementById('splash')) return fn();
  const wait = () => {
    const startedAt = (window as SplashWindow).__splashAt;
    if (startedAt === undefined) return void setTimeout(wait, 16);
    const left = startedAt + INTRO_MS - performance.now();
    if (left <= 0) fn();
    else setTimeout(fn, left);
  };
  wait();
}

/**
 * Tira a abertura (o logo e o nome no index.html) quando a primeira tela já tem conteúdo e a animação
 * do nome terminou: pelo menos 0,75 s depois de começar, e no máximo 3 s depois de o app carregar.
 */
export function hideSplash(): void {
  const splash = document.getElementById('splash');
  if (!splash) return;
  const loaded = performance.now();
  const tick = () => {
    const now = performance.now();
    const startedAt = (window as SplashWindow).__splashAt;
    const shown = startedAt === undefined ? 0 : now - startedAt;
    const main = document.querySelector('main');
    const ready =
      !!main &&
      main.childElementCount > 0 &&
      !main.hasAttribute('data-loading') &&
      ![...main.querySelectorAll('[data-loading]')].some((el) => !el.closest('[hidden]'));
    if ((ready && shown >= 750) || now - loaded > 3000) {
      splash.classList.add('out');
      setTimeout(() => splash.remove(), 200);
      return;
    }
    setTimeout(tick, 16);
  };
  tick();
}
