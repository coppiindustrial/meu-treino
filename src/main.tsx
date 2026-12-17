import '@fontsource-variable/manrope';
import './styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import { hideSplash, reloadForUpdate } from './lib/splash';
import { installTouchFeedback } from './lib/touch';
import { installViewportFix } from './lib/viewport';

// Efeito de pressionar e vibração leve nos botões.
installTouchFeedback();

// Descanso e abas no lugar certo depois que o teclado do iPhone fecha.
installViewportFix();

// Sem zoom com dois dedos: o Safari do iPhone ignora o "user-scalable=no" da página, então o gesto é cancelado aqui.
for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
  document.addEventListener(type, (e) => e.preventDefault(), { passive: false });
}
document.addEventListener(
  'touchmove',
  (e) => {
    if (e.touches.length > 1 && e.cancelable) e.preventDefault();
  },
  { passive: false },
);

// Ao sair do app, nenhum campo fica ativo: o iPhone só oferece "Desfazer digitação" (ao sacudir) quando
// há um campo com foco, inclusive o campo escondido que as roletas usam para o teclado.
const releaseFocus = () => {
  const el = document.activeElement;
  if (el instanceof HTMLElement && el.matches('input, textarea, select, [contenteditable]')) el.blur();
};
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') releaseFocus();
});
window.addEventListener('pagehide', releaseFocus);

// Procura versão nova ao abrir, ao voltar para o app e a cada hora, e recarrega quando ela é instalada.
registerSW({
  immediate: true,
  onNeedReload: reloadForUpdate,
  onRegisteredSW(_url, registration) {
    if (!registration) return;
    const check = () => {
      if (navigator.onLine) void registration.update().catch(() => undefined);
    };
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') check();
    });
    setInterval(check, 60 * 60 * 1000);
  },
});

// O app monta na hora, por baixo da abertura (o logo sobe sozinho, pelo CSS), e a abertura sai quando a
// primeira tela estiver pronta e o nome já tiver se juntado.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
hideSplash();
