/* Pontos turísticos: uma lista só, usada pelo botão do mapa e pelo menu do avião.
   Clicou: o mapa (ou o avião) vai na hora, sem animação (map.jumpTo, sem flyTo).
   Itaipu, Cataratas e o aeroporto reaproveitam o enquadramento já ajustado em
   data/marcos/marcos.json. Marco, Mesquita, Templo e Parque das Aves vêm de
   js/marcos-foz.js. As pontes e a roda-gigante vêm de js/pontes-3d.js.
   Para desligar: ?pontos=0 na URL. */
(function () {
  'use strict';
  if (/[?&]pontos=0\b/.test(location.search)) return;

  const PONTOS = [
    {
      id: 'cataratas',
      nome: 'Cataratas do Iguaçu',
      sub: 'Parque Nacional',
      icon: '💧',
      ll: [-54.4367, -25.6942],
      camera: { center: [-54.4372, -25.6935], zoom: 16.0, pitch: 64, bearing: -35 },
      voo: { dist: 700, alt: 220 }
    },
    {
      id: 'itaipu',
      nome: 'Itaipu Binacional',
      sub: 'Usina hidrelétrica',
      icon: '⚡',
      ll: [-54.5887, -25.408],
      camera: { center: [-54.59, -25.413], zoom: 15.0, pitch: 60, bearing: -22 },
      voo: { dist: 950, alt: 280 }
    },
    {
      id: 'marco',
      nome: 'Marco das Três Fronteiras',
      sub: 'Tríplice fronteira',
      icon: '🇧🇷',
      ll: [-54.5902488, -25.5901531],
      camera: { center: [-54.5897, -25.5892], zoom: 16.2, pitch: 62, bearing: 200 },
      voo: { dist: 900, alt: 320 }
    },
    {
      id: 'parque-aves',
      nome: 'Parque das Aves',
      sub: 'Viveiros, trilhas e flamingos',
      icon: '🦜',
      ll: [-54.483812, -25.614646],
      camera: { center: [-54.4840, -25.6150], zoom: 17.2, pitch: 60, bearing: -35 },
      voo: { dist: 450, alt: 160 }
    },
    {
      id: 'mesquita',
      nome: 'Mesquita Omar Ibn Al-Khattab',
      sub: 'Cúpula e minarete',
      icon: '🕌',
      ll: [-54.578628, -25.520605],
      camera: { center: [-54.57915, -25.52125], zoom: 17.5, pitch: 60, bearing: -28 },
      voo: { dist: 380, alt: 150 }
    },
    {
      id: 'templo',
      nome: 'Templo Budista Chen Tien',
      sub: 'Buda dourado e 120 estátuas',
      icon: '🏯',
      ll: [-54.598813, -25.474282],
      camera: { center: [-54.5985, -25.4746], zoom: 18.2, pitch: 62, bearing: -50 },
      voo: { dist: 420, alt: 160 }
    },
    {
      id: 'aeroporto',
      nome: 'Aeroporto Internacional',
      sub: 'IGU · pista 15/33',
      icon: '✈',
      ll: [-54.4893, -25.594],
      camera: { center: [-54.4893, -25.5958], zoom: 15.3, pitch: 60, bearing: -62 },
      voo: { dist: 850, alt: 200 }
    }
  ];

  /* Pontes e roda-gigante: vêm de js/pontes-3d.js (carregado antes deste arquivo), que guarda as coordenadas
     de cada uma em window.__PONTES_FOZ__.pontos. A Ponte da Amizade fica em [-54.60083, -25.50947].
     Sem as pontes (?pontes=0), esses itens não entram na lista. */
  (function () {
    const P = (window.__PONTES_FOZ__ && window.__PONTES_FOZ__.pontos) || [];
    const ordem = ['ponte-amizade', 'ponte-integracao', 'roda-gigante'];
    ordem.forEach(function (id) {
      const p = P.find(function (x) { return x.id === id; });
      if (!p) return;
      const i = PONTOS.findIndex(function (x) { return x.id === id; });
      if (i >= 0) PONTOS[i] = p; else PONTOS.splice(PONTOS.findIndex(function (x) { return x.id === 'mesquita'; }), 0, p);
    });
  })();

  const ICON =
    '<svg viewBox="0 0 32 32" aria-hidden="true">' +
      '<path fill="currentColor" d="M6.2 25.2h19.6v2.2H6.2z"/>' +
      '<path fill="currentColor" d="M8 23.4h16l-1.5-3.4H9.5z"/>' +
      '<path fill="currentColor" d="M14.2 20V11.4h3.6V20z"/>' +
      '<path fill="currentColor" d="M12.2 11.4h7.6L16 6.8z"/>' +
      '<circle cx="22.4" cy="8.2" r="2.6" fill="currentColor"/>' +
    '</svg>';

  const css = document.createElement('style');
  css.textContent =
    '#traf-dock .traf-item.ponto-item{grid-template-columns:22px 1fr}' +
    '#traf-dock .ponto-ico{grid-row:1 / span 3;font-size:16px;line-height:1.15;text-align:center}' +
    '#traf-dock #pontos-panel .traf-meta{margin-bottom:8px}';
  (document.head || document.documentElement).appendChild(css);

  let map = null, ativo = null;

  function ponto(id) {
    return PONTOS.find(function (p) { return p.id === id; }) || null;
  }

  function fecharTransito() {
    const p = document.getElementById('traf-panel');
    const b = document.getElementById('traf-btn-transito');
    if (p) p.hidden = true;
    if (b) b.setAttribute('aria-pressed', 'false');
  }

  function marcar(id) {
    ativo = id;
    document.querySelectorAll('#pontos-panel .ponto-item').forEach(function (el) {
      el.classList.toggle('is-active', el.getAttribute('data-id') === id);
    });
  }

  function irPara(id) {
    const p = ponto(id);
    const m = map || (window.__FOZ_CITY_SIM__ && window.__FOZ_CITY_SIM__.map);
    if (!p || !m) return false;
    map = m;
    if (window.__VOO__ && window.__VOO__.ativo) return false;
    m.jumpTo({
      center: p.camera.center,
      zoom: p.camera.zoom,
      pitch: p.camera.pitch,
      bearing: p.camera.bearing
    });
    marcar(id);
    return true;
  }

  function montar() {
    if (document.getElementById('traf-btn-pontos')) return true;
    const trilho = document.querySelector('#traf-dock .traf-rail');
    const dock = document.getElementById('traf-dock');
    if (!trilho || !dock) return false;

    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'traf-btn';
    b.id = 'traf-btn-pontos';
    b.setAttribute('aria-label', 'Pontos turísticos');
    b.setAttribute('aria-pressed', 'false');
    b.title = 'Pontos turísticos';
    b.innerHTML = ICON;
    const transito = document.getElementById('traf-btn-transito');
    if (transito && transito.nextSibling) trilho.insertBefore(b, transito.nextSibling);
    else trilho.appendChild(b);

    const panel = document.createElement('div');
    panel.className = 'traf-panel';
    panel.id = 'pontos-panel';
    panel.hidden = true;
    panel.innerHTML =
      '<div class="traf-head"><h2 class="traf-title">Pontos turísticos</h2>' +
      '<button type="button" class="traf-close" id="pontos-close" aria-label="Fechar">×</button></div>' +
      '<p class="traf-meta">Toque para ir na hora até o ponto.</p>' +
      '<ul class="traf-list" id="pontos-list"></ul>';
    dock.appendChild(panel);

    const list = panel.querySelector('#pontos-list');
    PONTOS.forEach(function (p) {
      const li = document.createElement('li');
      li.innerHTML =
        '<button type="button" class="traf-item ponto-item" data-id="' + p.id + '">' +
          '<span class="ponto-ico" aria-hidden="true">' + p.icon + '</span>' +
          '<span class="traf-rua">' + p.nome + '</span>' +
          '<span class="traf-sub">' + p.sub + '</span>' +
        '</button>';
      li.querySelector('button').addEventListener('click', function () { irPara(p.id); });
      list.appendChild(li);
    });

    function toggle(open) {
      const on = open == null ? panel.hidden : open;
      if (on) fecharTransito();
      panel.hidden = !on;
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    b.addEventListener('click', function () { toggle(); });
    panel.querySelector('#pontos-close').addEventListener('click', function () { toggle(false); });
    if (transito) {
      transito.addEventListener('click', function () { toggle(false); });
    }
    return true;
  }

  function boot() {
    const s = window.__FOZ_CITY_SIM__;
    if (!(s && s.ready && s.map)) { setTimeout(boot, 200); return; }
    map = s.map;
    (function espera() {
      if (montar()) return;
      setTimeout(espera, 200);
    })();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.__PONTOS_TURISTICOS__ = { lista: PONTOS, ponto: ponto, irPara: irPara };
})();
