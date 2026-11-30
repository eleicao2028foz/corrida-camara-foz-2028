/* Histórico de notícias ao clicar no prédio da secretaria. */
(function () {
  "use strict";

  const ASSET_V = "hist-predios-v4";
  const YEAR_MIN = 2008;
  const YEAR_MAX = 2026;
  const CURRENT_YEAR = 2026;
  const HIT_M = 85;
  const MIN_ZOOM = 15.8;
  const RINGS = {
    prefeitura: "#4f8fd0",
    administracao: "#e0c65c",
    fundacao: "#c0846a",
    meio_ambiente: "#6fbf7a",
    obras: "#e09a5a",
    educacao: "#c4845c",
    planejamento: "#6ec0e0",
    hospital: "#e07070",
    fozhabita: "#e8a0b8",
    foztrans: "#e88840",
    turismo: "#4ec4b8",
    guarda: "#293e56",
    financas: "#c9a24a",
    esporte: "#6aaa6a",
    saude: "#e07070",
  };
  const TIPO_LABEL = { problema: "Problema", positivo: "Positivo", nota: "Nota" };
  const GRADIENT = [
    [0, [225, 6, 0]],
    [25, [255, 90, 0]],
    [50, [255, 196, 0]],
    [75, [142, 214, 0]],
    [100, [18, 177, 64]],
  ];

  const el = document.getElementById("hist-panel");
  if (!el) return;
  const titleEl = el.querySelector("#hist-title");
  const yearsEl = el.querySelector(".hist-years");
  const countEl = el.querySelector(".hist-count");
  const resumoEl = el.querySelector(".hist-resumo");
  const listEl = el.querySelector(".hist-list");
  const allWrap = el.querySelector(".hist-all");
  const allToggle = el.querySelector(".hist-all-toggle");
  const allList = el.querySelector(".hist-all-list");
  const allRecolher = el.querySelector(".hist-all-recolher");
  const statusEl = el.querySelector(".hist-status");
  const closeBtn = el.querySelector(".hist-close");

  const cache = {};
  let openId = null;
  let yearSel = CURRENT_YEAR;
  let allOpen = false;
  let padHooked = false;
  let prevPad = null;

  function isMobile() {
    return window.matchMedia("(max-width:960px)").matches;
  }

  function getMap() {
    const s = window.__FOZ_CITY_SIM__;
    return s && s.map;
  }

  function cameras() {
    const api = window.__FOZ_SECRETARIAS__;
    return (api && api.cameras) || {};
  }

  function nomeDe(id, data) {
    if (data && data.nome) return data.nome;
    const item = document.querySelector('#sec-bar .sec-item[data-id="' + id + '"]');
    return (item && (item.getAttribute("data-tooltip") || item.getAttribute("aria-label"))) || id;
  }

  function lerp(a, b, t) {
    return [
      Math.round(a[0] + (b[0] - a[0]) * t),
      Math.round(a[1] + (b[1] - a[1]) * t),
      Math.round(a[2] + (b[2] - a[2]) * t),
    ];
  }

  function nivelColor(nivel) {
    // Mesma escala do termômetro: 100 (problemas) = vermelho à esquerda, 0 = verde à direita.
    const pos = 100 - Math.max(0, Math.min(100, nivel));
    for (let i = 1; i < GRADIENT.length; i++) {
      if (pos <= GRADIENT[i][0]) {
        const a = GRADIENT[i - 1];
        const b = GRADIENT[i];
        const t = (pos - a[0]) / (b[0] - a[0]);
        const c = lerp(a[1], b[1], t);
        return "rgb(" + c[0] + "," + c[1] + "," + c[2] + ")";
      }
    }
    return "rgb(18,177,64)";
  }

  function haversine(a, b) {
    const R = 6371000;
    const toR = Math.PI / 180;
    const dLat = (b[1] - a[1]) * toR;
    const dLng = (b[0] - a[0]) * toR;
    const la1 = a[1] * toR;
    const la2 = b[1] * toR;
    const h =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  function hitBuilding(lngLat, zoom) {
    if (zoom != null && zoom < MIN_ZOOM) return null;
    const cams = cameras();
    let best = null;
    let bestD = HIT_M;
    const pt = [lngLat.lng, lngLat.lat];
    for (const id of Object.keys(cams)) {
      // Prefeitura e Administração compartilham o palácio; o clique abre a Prefeitura.
      if (id === "administracao") continue;
      const cam = cams[id];
      if (!cam || !cam.center) continue;
      const d = haversine(pt, cam.center);
      if (d < bestD) {
        bestD = d;
        best = id;
      }
    }
    return best;
  }

  function hookPad() {
    if (padHooked) return;
    padHooked = true;
    prevPad = window.__fozBarPad;
    window.__fozBarPad = function () {
      const p = prevPad ? prevPad() : { top: 28, bottom: 150, left: 16, right: 16 };
      if (openId && !isMobile()) {
        const w = Math.ceil(el.getBoundingClientRect().width) || 392;
        p.right = Math.max(p.right || 16, w + 24);
        const map = getMap();
        try {
          if (map) map.setPadding(p);
        } catch (e) {}
      }
      return p;
    };
  }

  function applyPad() {
    if (typeof window.__fozBarPad === "function") window.__fozBarPad();
  }

  function fmtDate(iso) {
    const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!m) return iso || "";
    return m[3] + "/" + m[2] + "/" + m[1];
  }

  function pl(n, one, many) {
    return n + " " + (n === 1 ? one : many);
  }

  function showStatus(msg) {
    if (!statusEl) return;
    if (msg) {
      statusEl.textContent = msg;
      statusEl.hidden = false;
    } else {
      statusEl.textContent = "";
      statusEl.hidden = true;
    }
  }

  function yearBounds(data) {
    if (data && Array.isArray(data.periodo) && data.periodo.length === 2) {
      const a = Number(data.periodo[0]), b = Number(data.periodo[1]);
      if (a && b && a <= b) return [a, b];
    }
    const keys = Object.keys((data && data.anos) || {}).map(Number).filter(function (y) { return y >= 1900 && y <= 2100; }).sort(function (x, y) { return x - y; });
    if (keys.length) return [keys[0], keys[keys.length - 1]];
    return [YEAR_MIN, YEAR_MAX];
  }

  function renderYears(data) {
    if (!yearsEl) return;
    yearsEl.innerHTML = "";
    const anos = (data && data.anos) || {};
    const bounds = yearBounds(data);
    for (let y = bounds[0]; y <= bounds[1]; y++) {
      const rec = anos[String(y)] || { total: 0, nivel: null };
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "hist-year" + (rec.total > 0 ? " has-news" : "") + (y === yearSel ? " is-on" : "");
      btn.textContent = String(y).slice(2);
      btn.setAttribute("role", "tab");
      btn.setAttribute("aria-selected", y === yearSel ? "true" : "false");
      btn.setAttribute("data-year", String(y));
      const label = rec.total > 0
        ? y + ", " + pl(rec.total, "notícia", "notícias")
        : y + ", sem notícias no banco";
      btn.setAttribute("aria-label", label);
      btn.title = label;
      if (rec.total > 0 && rec.nivel != null) btn.style.background = nivelColor(rec.nivel);
      btn.addEventListener("click", function () {
        selectYear(y);
      });
      yearsEl.appendChild(btn);
    }
    const on = yearsEl.querySelector(".hist-year.is-on");
    if (on) {
      try { on.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" }); } catch (e) { on.scrollIntoView(); }
    }
  }


  function setAllOpen(open) {
    allOpen = !!open;
    el.classList.toggle("is-all-open", allOpen);
    if (allToggle) allToggle.setAttribute("aria-expanded", allOpen ? "true" : "false");
    if (allList) allList.hidden = !allOpen;
    if (allRecolher) allRecolher.hidden = !allOpen;
    if (allToggle) allToggle.textContent = allOpen ? "Recolher" : allToggle.dataset.label || "";
  }

  function renderAll(rec) {
    if (!allWrap || !allToggle || !allList) return;
    const todas = (rec && rec.todas) || [];
    const n = (rec && rec.total) || todas.length;
    const destaques = (rec && rec.destaques) || [];
    if (!n || n <= destaques.length) {
      allWrap.hidden = true;
      allList.innerHTML = "";
      setAllOpen(false);
      return;
    }
    allWrap.hidden = false;
    allToggle.dataset.label = "Ver todas as " + n + " notícia" + (n === 1 ? "" : "s");
    allList.innerHTML = "";
    todas.forEach(function (item) {
      const li = document.createElement("li");
      li.className = "hist-all-item";
      const time = document.createElement("time");
      time.dateTime = item.data || "";
      time.textContent = fmtDate(item.data);
      const tipo = item.tipo || "nota";
      const tag = document.createElement("span");
      tag.className = "hist-tag hist-tag-sm";
      tag.setAttribute("data-tipo", tipo);
      tag.textContent = TIPO_LABEL[tipo] || "Nota";
      const h = document.createElement("span");
      h.className = "hist-all-title";
      h.textContent = item.titulo || "";
      li.appendChild(time);
      li.appendChild(tag);
      li.appendChild(h);
      if (item.url) {
        const a = document.createElement("a");
        a.className = "hist-ler hist-all-ler";
        a.href = item.url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.textContent = "Ler";
        li.appendChild(a);
      }
      allList.appendChild(li);
    });
    setAllOpen(allOpen);
  }

  function renderYear(data) {
    const rec = data && data.anos && data.anos[String(yearSel)];
    if (!rec || rec.total <= 0) {
      if (countEl) countEl.textContent = "0 notícias no ano";
      if (resumoEl) {
        resumoEl.textContent = (rec && rec.resumo) || ("Não há notícia no banco para " + yearSel + ".");
        resumoEl.classList.add("is-empty");
      }
      if (listEl) listEl.innerHTML = "";
      renderAll(rec);
      return;
    }
    if (countEl) countEl.textContent = pl(rec.total, "notícia no ano", "notícias no ano");
    if (resumoEl) {
      resumoEl.textContent = rec.resumo || "";
      resumoEl.classList.toggle("is-empty", !rec.resumo);
    }
    if (!listEl) return;
    listEl.innerHTML = "";
    (rec.destaques || []).forEach(function (item) {
      const li = document.createElement("li");
      li.className = "hist-item";
      const tipo = item.tipo || "nota";
      const meta = document.createElement("div");
      meta.className = "hist-item-meta";
      const time = document.createElement("time");
      time.dateTime = item.data || "";
      time.textContent = fmtDate(item.data);
      const tag = document.createElement("span");
      tag.className = "hist-tag";
      tag.setAttribute("data-tipo", tipo);
      tag.textContent = TIPO_LABEL[tipo] || "Nota";
      meta.appendChild(time);
      meta.appendChild(tag);
      const h = document.createElement("p");
      h.className = "hist-item-title";
      h.textContent = item.titulo || "";
      li.appendChild(meta);
      li.appendChild(h);
      if (item.url) {
        const a = document.createElement("a");
        a.className = "hist-ler";
        a.href = item.url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.textContent = "Ler";
        li.appendChild(a);
      } else {
        const span = document.createElement("span");
        span.className = "hist-nolink";
        span.textContent = "Sem link no banco";
        li.appendChild(span);
      }
      listEl.appendChild(li);
    });
    renderAll(rec);
  }

  function paint(data) {
    const nome = nomeDe(openId, data);
    if (titleEl) titleEl.textContent = nome;
    el.style.setProperty("--hist-ring", RINGS[openId] || "#4f8fd0");
    renderYears(data);
    renderYear(data);
  }

  function selectYear(y) {
    yearSel = y;
    allOpen = false;
    const data = cache[openId];
    if (data) paint(data);
  }

  function load(id) {
    if (cache[id]) return Promise.resolve(cache[id]);
    return fetch("data/historico/" + id + ".json?v=" + ASSET_V, { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error("historico " + id + " " + r.status);
      return r.json();
    }).then(function (j) {
      cache[id] = j;
      return j;
    });
  }

  function openPanel(id, year) {
    if (!id) return;
    hookPad();
    openId = id;
    yearSel = year || CURRENT_YEAR;
    el.hidden = false;
    el.setAttribute("aria-hidden", "false");
    const bar = document.getElementById("sec-bar");
    if (bar) bar.classList.add("hist-open");
    if (window.__fozNews && typeof window.__fozNews.close === "function") window.__fozNews.close();
    if (window.__FOZ_SECRETARIAS__ && typeof window.__FOZ_SECRETARIAS__.setActive === "function") {
      window.__FOZ_SECRETARIAS__.setActive(id);
    }
    if (window.__FOZ_TERMOMETRO__ && typeof window.__FOZ_TERMOMETRO__.setScope === "function") {
      window.__FOZ_TERMOMETRO__.setScope(id);
    }
    if (titleEl) titleEl.textContent = nomeDe(id, cache[id]);
    el.style.setProperty("--hist-ring", RINGS[id] || "#4f8fd0");
    showStatus("Carregando histórico…");
    if (resumoEl) { resumoEl.textContent = ""; }
    if (listEl) listEl.innerHTML = "";
    if (countEl) countEl.textContent = "";
    allOpen = false;
    if (allWrap) allWrap.hidden = true;
    if (allList) allList.innerHTML = "";
    setAllOpen(false);
    applyPad();
    load(id)
      .then(function (data) {
        if (openId !== id) return;
        showStatus("");
        paint(data);
        applyPad();
      })
      .catch(function (err) {
        console.warn("historico-predios:", err);
        if (openId !== id) return;
        showStatus("Não foi possível carregar o histórico.");
      });
  }

  function closePanel() {
    if (!openId && el.hidden) return;
    openId = null;
    el.hidden = true;
    el.setAttribute("aria-hidden", "true");
    const bar = document.getElementById("sec-bar");
    if (bar) bar.classList.remove("hist-open");
    applyPad();
    if (window.__FOZ_TERMOMETRO__ && typeof window.__FOZ_TERMOMETRO__.setScope === "function") {
      const news = document.getElementById("news-strip");
      const newsOn = !!(news && !news.hasAttribute("hidden"));
      if (!newsOn) window.__FOZ_TERMOMETRO__.setScope(null);
    }
  }

  function onMapClick(e) {
    const map = getMap();
    if (!map) return;
    const id = hitBuilding(e.lngLat, map.getZoom());
    if (!id) return;
    openPanel(id);
  }

  function onMapMove(e) {
    const map = getMap();
    if (!map || !e || !e.lngLat) return;
    const id = hitBuilding(e.lngLat, map.getZoom());
    map.getCanvas().style.cursor = id ? "pointer" : "";
  }

  function hookMap() {
    const map = getMap();
    if (!map || hookMap.done) return !!map;
    hookMap.done = true;
    map.on("click", onMapClick);
    map.on("mousemove", onMapMove);
    return true;
  }

  function hookUi() {
    if (closeBtn) closeBtn.addEventListener("click", closePanel);
    if (allToggle) allToggle.addEventListener("click", function () {
      setAllOpen(!allOpen);
    });
    if (allRecolher) allRecolher.addEventListener("click", function () {
      setAllOpen(false);
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && openId) {
        e.stopPropagation();
        closePanel();
      }
    }, true);
    window.addEventListener("resize", function () {
      if (openId) applyPad();
    });
    hookPad();
  }

  function boot() {
    hookUi();
    function wait() {
      if (hookMap()) {
        window.__FOZ_HISTORICO__ = {
          open: openPanel,
          close: closePanel,
          year: function (y) { if (y) selectYear(y); return yearSel; },
          id: function () { return openId; },
          hit: hitBuilding,
        };
        return;
      }
      setTimeout(wait, 80);
    }
    wait();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
