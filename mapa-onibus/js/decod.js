/* Cliente do worker de fundo (js/decod-worker.js): window.__DECOD__.pede(msg, transfer) -> Promise.
   Um worker só, criado na primeira vez que alguém pede. Sem Worker: __DECOD__ fica null e cada camada usa o caminho antigo. */
(function () {
  'use strict';
  if (typeof Worker === 'undefined' || typeof DecompressionStream === 'undefined' || /[?&]worker=0\b/.test(location.search)) { window.__DECOD__ = null; return; }
  let w = null, seq = 0;
  const esperando = new Map();
  function worker() {
    if (w) return w;
    w = new Worker('js/decod-worker.js?v=decod-v1');
    w.onmessage = (e) => { const m = e.data, p = esperando.get(m.id); if (!p) return; esperando.delete(m.id); m.erro ? p[1](new Error(m.erro)) : p[0](m.r !== undefined ? m.r : m.ok); };
    w.onerror = (e) => { console.warn('decod-worker', e.message); };
    return w;
  }
  window.__DECOD__ = {
    pede(msg, transfer) {
      return new Promise((ok, falha) => { const id = ++seq; esperando.set(id, [ok, falha]); msg.id = id; worker().postMessage(msg, transfer || []); });
    },
    manda(msg) { worker().postMessage(msg); }
  };
})();
