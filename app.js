

const $ = (s) => document.querySelector(s);
const NF = new Intl.NumberFormat('es-DO');
const fmt = (n) => NF.format(Math.round(Number(n) || 0));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));
const sinEmoji = (s) => String(s ?? '').replace(/^[\p{Extended_Pictographic}\uFE0F\u200D\s]+/u, '').trim();
const nivelBusqueda = (heat) => Math.max(0, Math.min(5, Math.ceil((Number(heat) || 0) / 20)));
const fecha = (ts) => new Date(ts).toLocaleDateString('es-DO', { day: 'numeric', month: 'short' });
const hora = (ts) => new Date(ts).toLocaleTimeString('es-DO', { hour: '2-digit', minute: '2-digit' });

let D = null;
let SIM = D?.moneda?.simbolo || '$';
const dinero = (n) => `${SIM} ${fmt(n)}`;
let viewer = null;
let timerEvento = null;

const CLIENT_ID = '1583259106507231346';
const REDIRECT = location.origin + location.pathname;
const OAUTH = 'https://discord.com/oauth2/authorize'
  + `?client_id=${CLIENT_ID}&response_type=token`
  + `&redirect_uri=${encodeURIComponent(REDIRECT)}&scope=identify`;

const DESC_EVENTO = {
  'Fiebre de oro': 'Los trabajos pagan más mientras dure el evento.',
  'Ola de crimen': 'Los atracos dan más botín, pero la búsqueda sube más rápido.',
  'Tregua policial': 'La búsqueda sube la mitad durante la tregua.',
  'Feria negra': 'Descuento en toda la tienda de la ciudad.',
  'Noche de suerte': 'Los premios de los minijuegos pagan más.',
};

// ---------------------------------------------------------------- sesión Discord
function tokenGuardado() {
  const hash = new URLSearchParams(location.hash.slice(1));
  const token = hash.get('access_token');
  if (token) {
    localStorage.setItem('discord_token', token);
    localStorage.setItem('discord_exp', String(Date.now() + (Number(hash.get('expires_in')) || 0) * 1000));
    history.replaceState(null, '', location.pathname + location.search);
    return token;
  }
  const t = localStorage.getItem('discord_token');
  const exp = Number(localStorage.getItem('discord_exp') || 0);
  return t && (!exp || Date.now() < exp) ? t : null;
}

async function cargarDiscord() {
  const token = tokenGuardado();
  if (!token) return null;
  try {
    const res = await fetch('https://discord.com/api/v10/users/@me', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) { localStorage.removeItem('discord_token'); return null; }
    return await res.json();
  } catch {
    return null;
  }
}

function avatarDefecto(id) {
  try { return `https://cdn.discordapp.com/embed/avatars/${Number((BigInt(id) >> 22n) % 6n)}.png`; }
  catch { return ''; }
}

function avatarUrl(u) {
  if (u.avatar) {
    const ext = u.avatar.startsWith('a_') ? 'gif' : 'png';
    return `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.${ext}?size=128`;
  }
  return avatarDefecto(u.id);
}

function renderSesion() {
  const slot = $('#sesion');
  if (!viewer) {
    slot.innerHTML = `<a class="entrar" href="${OAUTH}">Entrar con Discord</a>`;
    return;
  }
  const enTop = (D.top || []).find((x) => String(x.id) === String(viewer.id));
  const foto = enTop?.avatar || avatarUrl(viewer);
  slot.innerHTML = `<div class="cuenta">
      <img src="${esc(foto)}" alt="">
      <span>${esc(viewer.global_name || viewer.username)}</span>
      <button type="button">Salir</button>
    </div>`;
  slot.querySelector('button').addEventListener('click', () => {
    localStorage.removeItem('discord_token');
    viewer = null;
    renderSesion();
    renderRanking();
  });
}

// ---------------------------------------------------------------- cifras
function renderDatos() {
  const r = D.resumen;
  $('#dato-jugadores').textContent = fmt(r.jugadores);
  $('#dato-dinero').textContent = dinero(r.dineroTotal);
  $('#dato-miembros').textContent = fmt(D.servidor.miembros);
  $('#dato-boosts').textContent = fmt(D.servidor.boosts);
  $('#actualizado').textContent = `Actualizado ${fecha(D.actualizado)}, ${hora(D.actualizado)}`;
}

// ---------------------------------------------------------------- ranking
function renderRanking() {
  const lista = D.top || [];
  const max = Math.max(1, ...lista.map((x) => x.total));
  $('#ranking-lista').innerHTML = lista.length ? lista.map((x, i) => {
    const yo = viewer && String(x.id) === String(viewer.id);
    const nombre = yo ? (viewer.global_name || viewer.username) : x.alias;
    return `<li class="fila${yo ? ' yo' : ''}">
      <span class="puesto">${String(i + 1).padStart(2, '0')}</span>
      <img class="avatar" src="${esc(x.avatar || avatarDefecto(x.id))}" alt="">
      <div class="quien">
        <div class="nombre">
          <strong>${esc(nombre)}</strong>
          <small>Nivel ${esc(x.nivel)}</small>
          ${yo ? '<em>tú</em>' : ''}
        </div>
        <div class="medida"><i data-ancho="${Math.round((x.total / max) * 100)}"></i></div>
      </div>
      <span class="importe">${dinero(x.total)}</span>
    </li>`;
  }).join('') : '<li class="vacio">Todavía no hay ciudadanos registrados.</li>';

  requestAnimationFrame(() => {
    document.querySelectorAll('.medida i').forEach((el) => { el.style.width = `${el.dataset.ancho}%`; });
  });
}

// ---------------------------------------------------------------- economía
function renderEconomia() {
  const r = D.resumen;
  const partes = [
    { nombre: 'Efectivo', valor: r.efectivo, color: 'var(--musgo)' },
    { nombre: 'Banco', valor: r.banco, color: 'var(--acero)' },
    { nombre: 'Sucio', valor: r.sucio, color: 'var(--sello)' },
  ];
  const base = Math.max(1, partes.reduce((a, p) => a + (Number(p.valor) || 0), 0));
  const pct = (v) => Math.round((Number(v) || 0) / base * 100);

  $('#total').textContent = dinero(r.dineroTotal);
  $('#stack').innerHTML = partes
    .map((p) => `<i style="width:${(pct(p.valor)).toFixed(2)}%;background:${p.color}"></i>`).join('');
  $('#leyenda').innerHTML = partes.map((p) => `
    <li style="--c:${p.color}">
      <span class="etq"><i></i>${p.nombre}</span>
      <b class="cifra">${dinero(p.valor)}</b>
      <span class="pct">${pct(p.valor)}% del total</span>
    </li>`).join('');
}

// ---------------------------------------------------------------- mapa
function renderMapa() {
  const m = D.mapa || { distritos: [], facciones: [], control: [] };
  const fac = new Map((m.facciones || []).map((f) => [f.clave, f]));
  const ctrl = new Map((m.control || []).map((c) => [c.clave, c]));
  const nota = $('#mapa-nota');
  if (nota) nota.textContent = `TESORO ${dinero(D.tesoro || 0)} · ${D.anuncios || 0} ANUNCIOS`;

  const grid = $('#mapa-grid');
  if (grid) {
    const zonas = (m.distritos || []).map((d, i) => {
      const c = ctrl.get(d.clave) || { control: 'Neutral', puntos: {} };
      const total = Math.max(1, Object.values(c.puntos || {}).reduce((a, b) => a + b, 0));
      const control = c.control === 'Neutral'
        ? { nombre: 'Neutral', emoji: '⚪', color: '#9e9e9e' }
        : fac.get(c.control) || { nombre: c.control, emoji: '🏴', color: '#9e9e9e' };
      const barras = (m.facciones || []).map((f) => {
        const v = c.puntos?.[f.clave] || 0;
        return `<div class="fila-faccion"><span>${f.emoji}</span><i style="width:${(v / total) * 100}%;background:${f.color}"></i><b>${v}</b></div>`;
      }).join('');
      return `<article class="zona zona-${i}" style="--c:${control.color};--t:${control.color}22">
        <div class="zona-top"><span class="zona-emoji">${d.emoji}</span><strong>${d.nombre}</strong></div>
        <div class="zona-control">${control.emoji} ${control.nombre}</div>
        <div class="zona-barras">${barras}</div>
      </article>`;
    }).join('');

    grid.innerHTML = `<div class="mapa-plano">
      <div class="calle calle-h"></div>
      <div class="calle calle-v"></div>
      <div class="rotonda">✦</div>
      ${zonas}
      <span class="brujula">N</span>
      <span class="mapa-rio"></span>
      <span class="mapa-parque"></span>
    </div>`;
  }

  const totales = $('#mapa-totales');
  if (totales) {
    totales.innerHTML = (m.facciones || []).map((f) => {
      const v = (m.control || []).reduce((s, c) => s + (c.puntos?.[f.clave] || 0), 0);
      return `<div class="chip-faccion" style="--c:${f.color}"><span>${f.emoji} ${f.nombre}</span><b>${v}</b></div>`;
    }).join('');
  }
}

// ---------------------------------------------------------------- buscados
function renderBuscados() {
  const lista = D.buscados || [];
  $('#lista-buscados').innerHTML = lista.length ? lista.map((x) => {
    const n = nivelBusqueda(x.heat);
    const niveles = [1, 2, 3, 4, 5].map((k) => `<i class="${k <= n ? 'on' : ''}"></i>`).join('');
    return `<li class="buscado">
      <strong>${esc(x.alias)}</strong>
      <span class="niveles" role="img" aria-label="Nivel ${n} de 5">${niveles}</span>
    </li>`;
  }).join('') : '<li class="vacio">Nadie está en la lista de búsqueda.</li>';
}

// ---------------------------------------------------------------- evento
function renderEvento() {
  const ev = D.evento;
  clearInterval(timerEvento);
  if (!ev) {
    $('#evento-nombre').textContent = 'Sin eventos activos';
    $('#evento-detalle').textContent = 'La ciudad está en calma.';
    $('#evento-reloj').hidden = true;
    return;
  }
  $('#evento-reloj').hidden = false;
  $('#evento-nombre').textContent = sinEmoji(ev.nombre);
  $('#evento-detalle').textContent = DESC_EVENTO[ev.nombre] || 'Evento activo en la ciudad.';

  const tick = () => {
    const s = Math.max(0, Math.floor((ev.hasta - Date.now()) / 1000));
    if (!s) {
      $('#evento-tiempo').textContent = 'Finalizado';
      clearInterval(timerEvento);
      setTimeout(async () => {
        try {
          D = await cargarDatos();
          renderEvento();
          renderMovimientos();
        } catch { /* sin red */ }
      }, 5000);
      return;
    }
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    $('#evento-tiempo').textContent = h ? `${h} h ${m} min` : `${m} min ${s % 60} s`;
  };
  tick();
  timerEvento = setInterval(tick, 1000);
}

// ---------------------------------------------------------------- mercado
function renderCatalogo(tab = 'armas') {
  const items = D.catalogo[tab] || [];
  $('#catalogo-grid').innerHTML = items.length ? items.map((x) => `
    <article class="item">
      ${x.icono ? `<img src="${esc(x.icono)}" alt="">` : '<span class="ph"></span>'}
      <div>
        <strong>${esc(x.nombre)}</strong>
        ${x.desc ? `<small>${esc(x.desc)}</small>` : ''}
      </div>
      <span class="precio">${dinero(x.precio)}</span>
    </article>`).join('') : '<p class="vacio">Sin artículos en esta categoría.</p>';
}

function conectarTabs() {
  document.querySelectorAll('#tabs button').forEach((b) => {
    b.addEventListener('click', () => {
      document.querySelectorAll('#tabs button').forEach((x) => {
        const activo = x === b;
        x.classList.toggle('activo', activo);
        x.setAttribute('aria-pressed', String(activo));
      });
      renderCatalogo(b.dataset.tab);
    });
  });
}

// ---------------------------------------------------------------- la orden
function renderOrden() {
  $('#orden-lista').innerHTML = (D.jerarquia || []).map((r) => `
    <div class="rol" style="--c:${esc(r.color)}">
      <i></i><span>${esc(sinEmoji(r.nombre))}</span><b>${r.posicion}</b>
    </div>`).join('');
}

// ---------------------------------------------------------------- movimientos
function renderMovimientos() {
  const lista = D.transacciones || [];
  $('#lista-movimientos').innerHTML = lista.length ? lista.map((t) => `
    <div class="mov">
      <div>
        <strong>${esc(t.alias)}</strong>
        <small>${esc(t.detalle || t.tipo)} · ${fecha(t.ts)}, ${hora(t.ts)}</small>
      </div>
      <span class="importe ${t.monto < 0 ? 'baja' : 'sube'}">${t.monto < 0 ? '−' : '+'}${dinero(Math.abs(t.monto))}</span>
    </div>`).join('') : '<p class="vacio">Todavía no hay movimientos.</p>';
}

// ---------------------------------------------------------------- inicio
const FUENTE_DATOS = 'https://gist.githubusercontent.com/Juanfaidfull/e3145cb09d84f6bce3266432e47cc6c7/raw/datos.json';
const SUPA_URL = 'https://fqbnlcxrejmyjddfslcm.supabase.co';
const SUPA_ANON = 'sb_publishable_m6g3GMDpXg6IpC0xQbCzuA_J51urExA';

async function desdeSupabase() {
  const res = await fetch(`${SUPA_URL}/rest/v1/dashboard?id=eq.1&select=datos`, {
    headers: { apikey: SUPA_ANON, Authorization: `Bearer ${SUPA_ANON}` },
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const filas = await res.json();
  if (!filas[0]?.datos) throw new Error('sin datos');
  return filas[0].datos;
}

async function cargarDatos() {
  try { return await desdeSupabase(); } catch { /* siguiente fuente */ }
  try {
    const res = await fetch(`${FUENTE_DATOS}?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch {
    return await (await fetch('datos.json', { cache: 'no-store' })).json();
  }
}

async function main() {
  D = await cargarDatos();
  SIM = D.moneda?.simbolo || SIM;
  viewer = await cargarDiscord();
  renderSesion();
  renderDatos();
  renderRanking();
  renderEconomia();
  renderMapa();
  renderBuscados();
  renderEvento();
  renderCatalogo();
  conectarTabs();
  renderOrden();
  renderMovimientos();
  initNav();
  iniciarFondo();

  // Mantiene la página al día sin recargar.
  setInterval(async () => {
    try {
      D = await cargarDatos();
      const tab = document.querySelector('#tabs button.activo')?.dataset.tab || 'armas';
      renderDatos();
      renderRanking();
      renderEconomia();
      renderMapa();
      renderBuscados();
      renderEvento();
      renderCatalogo(tab);
      renderOrden();
      renderMovimientos();
    } catch { /* sin red */ }
  }, 5 * 60 * 1000);

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}


// ---------------------------------------------------------------- navegación por pantallas
const PANELES = ['inicio', 'ranking', 'economia', 'mapa', 'buscados', 'evento', 'mercado', 'orden', 'movimientos'];
const ETIQUETAS = ['Inicio', 'Ranking', 'Economía', 'Mapa', 'Buscados', 'Evento', 'Mercado', 'La Orden', 'Movimientos'];
let actual = 0;

function moverIndicador() {
  const b = document.querySelector(`#pills button[data-i="${actual}"]`);
  const ind = document.querySelector('#pills .indicador');
  if (!b || !ind) return;
  ind.style.left = `${b.offsetLeft}px`;
  ind.style.width = `${b.offsetWidth}px`;
}

function irA(i, instante = false) {
  const N = PANELES.length;
  i = Math.max(0, Math.min(N - 1, i));
  actual = i;
  const st = $('#stage');
  const paneles = document.querySelectorAll('.panel');
  if (instante) paneles.forEach((p) => { p.style.transition = 'none'; });
  st.style.setProperty('--a', i);
  if (instante) {
    void st.offsetWidth;
    paneles.forEach((p) => { p.style.transition = ''; });
  }

  document.querySelectorAll('.panel').forEach((p, k) => {
    p.classList.toggle('activo', k === i);
    p.setAttribute('aria-hidden', String(k !== i));
  });
  document.querySelectorAll('#pills button').forEach((b, k) => {
    b.classList.toggle('activo', k === i);
    b.setAttribute('aria-current', k === i ? 'page' : 'false');
  });
  $('#flecha-ant').disabled = i === 0;
  $('#flecha-sig').disabled = i === N - 1;
  moverIndicador();
  if (location.hash !== '#' + PANELES[i]) history.replaceState(null, '', '#' + PANELES[i]);
}

function iniciarFondo() {
  const v = document.getElementById('fondo-video');
  if (!v) return;
  v.loop = true;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) v.pause();
  else v.play().catch(() => {});
}

function initNav() {
  const N = PANELES.length;
  document.querySelectorAll('.panel').forEach((p, k) => { p.style.setProperty('--k', k); });
  $('#pills').innerHTML = '<span class="indicador"></span>' + ETIQUETAS
    .map((e, i) => `<button type="button" data-i="${i}">${e}</button>`).join('');

  $('#pills').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) irA(Number(b.dataset.i));
  });
  $('#flecha-ant').addEventListener('click', () => irA(actual - 1));
  $('#flecha-sig').addEventListener('click', () => irA(actual + 1));
  document.querySelectorAll('[data-ir]').forEach((a) => a.addEventListener('click', (e) => {
    e.preventDefault();
    irA(Number(a.dataset.ir));
  }));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') irA(actual + 1);
    if (e.key === 'ArrowLeft') irA(actual - 1);
  });

  let x0 = null;
  const st = $('#stage');
  st.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  st.addEventListener('touchend', (e) => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0;
    x0 = null;
    if (Math.abs(dx) > 60) irA(actual + (dx < 0 ? 1 : -1));
  });
  window.addEventListener('resize', moverIndicador);
  window.addEventListener('hashchange', () => {
    const k = PANELES.indexOf(location.hash.slice(1));
    if (k >= 0 && k !== actual) irA(k);
  });

  const inicial = PANELES.indexOf(location.hash.slice(1));
  irA(inicial >= 0 ? inicial : 0, true);
}

main().catch((e) => {
  console.error(e);
  document.body.insertAdjacentHTML('afterbegin',
    '<p style="padding:20px">No se pudo cargar el registro.</p>');
});
