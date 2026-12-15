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
    const startedAt = (window as Window & { __splashAt?: number }).__splashAt;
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
