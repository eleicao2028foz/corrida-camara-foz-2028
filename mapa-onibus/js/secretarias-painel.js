/* Painel lateral das secretarias: ao clicar no botão de uma secretaria (Saúde, Educação), abre à direita (no celular, gaveta embaixo)
   com os locais dela destacados no mapa (clicar no item voa até lá) e mais notícias.
   - Dados: data/secretarias/locais.json.gz (~6 KB, gerado por data/gen_secretarias.py), baixados só na primeira abertura.
   - Notícias extras: data/historico/<id>.json (o mesmo arquivo do histórico), baixado só se a aba "Notícias" for aberta.
   - Para incluir outra secretaria: adicionar o id em SECRETARIAS, e a lista dela em CATS/gen_secretarias.py. */
(function () {
  'use strict';
  const ASSET_V = 'sec-painel-v2';
  const SECRETARIAS = ['saude', 'educacao'];
  const URL_DADOS = 'data/secretarias/locais.json.gz?v=' + ASSET_V;
  const SRC = 'sec-painel-src', L_HALO = 'sec-painel-halo', L_DOT = 'sec-painel-dot', L_SELH = 'sec-painel-selh', L_SEL = 'sec-painel-sel';
  const TIPO = { problema: 'Problema', positivo: 'Positivo', nota: 'Nota' };
  const MAX_NOTICIAS = 8;

  const el = document.getElementById('sec-painel');
  if (!el) return;
  const $ = (s) => el.querySelector(s);
  const titleEl = $('.sp-title'), tabsEl = $('.sp-tabs'), nLocaisEl = $('.sp-n'), chipsEl = $('.sp-chips'), countEl = $('.sp-count'),
        listEl = $('.sp-list'), newsEl = $('.sp-news'), statusEl = $('.sp-status'), histBtn = $('.sp-hist'), srcEl = $('.sp-fonte');
  const bar = document.getElementById('sec-bar');
  const strip = document.getElementById('news-strip');

  let dados = null, dadosP = null, openId = null, ativas = new Set(), sel = -1, popup = null, aba = 'locais', camadas = false;
  const histCache = {};

  const isMobile = () => window.matchMedia('(max-width:960px)').matches;
  const getMap = () => { const s = window.__FOZ_CITY_SIM__; return s && s.map; };
  const fmtData = (iso) => { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '/' + m[2] + '/' + m[1] : (iso || ''); };
  const pl = (n, um, mais) => n + ' ' + (n === 1 ? um : mais);

  function carregaDados() {
    if (dados) return Promise.resolve(dados);
    if (!dadosP) dadosP = fetch(URL_DADOS).then(async (r) => {
      if (!r.ok) throw new Error('secretarias ' + r.status);
      const txt = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).text();
      return (dados = JSON.parse(txt));
    }).catch((e) => { dadosP = null; throw e; });
    return dadosP;
  }

  /* ---------- camadas no mapa ---------- */
  function feats(sec) {
    return sec.locais.map((l, i) => ({ type: 'Feature', properties: { i: i, cat: sec.cats[l[0]].id, cor: sec.cats[l[0]].cor }, geometry: { type: 'Point', coordinates: [l[1], l[2]] } }));
  }
  function poeCamadas(sec) {
    const map = getMap(); if (!map) return;
    const gj = { type: 'FeatureCollection', features: feats(sec) };
    if (map.getSource(SRC)) { map.getSource(SRC).setData(gj); }
    else {
      map.addSource(SRC, { type: 'geojson', data: gj });
      const r = (a, b, c, d) => ['interpolate', ['linear'], ['zoom'], 11, a, 14, b, 17, c, 19, d];
      // a partir do zoom 15,5 os prédios 3D do equipamentos-3d.js aparecem: os pontos ficam translúcidos (o selecionado continua cheio)
      const SOME = (a, b) => ['interpolate', ['linear'], ['zoom'], 15.5, a, 17, b];
      map.addLayer({ id: L_HALO, type: 'circle', source: SRC, paint: { 'circle-radius': r(7, 9.5, 13.5, 16.5), 'circle-color': '#ffffff', 'circle-opacity': SOME(0.92, 0.4), 'circle-pitch-alignment': 'viewport' } });
      map.addLayer({ id: L_DOT, type: 'circle', source: SRC, paint: { 'circle-radius': r(4.6, 6.8, 10, 12.5), 'circle-color': ['get', 'cor'], 'circle-opacity': SOME(1, 0.5), 'circle-stroke-color': 'rgba(42,49,56,.55)', 'circle-stroke-width': 1, 'circle-stroke-opacity': SOME(1, 0.5) } });
      map.addLayer({ id: L_SELH, type: 'circle', source: SRC, filter: ['==', ['get', 'i'], -1], paint: { 'circle-radius': r(13, 17, 23, 29), 'circle-color': ['get', 'cor'], 'circle-opacity': 0.28 } });
      map.addLayer({ id: L_SEL, type: 'circle', source: SRC, filter: ['==', ['get', 'i'], -1], paint: { 'circle-radius': r(8, 10.5, 14.5, 17.5), 'circle-color': ['get', 'cor'], 'circle-stroke-color': '#2a3138', 'circle-stroke-width': 3 } });
      map.on('click', L_DOT, aoClicarPonto);
      map.on('mouseenter', L_DOT, () => { map.getCanvas().style.cursor = 'pointer'; });
      map.on('mouseleave', L_DOT, () => { map.getCanvas().style.cursor = ''; });
    }
    camadas = true;
    aplicaFiltro();
  }
  function tiraCamadas() {
    const map = getMap(); if (!map || !camadas) return;
    [L_SEL, L_SELH, L_DOT, L_HALO].forEach((id) => { if (map.getLayer(id)) map.removeLayer(id); });
    if (map.getSource(SRC)) map.removeSource(SRC);
    if (popup) { popup.remove(); popup = null; }
    camadas = false;
  }
  function aplicaFiltro() {
    const map = getMap(); if (!map || !camadas) return;
    const f = ['in', ['get', 'cat'], ['literal', Array.from(ativas)]];
    [L_HALO, L_DOT].forEach((id) => map.setFilter(id, f));
    marcaSel();
  }
  function marcaSel() {
    const map = getMap(); if (!map || !camadas) return;
    const f = ['==', ['get', 'i'], sel];
    map.setFilter(L_SELH, f); map.setFilter(L_SEL, f);
  }
  function aoClicarPonto(e) {
    const f = e.features && e.features[0]; if (!f) return;
    escolhe(f.properties.i, true);
  }

  /* ---------- lista ---------- */
  function secAtual() { return dados && dados.secretarias[openId]; }
  function renderChips(sec) {
    chipsEl.innerHTML = '';
    const cont = {}; sec.locais.forEach((l) => { const id = sec.cats[l[0]].id; cont[id] = (cont[id] || 0) + 1; });
    sec.cats.forEach((c) => {
      if (!cont[c.id]) return;
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'sp-chip' + (ativas.has(c.id) ? ' is-on' : ''); b.dataset.cat = c.id;
      b.style.setProperty('--c', c.cor); b.setAttribute('aria-pressed', ativas.has(c.id) ? 'true' : 'false');
      b.innerHTML = '<i></i><span></span><em></em>';
      b.querySelector('span').textContent = c.plural; b.querySelector('em').textContent = cont[c.id];
      b.addEventListener('click', () => {
        if (ativas.has(c.id)) ativas.delete(c.id); else ativas.add(c.id);
        if (!ativas.size) ativas.add(c.id);   // sempre fica ao menos uma categoria
        if (sel >= 0 && !ativas.has(sec.cats[sec.locais[sel][0]].id)) { sel = -1; if (popup) popup.remove(); }
        renderChips(sec); renderLista(sec); aplicaFiltro();
      });
      chipsEl.appendChild(b);
    });
  }
  function renderLista(sec) {
    listEl.innerHTML = '';
    let n = 0;
    const ordem = sec.locais.map((l, i) => i).sort((a, b) => sec.locais[a][3].localeCompare(sec.locais[b][3], 'pt-BR'));
    ordem.forEach((i) => {
      const l = sec.locais[i], c = sec.cats[l[0]];
      if (!ativas.has(c.id)) return;
      n++;
      const li = document.createElement('li'); li.dataset.i = i; li.className = 'sp-item' + (i === sel ? ' is-sel' : '');
      li.style.setProperty('--c', c.cor);
      const b = document.createElement('button'); b.type = 'button';
      const nome = document.createElement('span'); nome.className = 'sp-nome'; nome.textContent = l[3];
      const end = document.createElement('span'); end.className = 'sp-end';
      end.textContent = l[4] + (l[5] === 2 ? ' · local aproximado' : '');
      const tag = document.createElement('span'); tag.className = 'sp-tag'; tag.textContent = c.nome;
      b.append(tag, nome, end);
      b.addEventListener('click', () => escolhe(i, false));
      li.appendChild(b); listEl.appendChild(li);
    });
    countEl.textContent = pl(n, 'local', 'locais') + ' no mapa';
  }
  function escolhe(i, doMapa) {
    const sec = secAtual(); if (!sec || !sec.locais[i]) return;
    sel = i; marcaSel();
    listEl.querySelectorAll('.sp-item.is-sel').forEach((x) => x.classList.remove('is-sel'));
    const li = listEl.querySelector('.sp-item[data-i="' + i + '"]');
    if (li) { li.classList.add('is-sel'); if (doMapa) { mostraAba('locais'); li.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } }
    const l = sec.locais[i], map = getMap(); if (!map) return;
    const p = calcPad();
    map.flyTo({ center: [l[1], l[2]], zoom: Math.max(map.getZoom(), 16.6), pitch: Math.max(map.getPitch(), 40), duration: 1400, essential: true, padding: p });
    if (popup) popup.remove();
    if (window.maplibregl) {
      popup = new window.maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 16, className: 'sp-popup', maxWidth: '240px' })
        .setLngLat([l[1], l[2]]).setHTML('<b></b><span></span>').addTo(map);
      const nodes = popup.getElement();
      nodes.querySelector('b').textContent = l[3];
      nodes.querySelector('span').textContent = sec.cats[l[0]].nome;
    }
  }
  function verTodos() {
    const sec = secAtual(), map = getMap(); if (!sec || !map) return;
    const pts = sec.locais.filter((l) => ativas.has(sec.cats[l[0]].id));
    if (!pts.length) return;
    let x0 = 180, y0 = 90, x1 = -180, y1 = -90;
    pts.forEach((l) => { x0 = Math.min(x0, l[1]); x1 = Math.max(x1, l[1]); y0 = Math.min(y0, l[2]); y1 = Math.max(y1, l[2]); });
    sel = -1; marcaSel(); if (popup) popup.remove();
    listEl.querySelectorAll('.sp-item.is-sel').forEach((x) => x.classList.remove('is-sel'));
    map.fitBounds([[x0, y0], [x1, y1]], { padding: 28, pitch: 15, bearing: 0, duration: 1600, maxZoom: 14 });   // o padding do mapa já reserva a barra e o painel
  }

  /* ---------- notícias ---------- */
  function carregaHist(id) {
    if (histCache[id]) return Promise.resolve(histCache[id]);
    return fetch('data/historico/' + id + '.json?v=hist-predios-v4').then((r) => { if (!r.ok) throw new Error('historico ' + r.status); return r.json(); }).then((j) => (histCache[id] = j));
  }
  function itemNoticia(it) {
    const li = document.createElement('li'); li.className = 'sp-new';
    const meta = document.createElement('div'); meta.className = 'sp-new-meta';
    const t = document.createElement('time'); t.textContent = fmtData(it.data);
    const tag = document.createElement('span'); tag.className = 'sp-ntag'; tag.dataset.tipo = it.tipo || 'nota'; tag.textContent = TIPO[it.tipo] || 'Nota';
    meta.append(t, tag);
    const p = document.createElement('p'); p.textContent = it.titulo || '';
    li.append(meta, p);
    if (it.url) { const a = document.createElement('a'); a.href = it.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = 'Ler'; li.appendChild(a); }
    return li;
  }
  function renderNoticias() {
    const id = openId; newsEl.innerHTML = ''; srcEl.hidden = true;
    statusEl.hidden = false; statusEl.textContent = 'Carregando notícias…';
    carregaHist(id).then((h) => {
      if (openId !== id) return;
      const atual = window.__fozNews && window.__fozNews.item && window.__fozNews.item(id);
      const ano = Object.keys(h.anos || {}).sort().reverse();
      let lista = [];
      for (const y of ano) { lista = lista.concat((h.anos[y].todas || []).slice().sort((a, b) => String(b.data).localeCompare(String(a.data)))); if (lista.length >= MAX_NOTICIAS + 2) break; }
      if (atual) lista = lista.filter((x) => x.url !== atual.url && x.titulo !== atual.titulo);
      lista = lista.slice(0, MAX_NOTICIAS);
      statusEl.hidden = !!lista.length; statusEl.textContent = lista.length ? '' : 'Sem outras notícias no histórico.';
      lista.forEach((it) => newsEl.appendChild(itemNoticia(it)));
      srcEl.textContent = 'Do histórico de notícias, atualizado em ' + fmtData(h.atualizado) + '. A notícia do dia fica na faixa de baixo.'; srcEl.hidden = false;
    }).catch(() => { if (openId === id) { statusEl.hidden = false; statusEl.textContent = 'Não foi possível carregar as notícias.'; } });
  }

  /* ---------- abas / abrir / fechar ---------- */
  function mostraAba(a) {
    aba = a;
    tabsEl.querySelectorAll('.sp-tab').forEach((b) => { const on = b.dataset.tab === a; b.classList.toggle('is-on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
    el.querySelectorAll('[data-pane]').forEach((s) => { s.hidden = s.dataset.pane !== a; });
    if (a === 'noticias' && !newsEl.children.length) renderNoticias();
    el.classList.remove('is-min');
  }
  function abre(id) {
    if (!SECRETARIAS.includes(id)) { fecha(); return; }
    const mudou = openId !== id;
    if (window.__FOZ_HISTORICO__ && window.__FOZ_HISTORICO__.id && window.__FOZ_HISTORICO__.id()) window.__FOZ_HISTORICO__.close();   // os dois painéis ocupam o mesmo canto
    openId = id;
    el.hidden = false; if (bar) bar.classList.add('painel-open');
    titleEl.textContent = (strip && strip.querySelector('.news-sec') && strip.querySelector('.news-sec').textContent) || id;
    el.style.setProperty('--sp-ring', (strip && strip.style.getPropertyValue('--news-ring')) || '#e07070');
    if (mudou) { sel = -1; newsEl.innerHTML = ''; listEl.innerHTML = ''; chipsEl.innerHTML = ''; countEl.textContent = ''; nLocaisEl.textContent = ''; ativas = new Set(); if (popup) popup.remove(); }
    mostraAba('locais');
    carregaDados().then((d) => {
      if (openId !== id) return;
      const sec = d.secretarias[id]; if (!sec) return;
      if (mudou || !ativas.size) { ativas = new Set(sec.cats.map((c) => c.id)); }
      nLocaisEl.textContent = '(' + sec.locais.length + ')';
      renderChips(sec); renderLista(sec); poeCamadas(sec);
    }).catch((e) => { console.warn('secretarias-painel:', e); if (openId === id) countEl.textContent = 'Não foi possível carregar os locais.'; });
    ajusta(true);
  }
  function fecha() {
    if (!openId && el.hidden) return;
    openId = null; sel = -1; el.hidden = true; el.classList.remove('is-min');
    if (bar) bar.classList.remove('painel-open');
    tiraCamadas(); ajusta(true);
  }

  /* ---------- encaixe com o resto da tela ---------- */
  // Reserva o espaço do painel no mapa (direita no desktop, embaixo no celular), para o centro dos voos ficar na parte livre.
  function somaPainel(p) {
    if (openId && !el.hidden) {
      const r = el.getBoundingClientRect();
      if (isMobile()) p.bottom = (p.bottom || 150) + Math.ceil(r.height) + 8;
      else p.right = Math.max(p.right || 16, Math.ceil(r.width) + 24);
    }
    return p;
  }
  function calcPad() {   // mesma base da barra de secretarias (--sec-h), sem mexer no mapa
    const h = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sec-h')) || 150;
    return somaPainel({ top: 28, bottom: h, left: 16, right: 16 });
  }
  function ajusta(animar) {   // não mexe no padding com voo em andamento (jumpTo cancelaria o voo da barra)
    const map = getMap(); if (!map) return;
    if (map.isMoving()) { map.once('moveend', () => ajusta(true)); return; }
    const p = calcPad();
    if (animar) map.easeTo({ padding: p, duration: 450 }); else map.setPadding(p);
  }
  const anterior = window.__fozBarPad;
  window.__fozBarPad = function () {
    const p = anterior ? anterior() : { top: 28, bottom: 150, left: 16, right: 16 };
    if (openId && !el.hidden) { somaPainel(p); const map = getMap(); try { if (map) map.setPadding(p); } catch (e) {} }
    return p;
  };

  function boot() {
    if (bar) bar.addEventListener('click', (e) => { const it = e.target.closest('.sec-item[data-id]'); if (it) abre(it.getAttribute('data-id')); });
    if (strip) new MutationObserver(() => { if (strip.hasAttribute('hidden')) fecha(); }).observe(strip, { attributes: true, attributeFilter: ['hidden'] });
    $('.sp-close').addEventListener('click', fecha);
    $('.sp-grab').addEventListener('click', () => { el.classList.toggle('is-min'); setTimeout(() => ajusta(true), 60); });
    tabsEl.addEventListener('click', (e) => { const b = e.target.closest('.sp-tab'); if (b) mostraAba(b.dataset.tab); });
    $('.sp-todos').addEventListener('click', verTodos);
    histBtn.addEventListener('click', () => { const id = openId; if (id && window.__FOZ_HISTORICO__) window.__FOZ_HISTORICO__.open(id); });
    window.addEventListener('resize', () => { if (openId) ajusta(false); });
    window.__FOZ_SEC_PAINEL__ = { abre: abre, fecha: fecha, id: () => openId, escolhe: escolhe, aba: mostraAba };
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
