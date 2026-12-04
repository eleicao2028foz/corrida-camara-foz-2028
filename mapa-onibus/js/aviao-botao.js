/* Botão "Pilotar avião" no trilho do trânsito (canto superior esquerdo). */
(function () {
  'use strict';

  const ICON =
    '<svg viewBox="0 0 32 32" aria-hidden="true">' +
      '<ellipse cx="16.2" cy="29" rx="8" ry="1.2" fill="#1c2430" opacity=".2"/>' +
      '<path fill="#e8742a" stroke="#b85a1e" stroke-width=".5" stroke-linejoin="round" d="M4.2 17.2 L6.6 18.1 L5.2 18.8 C4.5 19.1 3.9 18.7 4.1 18.1 Z"/>' +
      '<path fill="#e8742a" stroke="#b85a1e" stroke-width=".5" stroke-linejoin="round" d="M27.8 17.2 L25.4 18.1 L26.8 18.8 C27.5 19.1 28.1 18.7 27.9 18.1 Z"/>' +
      '<path fill="#3d587e" stroke="#2a3d58" stroke-width=".65" stroke-linejoin="round" d="M15.15 13.6 L5.4 17.15 C4.55 17.45 4.25 18.2 4.7 18.7 C5.05 19.1 5.75 19.2 6.5 18.95 L15.15 16.15 Z"/>' +
      '<path fill="#3d587e" stroke="#2a3d58" stroke-width=".65" stroke-linejoin="round" d="M16.85 13.6 L26.6 17.15 C27.45 17.45 27.75 18.2 27.3 18.7 C26.95 19.1 26.25 19.2 25.5 18.95 L16.85 16.15 Z"/>' +
      '<path fill="#4d6d98" d="M6.5 17.0 L15.15 14.2 L15.15 16.15 L6.5 18.95 C6.0 18.7 5.7 18.2 5.9 17.7 Z" opacity=".35"/>' +
      '<path fill="#3d587e" stroke="#2a3d58" stroke-width=".65" stroke-linejoin="round" d="M14.2 22.3 L10.15 25.55 C9.55 26.0 9.7 26.7 10.4 26.7 L14.55 25.15 Z"/>' +
      '<path fill="#3d587e" stroke="#2a3d58" stroke-width=".65" stroke-linejoin="round" d="M17.8 22.3 L21.85 25.55 C22.45 26.0 22.3 26.7 21.6 26.7 L17.45 25.15 Z"/>' +
      '<path fill="#4d6d98" stroke="#2a3d58" stroke-width=".7" stroke-linejoin="round" d="M14.45 6.1 C14.45 4.35 15.25 2.75 16 2.55 C16.75 2.75 17.55 4.35 17.55 6.1 L18.05 20.6 C18.15 22.45 17.7 24.7 17.3 26.4 L19.7 28.15 C20.2 28.5 20.1 29.15 19.5 29.15 L16 27.85 L12.5 29.15 C11.9 29.15 11.8 28.5 12.3 28.15 L14.7 26.4 C14.3 24.7 13.85 22.45 13.95 20.6 Z"/>' +
      '<path fill="#b9d0e8" stroke="#5b7798" stroke-width=".4" d="M16 5.15 C15.35 5.35 14.95 6.35 14.95 7.45 C14.95 8.55 15.35 9.15 16 9.15 C16.65 9.15 17.05 8.55 17.05 7.45 C17.05 6.35 16.65 5.35 16 5.15 Z"/>' +
      '<path fill="#e8742a" d="M15.15 11.6 H16.85 V13.3 H15.15 Z"/>' +
    '</svg>';

  const css = document.createElement('style');
  css.textContent =
    'body.voo-ativo #traf-dock{display:none !important}';
  (document.head || document.documentElement).appendChild(css);

  function montar() {
    if (document.getElementById('traf-btn-aviao')) return true;
    const trilho = document.querySelector('#traf-dock .traf-rail');
    if (!trilho || !window.__VOO__) return false;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'traf-btn';
    b.id = 'traf-btn-aviao';
    b.setAttribute('aria-label', 'Pilotar avião');
    b.title = 'Pilotar avião';
    b.innerHTML = ICON;
    b.addEventListener('click', function () {
      if (window.__VOO__) window.__VOO__.iniciar();
    });
    trilho.appendChild(b);
    return true;
  }

  (function espera() {
    if (montar()) return;
    setTimeout(espera, 200);
  })();
})();
