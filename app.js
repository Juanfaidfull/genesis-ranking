
// =====================================================================
// CONFIGURACIÓN EDITABLE · GÉNESIS CITY
// Todo lo que se puede cambiar sin tocar el resto del código está aquí.
// Contrato completo para conectar Discord: CONFIGURACION_GENESIS.md
// =====================================================================
const CONFIG = {
  servidor: {
    nombre: 'Genesis City',
    guildId: '1583265400034955317',
  },
  discord: {
    // ID de la aplicación de Discord (OAuth2, scope "identify").
    clientId: '1583259106507231346',
  },
  api: {
    // URL que devuelve la lista de miembros en JSON (ver contrato en el .md).
    // Vacía = se usan los miembros de muestra (MIEMBROS_MUESTRA).
    miembros: '',
    // Cada cuánto se vuelve a pedir la lista (segundos). Solo si "miembros" tiene URL.
    refrescoSegundos: 60,
    // Tiempo máximo de espera de la API antes de usar la muestra.
    tiempoLimiteMs: 6000,
  },
  mapa: {
    // Máximo de fotos visibles por distrito (los de más puntos primero).
    maxAvataresPorZona: 40,
    // Altura de los edificios por tipo de distrito (fracción del radio del planeta).
    alturas: {
      neon: [0.06, 0.17],
      puerto: [0.02, 0.07],
      colinas: [0.02, 0.05],
      bajos: [0.045, 0.12],
    },
    // Río: puntos [longitud, latitud]. Va por la calle entre distritos.
    rio: [[-14, 84], [-11, 58], [-9, 30], [-12, 6], [-10, -18], [-12, -44], [-14, -70], [-13, -88]],
    // Parque dentro de Las Colinas.
    parque: { lon: 40, lat: -38, r: 7 },
    // Radio (grados) de la rotonda en el centro de la avenida.
    rotondaR: 8,
  },
  // Facciones: "id" se usa en los miembros. "puntosPorMiembro" = cuántos puntos
  // suma cada persona de esa facción dentro de su distrito.
  facciones: [
    { id: 'orden', nombre: 'La Orden', color: '#ffd700', roleId: '', puntosPorMiembro: 3 },
    { id: 'policia', nombre: 'Policía', color: '#1e90ff', roleId: '', puntosPorMiembro: 3 },
    { id: 'sindicato', nombre: 'Sindicato', color: '#8a2be2', roleId: '', puntosPorMiembro: 2 },
    { id: 'hackers', nombre: 'Hackers', color: '#39ff14', roleId: '', puntosPorMiembro: 2 },
    { id: 'cartel', nombre: 'Cartel', color: '#ff3131', roleId: '', puntosPorMiembro: 3 },
    { id: 'ciudad', nombre: 'Ciudadanos', color: '#9e9e9e', roleId: '', puntosPorMiembro: 1 },
  ],
  // Distritos: "zona" = [longitud mín, longitud máx, latitud mín, latitud máx].
  // Los 4 cuadrantes van separados por calles (0 y 16 grados de margen).
  distritos: [
    { id: 'neon', nombre: 'Distrito Neón', zona: [16, 66, 16, 62], tipo: 'neon', roleId: '' },
    { id: 'viejo', nombre: 'Puerto Viejo', zona: [-66, -16, 16, 62], tipo: 'puerto', roleId: '' },
    { id: 'colinas', nombre: 'Las Colinas', zona: [16, 66, -62, -16], tipo: 'colinas', roleId: '' },
    { id: 'bajos', nombre: 'Bajos Fondos', zona: [-66, -16, -62, -16], tipo: 'bajos', roleId: '' },
  ],
};

// Miembros de muestra (se usan si no hay API). Formato igual al contrato de la API.
// id: ID de Discord · avatar: URL o null (si es null se usa el avatar por defecto de Discord)
// faccion y distrito: deben coincidir con los "id" de CONFIG. puntos: opcional (si es null, usa puntosPorMiembro).
const MIEMBROS_MUESTRA = [];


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

const CLIENT_ID = CONFIG.discord.clientId;
const REDIRECT = location.origin + location.pathname.replace(/index\.html$/, '').replace(/\/?$/, '/');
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
    sessionStorage.setItem('discord_token', token);
    sessionStorage.setItem('discord_exp', String(Date.now() + (Number(hash.get('expires_in')) || 0) * 1000));
    history.replaceState(null, '', location.pathname + location.search);
    return token;
  }
  const t = sessionStorage.getItem('discord_token');
  const exp = Number(sessionStorage.getItem('discord_exp') || 0);
  return t && (!exp || Date.now() < exp) ? t : null;
}

async function cargarDiscord() {
  const token = tokenGuardado();
  if (!token) return null;
  try {
    const res = await fetch('https://discord.com/api/v10/users/@me', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) { sessionStorage.removeItem('discord_token'); return null; }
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
    sessionStorage.removeItem('discord_token');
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
      <img class="avatar" src="${esc(x.avatar || avatarDefecto(x.id))}" alt="${esc(x.alias)}">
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
    headers: { apikey: SUPA_ANON, Authorization: `Bearer ${SUPA_ANON}` }, cache: 'no-store',
  });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const filas = await res.json();
  if (!filas[0]?.datos) throw new Error('sin datos');
  return filas[0].datos;
}
async function cargarDatos() {
  try { return await desdeSupabase(); } catch { /* siguiente */ }
  try {
    const res = await fetch(`${FUENTE_DATOS}?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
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
  renderBuscados();
  renderEvento();
  renderCatalogo();
  conectarTabs();
  renderOrden();
  renderMovimientos();
  iniciarGlobo();
  initNav();
  iniciarFondo();
}



// ---------------------------------------------------------------- ciudad en el globo 3D
// Usa CONFIG (arriba). Los miembros llegan de la API o de MIEMBROS_MUESTRA.
const FACCIONES = CONFIG.facciones;
const DISTRITOS = CONFIG.distritos.map((d) => ({ ...d, puntos: {}, conteo: {}, total: 0 }));
const RIO = CONFIG.mapa.rio;
const PARQUE = CONFIG.mapa.parque;
const ROTONDA_R = CONFIG.mapa.rotondaR;
const ALTURA = CONFIG.mapa.alturas;
const NEON = ['#ff4fd8', '#4fe3ff', '#ffd24f', '#b388ff'];

const COLOR_FACCION = Object.fromEntries(FACCIONES.map((f) => [f.id, f.color]));
const colorDe = (id) => COLOR_FACCION[id] || '#5b6780';
function controlador(d) {
  const e = Object.entries(d.puntos || {});
  if (!e.length) return null;
  const max = Math.max(...e.map((x) => x[1]));
  if (max <= 0) return null;
  const ganan = e.filter((x) => x[1] === max);
  return ganan.length === 1 ? ganan[0][0] : null;
}
const poderDe = (fid) => DISTRITOS.reduce((a, d) => a + ((d.puntos || {})[fid] || 0), 0);

// ---------- matemáticas
const GRAD = Math.PI / 180;
const vec = (lon, lat) => {
  const l = lon * GRAD, p = lat * GRAD;
  return [Math.cos(p) * Math.sin(l), Math.sin(p), Math.cos(p) * Math.cos(l)];
};
const vSub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const vAdd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const vEsc = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const vDot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vCruz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const vUnit = (a) => { const n = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
const vLerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const LUZ = vUnit([-0.45, 0.6, 0.7]);

function qmul(a, b) {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}
function qnorm(a) { const n = Math.hypot(a[0], a[1], a[2], a[3]) || 1; return a.map((v) => v / n); }
function qeje(x, y, z, ang) { const s = Math.sin(ang / 2); return [x * s, y * s, z * s, Math.cos(ang / 2)]; }
function qslerp(a, b, t) {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  let bb = b;
  if (d < 0) { d = -d; bb = b.map((v) => -v); }
  if (d > 0.9995) return qnorm(a.map((v, i) => v + t * (bb[i] - v)));
  const th = Math.acos(d), s = Math.sin(th);
  const wa = Math.sin((1 - t) * th) / s, wb = Math.sin(t * th) / s;
  return a.map((v, i) => wa * v + wb * bb[i]);
}
function qmat(r) {
  const [x, y, z, w] = r;
  return [
    1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
    2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
    2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y),
  ];
}
function mv(m, v) {
  return [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
}
function mtv(m, v) {
  return [m[0] * v[0] + m[3] * v[1] + m[6] * v[2], m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]];
}
function fromTo(u, v) {
  const d = vDot(u, v);
  if (d > 0.99999) return [0, 0, 0, 1];
  if (d < -0.99999) return [1, 0, 0, 0];
  const c = vCruz(u, v);
  return qnorm([c[0], c[1], c[2], 1 + d]);
}
function tono(hex, f, blanco = 0, alpha = 1) {
  const n = parseInt(hex.slice(1), 16);
  const canal = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const m = (c) => Math.round(Math.max(0, Math.min(255, c * f + 255 * blanco)));
  return `rgba(${m(canal[0])},${m(canal[1])},${m(canal[2])},${alpha})`;
}
let semilla = 20261218;
const azar = () => { semilla = (semilla * 16807) % 2147483647; return (semilla - 1) / 2147483646; };

// ---------- geometría
function lineaGeo(lo0, la0, lo1, la1, n) {
  const out = [];
  for (let k = 0; k <= n; k++) { const t = k / n; out.push(vec(lo0 + (lo1 - lo0) * t, la0 + (la1 - la0) * t)); }
  return out;
}
function circuloV(lon, lat, rad, n) {
  const c = vec(lon, lat);
  const u = vUnit(vCruz(c, Math.abs(c[1]) < 0.99 ? [0, 1, 0] : [1, 0, 0]));
  const v = vCruz(c, u);
  const out = [];
  for (let k = 0; k <= n; k++) {
    const th = (k / n) * Math.PI * 2;
    const p = vAdd(vEsc(c, Math.cos(rad)), vEsc(vAdd(vEsc(u, Math.cos(th)), vEsc(v, Math.sin(th))), Math.sin(rad)));
    out.push(vUnit(p));
  }
  return out;
}
function lonRio(lat) {
  for (let i = 0; i < RIO.length - 1; i++) {
    const [a0, b0] = RIO[i], [a1, b1] = RIO[i + 1];
    if ((lat - b0) * (lat - b1) <= 0) {
      const t = (lat - b0) / ((b1 - b0) || 1);
      return a0 + (a1 - a0) * t;
    }
  }
  return RIO[0][0];
}
const PARQUE_C = vec(PARQUE.lon, PARQUE.lat);
const enParque = (lon, lat) => vDot(vec(lon, lat), PARQUE_C) > Math.cos((PARQUE.r + 2.5) * GRAD);
const cercaRio = (lon, lat) => Math.abs(lon - lonRio(lat)) < 4.5;

function crearEdificio(la0, la1, lt0, lt1, h, color, tipo, zona) {
  const base = [[la0, lt0], [la1, lt0], [la1, lt1], [la0, lt1]].map(([a, b]) => vec(a, b));
  const top = base.map((p) => vEsc(p, 1 + h));
  const c = vUnit(base.reduce((s, p) => vAdd(s, p), [0, 0, 0]));
  const normales = base.map((a, k) => {
    const b = base[(k + 1) % 4];
    const mid = vUnit(vAdd(a, b));
    let n = vUnit(vCruz(vSub(b, a), mid));
    if (vDot(n, mid) < 0) n = n.map((x) => -x);
    return n;
  });
  return {
    base, top, c, normales, h, color, tipo, zona,
    brillo: 0.78 + azar() * 0.34,
    neon: tipo === 'neon' && azar() < 0.6,
    neonColor: NEON[Math.floor(azar() * NEON.length)],
    fase: azar() * 6.28,
    arbol: tipo === 'colinas' && azar() < 0.55,
    humo: tipo === 'bajos' && azar() < 0.3,
  };
}

const ZONAS = [], EDIFICIOS = [], CALLES = [], ARBOLES = [], CENTRO = {}, SLOTS = {};
const AVENIDA_NS = lineaGeo(0, -88, 0, 88, 80);
const AVENIDA_EO = lineaGeo(-88, 0, 88, 0, 80);
const RIO_V = [];
for (let i = 0; i < RIO.length - 1; i++) RIO_V.push(...lineaGeo(RIO[i][0], RIO[i][1], RIO[i + 1][0], RIO[i + 1][1], 12));
const ROT_V = circuloV(0, 0, ROTONDA_R * GRAD, 110);
const PARQUE_V = circuloV(PARQUE.lon, PARQUE.lat, PARQUE.r * GRAD, 56);
const REJILLA = [];
for (let lo = -180; lo < 180; lo += 15) { const pts = []; for (let la = -90; la <= 90; la += 3) pts.push(vec(lo, la)); REJILLA.push(pts); }
for (let la = -75; la <= 75; la += 15) { const pts = []; for (let lo = -180; lo <= 180; lo += 3) pts.push(vec(lo, la)); REJILLA.push(pts); }
const ESTRELLAS = Array.from({ length: 90 }, () => ({ x: azar(), y: azar(), r: 0.4 + azar() * 1.2, f: azar() * 6.28 }));

function construirCiudad() {
  for (const d of DISTRITOS) {
    const [x0, x1, y0, y1] = d.zona;
    CENTRO[d.id] = vUnit(vec((x0 + x1) / 2, (y0 + y1) / 2));
    ZONAS.push({
      d,
      borde: [...lineaGeo(x0, y0, x1, y0, 12), ...lineaGeo(x1, y0, x1, y1, 12), ...lineaGeo(x1, y1, x0, y1, 12), ...lineaGeo(x0, y1, x0, y0, 12)],
    });
    const nx = 5, ny = 4, cw = (x1 - x0) / nx, ch = (y1 - y0) / ny, m = 1.3;
    for (let i = 1; i < nx; i++) CALLES.push(lineaGeo(x0 + i * cw, y0, x0 + i * cw, y1, 14));
    for (let j = 1; j < ny; j++) CALLES.push(lineaGeo(x0, y0 + j * ch, x1, y0 + j * ch, 14));
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < ny; j++) {
        const la0 = x0 + i * cw + m, la1 = x0 + (i + 1) * cw - m;
        const lt0 = y0 + j * ch + m, lt1 = y0 + (j + 1) * ch - m;
        const cx = (la0 + la1) / 2, cy = (lt0 + lt1) / 2;
        if (enParque(cx, cy) || cercaRio(cx, cy)) continue;
        if (azar() < 0.14) continue;
        const [hmin, hmax] = ALTURA[d.tipo] || [0.03, 0.08];
        EDIFICIOS.push(crearEdificio(la0, la1, lt0, lt1, hmin + azar() * (hmax - hmin), '#5b6780', d.tipo, d.id));
      }
    }
  }
  EDIFICIOS.push(crearEdificio(-0.9, 0.9, -0.9, 0.9, 0.2, '#e9eef6', 'monumento', 'monumento'));

  const cP = PARQUE_C;
  const uP = vUnit(vCruz(cP, Math.abs(cP[1]) < 0.99 ? [0, 1, 0] : [1, 0, 0]));
  const vP = vCruz(cP, uP);
  for (let k = 0; k < 24; k++) {
    const ang = azar() * Math.PI * 2, dist = Math.sqrt(azar()) * (PARQUE.r - 1.2) * GRAD;
    const pos = vUnit(vAdd(vEsc(cP, Math.cos(dist)), vEsc(vAdd(vEsc(uP, Math.cos(ang)), vEsc(vP, Math.sin(ang))), Math.sin(dist))));
    ARBOLES.push({ pos, fase: azar() * 6.28, tam: 0.7 + azar() * 0.6 });
  }
}

// ---------- rutas de coches y barcos
function ruta(pts) {
  const L = [0];
  for (let i = 1; i < pts.length; i++) {
    L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]));
  }
  return { p: pts, L, total: L[L.length - 1] || 1 };
}
function enRuta(r, f) {
  const s = (((f % 1) + 1) % 1) * r.total;
  let i = 0;
  while (i < r.L.length - 2 && r.L[i + 1] < s) i++;
  const t = (s - r.L[i]) / ((r.L[i + 1] - r.L[i]) || 1);
  return vUnit(vLerp(r.p[i], r.p[i + 1], Math.min(1, Math.max(0, t))));
}
let COCHES = [];
function crearCoches() {
  const rNS = ruta(AVENIDA_NS), rEO = ruta(AVENIDA_EO), rRot = ruta(ROT_V), rRio = ruta(RIO_V);
  COCHES = [
    { r: rNS, v: 0.035, f: 0.0, dir: 1, c: '#fff1c9' },
    { r: rNS, v: 0.028, f: 0.5, dir: -1, c: '#ff8fb1' },
    { r: rEO, v: 0.032, f: 0.25, dir: 1, c: '#fff1c9' },
    { r: rEO, v: 0.03, f: 0.75, dir: -1, c: '#9fd8ff' },
    { r: rRot, v: 0.07, f: 0.0, dir: 1, c: '#ffd24f' },
    { r: rRot, v: 0.07, f: 0.5, dir: 1, c: '#ffd24f' },
    { r: rRio, v: 0.012, f: 0.1, dir: 1, c: '#e9eef6', barco: true },
    { r: rRio, v: 0.009, f: 0.6, dir: -1, c: '#7ee0d0', barco: true },
    { r: rRio, v: 0.011, f: 0.35, dir: 1, c: '#f6a96a', barco: true },
  ];
  for (const z of ZONAS) COCHES.push({ r: ruta(z.borde), v: 0.02, f: azar(), dir: 1, c: '#e9eef6' });
}

// =====================================================================
// MIEMBROS, FOTOS Y PUNTOS
// =====================================================================
let MIEMBROS = [];
const IMGS = new Map();
const ZONA_CTL = {};          // distrito -> id de la facción que controla
let MARCADORES = [];          // avatares colocados sobre la esfera

// Avatar por defecto de Discord (siempre existe), usado si el miembro no tiene foto.
function urlAvatar(m) {
  if (m.avatar) return m.avatar;
  let n = 0;
  try { n = Number((BigInt(m.id) >> 22n) % 6n); } catch (e) { n = 0; }
  return `https://cdn.discordapp.com/embed/avatars/${n}.png`;
}
// Imagen de respaldo: inicial sobre el color de la facción. Nunca se rompe.
function avatarRespaldo(nombre, color) {
  const ini = String(nombre || '?').trim().charAt(0).toUpperCase().replace(/[<&>"']/g, '?') || '?';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">` +
    `<rect width="128" height="128" fill="#15192a"/><circle cx="64" cy="64" r="60" fill="${color}" fill-opacity=".28"/>` +
    `<text x="64" y="82" font-family="Arial,sans-serif" font-size="56" font-weight="700" text-anchor="middle" fill="#e9eef6">${ini}</text></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
// Devuelve una imagen lista para dibujar: la foto si cargó, si no la de respaldo.
function imagenDe(url, nombre, color) {
  const key = url + '|' + nombre + '|' + color;
  let rec = IMGS.get(key);
  if (!rec) {
    const fb = new Image();
    fb.src = avatarRespaldo(nombre, color);
    const im = new Image();
    im.src = url;
    rec = { img: im, fb };
    IMGS.set(key, rec);
  }
  if (rec.img.complete && rec.img.naturalWidth > 0) return rec.img;
  return rec.fb;
}

function limpiarMiembros(lista) {
  const fac = new Set(CONFIG.facciones.map((f) => f.id));
  const dis = new Set(CONFIG.distritos.map((d) => d.id));
  return (Array.isArray(lista) ? lista : [])
    .filter((m) => m && fac.has(m.faccion) && dis.has(m.distrito))
    .map((m) => ({
      id: String(m.id ?? ''),
      nombre: String(m.nombre ?? 'Ciudadano'),
      avatar: typeof m.avatar === 'string' && m.avatar.startsWith('https://') ? m.avatar : null,
      faccion: m.faccion,
      distrito: m.distrito,
      puntos: m.puntos == null ? null : Number(m.puntos) || 0,
    }));
}
async function cargarMiembros() {
  if (D?.mapa?.miembros?.length) return limpiarMiembros(D.mapa.miembros);
  const url = CONFIG.api.miembros;
  if (!url) return limpiarMiembros(MIEMBROS_MUESTRA);
  try {
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), CONFIG.api.tiempoLimiteMs);
    const res = await fetch(url, { signal: ctrl.signal, cache: 'no-store' });
    clearTimeout(to);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const j = await res.json();
    return limpiarMiembros(Array.isArray(j) ? j : j.miembros);
  } catch (err) {
    console.warn('Miembros: se usan los de muestra.', err);
    return limpiarMiembros(MIEMBROS_MUESTRA);
  }
}

// Puntos por distrito y facción = suma de puntos de cada miembro en ese distrito.
function calcularPuntos() {
  const fac = Object.fromEntries(FACCIONES.map((f) => [f.id, f]));
  const dist = Object.fromEntries(DISTRITOS.map((d) => [d.id, d]));
  for (const d of DISTRITOS) {
    d.puntos = Object.fromEntries(FACCIONES.map((f) => [f.id, 0]));
    d.conteo = Object.fromEntries(FACCIONES.map((f) => [f.id, 0]));
    d.total = 0;
  }
  for (const m of MIEMBROS) {
    const d = dist[m.distrito], f = fac[m.faccion];
    if (!d || !f) continue;
    d.puntos[f.id] += m.puntos == null ? f.puntosPorMiembro : m.puntos;
    d.conteo[f.id] += 1;
    d.total += 1;
  }
}
const colorZona = (id) => (id === 'monumento' ? '#e9eef6' : colorDe(ZONA_CTL[id]));

// Un punto de cada zona para cada miembro: posiciones sobre los techos de los edificios.
function calcularSlots() {
  for (const d of DISTRITOS) {
    const es = EDIFICIOS.filter((e) => e.zona === d.id);
    SLOTS[d.id] = es.length ? es.map((e) => vEsc(e.c, 1 + e.h + 0.035)) : [vEsc(CENTRO[d.id], 1.04)];
  }
}
function desplazar(s, k, ring) {
  const u = vUnit(vCruz(s, Math.abs(s[1]) < 0.99 ? [0, 1, 0] : [1, 0, 0]));
  const v = vCruz(s, u);
  const ang = k * 2.399963;
  const rad = 0.018 + 0.02 * ring;
  return vUnit(vAdd(s, vAdd(vEsc(u, rad * Math.cos(ang)), vEsc(v, rad * Math.sin(ang)))));
}
function calcularMarcadores() {
  MARCADORES = [];
  for (const d of DISTRITOS) {
    const fac = Object.fromEntries(FACCIONES.map((f) => [f.id, f]));
    const lista = MIEMBROS
      .filter((m) => m.distrito === d.id && fac[m.faccion])
      .map((m) => ({ m, p: m.puntos == null ? fac[m.faccion].puntosPorMiembro : m.puntos }))
      .sort((a, b) => b.p - a.p)
      .slice(0, CONFIG.mapa.maxAvataresPorZona);
    const slots = SLOTS[d.id] || [CENTRO[d.id]];
    lista.forEach((x, k) => {
      const s = slots[k % slots.length];
      const ring = Math.floor(k / slots.length);
      MARCADORES.push({
        pos: desplazar(s, k, ring),
        img: urlAvatar(x.m),
        nombre: x.m.nombre,
        color: colorDe(x.m.faccion),
        p: x.p,
        fase: (k * 1.7) % 6.28,
      });
    });
  }
}
function aplicarDatos() {
  calcularPuntos();
  for (const d of DISTRITOS) ZONA_CTL[d.id] = controlador(d);
  calcularSlots();
  calcularMarcadores();
  renderMapaUI();
}

// =====================================================================
// VISTA
// =====================================================================
const T0 = performance.now();
let canvasG = null, ctxG = null, cajaG = null;
let W = 0, H = 0, dpr = 1, RG = 100, M = [1, 0, 0, 0, 1, 0, 0, 0, 1];
let q = [0, 0, 0, 1], zoom = 1, foco = null, anim = null;
let zIni = 1, dIni = 1, movG = 0, ultimoGesto = 0;
const ptrsG = new Map();
const reducirG = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const proy = (p) => { const v = mv(M, p); return [W / 2 + RG * v[0], H / 2 - RG * v[1]]; };
function trazaV(pts) {
  let abierto = false;
  for (const p of pts) {
    const v = mv(M, p);
    if (v[2] > 0) {
      const X = W / 2 + RG * v[0], Y = H / 2 - RG * v[1];
      if (!abierto) { ctxG.moveTo(X, Y); abierto = true; } else ctxG.lineTo(X, Y);
    } else {
      abierto = false;
    }
  }
}
function radio() { return Math.min(W, H) * 0.46 * zoom; }

function zonaEn(sx, sy) {
  const R = radio();
  const x = (sx - W / 2) / R, y = -(sy - H / 2) / R;
  const r2 = x * x + y * y;
  if (r2 > 1) return null;
  const w = mtv(M, [x, y, Math.sqrt(1 - r2)]);
  const lon = Math.atan2(w[0], w[2]) / GRAD;
  const lat = Math.asin(Math.max(-1, Math.min(1, w[1]))) / GRAD;
  return DISTRITOS.find((d) => lon >= d.zona[0] && lon <= d.zona[1] && lat >= d.zona[2] && lat <= d.zona[3]) || null;
}
function marcarCards() {
  document.querySelectorAll('.dcard').forEach((c) => c.classList.toggle('activa', c.dataset.id === foco));
}
function enfocar(id) {
  const d = DISTRITOS.find((x) => x.id === id);
  if (!d) return;
  anim = { q0: q.slice(), q1: qmul(fromTo(CENTRO[id], [0, 0, 1]), q), z0: zoom, z1: 1.9, t0: performance.now(), dur: 950 };
  foco = id;
  ultimoGesto = performance.now();
  marcarCards();
}
function vistaGeneral() {
  anim = { q0: q.slice(), q1: [0, 0, 0, 1], z0: zoom, z1: 1, t0: performance.now(), dur: 950 };
  foco = null;
  marcarCards();
}

// ---------- dibujo
function dibujarFondo(t, cx, cy) {
  for (const s of ESTRELLAS) {
    ctxG.globalAlpha = 0.22 + 0.4 * (0.5 + 0.5 * Math.sin(t * 1.7 + s.f));
    ctxG.fillStyle = '#e9eef6';
    ctxG.beginPath();
    ctxG.arc(s.x * W, s.y * H, s.r, 0, Math.PI * 2);
    ctxG.fill();
  }
  ctxG.globalAlpha = 1;
  const at = ctxG.createRadialGradient(cx, cy, RG * 0.98, cx, cy, RG * 1.24);
  at.addColorStop(0, `rgba(126,224,208,${0.16 + 0.05 * Math.sin(t * 1.3)})`);
  at.addColorStop(1, 'rgba(126,224,208,0)');
  ctxG.fillStyle = at;
  ctxG.beginPath();
  ctxG.arc(cx, cy, RG * 1.24, 0, Math.PI * 2);
  ctxG.fill();
}

function dibujarEdificio(e, t) {
  const col = e.zona === 'monumento' ? '#e9eef6' : colorZona(e.zona);
  for (let k = 0; k < 4; k++) {
    const nv = mv(M, e.normales[k]);
    if (nv[2] <= 0) continue;
    const lum = 0.35 + 0.65 * Math.max(0, vDot(nv, LUZ));
    const b1 = proy(e.base[k]), b2 = proy(e.base[(k + 1) % 4]);
    const t2 = proy(e.top[(k + 1) % 4]), t1 = proy(e.top[k]);
    ctxG.beginPath();
    ctxG.moveTo(b1[0], b1[1]); ctxG.lineTo(b2[0], b2[1]); ctxG.lineTo(t2[0], t2[1]); ctxG.lineTo(t1[0], t1[1]);
    ctxG.closePath();
    ctxG.fillStyle = tono(col, 0.4 * lum * e.brillo);
    ctxG.fill();
    ctxG.strokeStyle = 'rgba(5,7,13,0.6)';
    ctxG.lineWidth = 0.8;
    ctxG.stroke();
  }
  const vc = mv(M, e.c);
  if (vc[2] <= 0) return;
  const tp = e.top.map(proy);
  ctxG.beginPath();
  ctxG.moveTo(tp[0][0], tp[0][1]);
  for (let k = 1; k < 4; k++) ctxG.lineTo(tp[k][0], tp[k][1]);
  ctxG.closePath();
  ctxG.fillStyle = tono(col, 1.05 * e.brillo, 0.14);
  ctxG.fill();
  ctxG.strokeStyle = 'rgba(5,7,13,0.5)';
  ctxG.stroke();

  if (e.neon) {
    const on = Math.sin(t * 0.9 + e.fase * 2) > -0.9;
    const pulso = 0.6 + 0.4 * Math.sin(t * 5 + e.fase);
    ctxG.lineCap = 'round';
    ctxG.strokeStyle = e.neonColor;
    if (on) {
      ctxG.globalAlpha = 0.22 * pulso;
      ctxG.lineWidth = Math.max(4, RG * 0.035);
      ctxG.beginPath();
      ctxG.moveTo(tp[0][0], tp[0][1]); ctxG.lineTo(tp[1][0], tp[1][1]);
      ctxG.stroke();
    }
    ctxG.globalAlpha = on ? pulso : 0.12;
    ctxG.lineWidth = Math.max(1.5, RG * 0.012);
    ctxG.beginPath();
    ctxG.moveTo(tp[0][0], tp[0][1]); ctxG.lineTo(tp[1][0], tp[1][1]);
    ctxG.stroke();
    ctxG.globalAlpha = 1;
  }
  if (e.arbol) {
    const c = proy(vEsc(e.c, 1 + e.h + 0.004));
    ctxG.fillStyle = '#2f9a5e';
    ctxG.beginPath();
    ctxG.arc(c[0] + Math.sin(t * 1.6 + e.fase) * RG * 0.002, c[1], RG * 0.011, 0, Math.PI * 2);
    ctxG.fill();
  }
  if (e.humo) {
    for (let k = 0; k < 3; k++) {
      const age = (t * 0.3 + e.fase / 6.28 + k / 3) % 1;
      const p = vEsc(e.c, 1 + e.h + 0.01 + age * 0.14);
      if (mv(M, p)[2] <= 0) continue;
      const s = proy(p);
      ctxG.fillStyle = `rgba(190,200,215,${(1 - age) * 0.28})`;
      ctxG.beginPath();
      ctxG.arc(s[0] + Math.sin(age * 6 + e.fase) * RG * 0.01, s[1], RG * (0.008 + 0.026 * age), 0, Math.PI * 2);
      ctxG.fill();
    }
  }
}

// Fotos de perfil de los miembros, sobre los techos de su distrito.
function dibujarMiembros(t) {
  if (!MARCADORES.length) return;
  const maxP = Math.max(1, ...MARCADORES.map((x) => x.p));
  for (const mk of MARCADORES) {
    const v = mv(M, mk.pos);
    if (v[2] <= 0.02) continue;
    const bob = Math.sin(t * 1.4 + mk.fase) * RG * 0.008;
    const X = W / 2 + RG * v[0], Y = H / 2 - RG * v[1] + bob;
    const r = RG * (0.024 + 0.012 * (mk.p / maxP));
    ctxG.beginPath();
    ctxG.arc(X, Y, r + 2, 0, Math.PI * 2);
    ctxG.fillStyle = 'rgba(5,7,13,0.7)';
    ctxG.fill();
    ctxG.strokeStyle = mk.color;
    ctxG.lineWidth = 2;
    ctxG.stroke();
    const img = imagenDe(mk.img, mk.nombre, mk.color);
    ctxG.save();
    ctxG.beginPath();
    ctxG.arc(X, Y, r, 0, Math.PI * 2);
    ctxG.clip();
    if (img.complete && img.naturalWidth > 0) {
      ctxG.drawImage(img, X - r, Y - r, r * 2, r * 2);
    } else {
      ctxG.fillStyle = mk.color;
      ctxG.fillRect(X - r, Y - r, r * 2, r * 2);
    }
    ctxG.restore();
    if (zoom >= 1.5) {
      ctxG.font = '600 11px "Chakra Petch", system-ui, sans-serif';
      ctxG.textAlign = 'center';
      ctxG.textBaseline = 'top';
      ctxG.fillStyle = '#e9eef6';
      ctxG.shadowColor = 'rgba(5,7,13,0.95)';
      ctxG.shadowBlur = 6;
      ctxG.fillText(mk.nombre, X, Y + r + 4);
      ctxG.shadowBlur = 0;
    }
  }
}

function dibujarBrujula() {
  const r = Math.max(22, Math.min(W, H) * 0.06);
  const x = W - r - 18, y = H - r - 18;
  const nv = mv(M, [0, 1, 0]);
  const a = Math.atan2(-nv[1], nv[0]);
  ctxG.save();
  ctxG.beginPath();
  ctxG.arc(x, y, r, 0, Math.PI * 2);
  ctxG.fillStyle = 'rgba(10,15,26,0.78)';
  ctxG.fill();
  ctxG.strokeStyle = 'rgba(233,238,246,0.35)';
  ctxG.lineWidth = 1.5;
  ctxG.stroke();
  for (let k = 0; k < 4; k++) {
    const b = k * Math.PI / 2;
    ctxG.beginPath();
    ctxG.moveTo(x + Math.cos(b) * r * 0.72, y + Math.sin(b) * r * 0.72);
    ctxG.lineTo(x + Math.cos(b) * r * 0.9, y + Math.sin(b) * r * 0.9);
    ctxG.strokeStyle = 'rgba(233,238,246,0.45)';
    ctxG.stroke();
  }
  const dx = Math.cos(a), dy = Math.sin(a);
  ctxG.beginPath();
  ctxG.moveTo(x + dx * r * 0.62, y + dy * r * 0.62);
  ctxG.lineTo(x - dy * r * 0.18, y + dx * r * 0.18);
  ctxG.lineTo(x + dy * r * 0.18, y - dx * r * 0.18);
  ctxG.closePath();
  ctxG.fillStyle = '#ff6f8e';
  ctxG.fill();
  ctxG.beginPath();
  ctxG.moveTo(x - dx * r * 0.62, y - dy * r * 0.62);
  ctxG.lineTo(x - dy * r * 0.18, y + dx * r * 0.18);
  ctxG.lineTo(x + dy * r * 0.18, y - dx * r * 0.18);
  ctxG.closePath();
  ctxG.fillStyle = 'rgba(233,238,246,0.85)';
  ctxG.fill();
  ctxG.restore();
}

function dibujar(now) {
  const t = reducirG ? 0 : (now - T0) / 1000;
  const cx = W / 2, cy = H / 2;
  ctxG.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctxG.clearRect(0, 0, W, H);
  RG = radio();
  M = qmat(q);

  dibujarFondo(t, cx, cy);

  const g = ctxG.createRadialGradient(cx - RG * 0.35, cy - RG * 0.4, RG * 0.05, cx, cy, RG);
  g.addColorStop(0, '#2a4170');
  g.addColorStop(0.55, '#0d1628');
  g.addColorStop(1, '#05070d');
  ctxG.beginPath();
  ctxG.arc(cx, cy, RG, 0, Math.PI * 2);
  ctxG.fillStyle = g;
  ctxG.fill();

  ctxG.save();
  ctxG.beginPath();
  ctxG.arc(cx, cy, RG, 0, Math.PI * 2);
  ctxG.clip();

  ctxG.strokeStyle = 'rgba(233,238,246,0.09)';
  ctxG.lineWidth = 1;
  ctxG.beginPath();
  for (const pts of REJILLA) trazaV(pts);
  ctxG.stroke();

  for (const z of ZONAS) {
    const activa = foco === z.d.id;
    const pulso = 0.5 + 0.5 * Math.sin(t * 2 + z.d.id.length);
    const col = colorZona(z.d.id);
    ctxG.beginPath();
    trazaV(z.borde);
    ctxG.fillStyle = tono(col, 1, 0, activa ? 0.3 : 0.16 + 0.05 * pulso);
    ctxG.fill();
    ctxG.beginPath();
    trazaV(z.borde);
    ctxG.strokeStyle = tono(col, 1, 0, 0.5 + 0.45 * pulso);
    ctxG.lineWidth = activa ? 3.2 : 2;
    ctxG.stroke();
  }

  ctxG.setLineDash([RG * 0.012, RG * 0.02]);
  ctxG.lineDashOffset = -t * RG * 0.06;
  ctxG.strokeStyle = 'rgba(233,238,246,0.26)';
  ctxG.lineWidth = Math.max(1, RG * 0.01);
  for (const c of CALLES) { ctxG.beginPath(); trazaV(c); ctxG.stroke(); }
  ctxG.setLineDash([]);
  ctxG.lineDashOffset = 0;

  ctxG.lineCap = 'round';
  for (const av of [AVENIDA_NS, AVENIDA_EO]) {
    ctxG.beginPath(); trazaV(av);
    ctxG.strokeStyle = '#1a2233'; ctxG.lineWidth = RG * 0.03; ctxG.stroke();
    ctxG.setLineDash([RG * 0.035, RG * 0.05]);
    ctxG.lineDashOffset = -t * RG * 0.18;
    ctxG.beginPath(); trazaV(av);
    ctxG.strokeStyle = 'rgba(255,210,79,0.7)'; ctxG.lineWidth = RG * 0.004; ctxG.stroke();
    ctxG.setLineDash([]);
  }
  ctxG.beginPath(); trazaV(ROT_V);
  ctxG.strokeStyle = '#1a2233'; ctxG.lineWidth = RG * 0.036; ctxG.stroke();
  ctxG.setLineDash([RG * 0.02, RG * 0.03]);
  ctxG.lineDashOffset = -t * RG * 0.22;
  ctxG.beginPath(); trazaV(ROT_V);
  ctxG.strokeStyle = 'rgba(126,224,208,0.7)'; ctxG.lineWidth = RG * 0.006; ctxG.stroke();
  ctxG.setLineDash([]);

  ctxG.beginPath(); trazaV(RIO_V);
  ctxG.strokeStyle = '#14406a'; ctxG.lineWidth = RG * 0.045; ctxG.lineJoin = 'round'; ctxG.stroke();
  ctxG.setLineDash([RG * 0.05, RG * 0.09]);
  ctxG.lineDashOffset = -t * RG * 0.14;
  ctxG.beginPath(); trazaV(RIO_V);
  ctxG.strokeStyle = 'rgba(160,220,255,0.55)'; ctxG.lineWidth = RG * 0.012; ctxG.stroke();
  ctxG.setLineDash([]);

  ctxG.beginPath(); trazaV(PARQUE_V);
  ctxG.fillStyle = 'rgba(34,110,72,0.88)'; ctxG.fill();
  for (const a of ARBOLES) {
    const v = mv(M, a.pos);
    if (v[2] <= 0) continue;
    const sway = Math.sin(t * 1.6 + a.fase) * RG * 0.0025;
    ctxG.fillStyle = '#2f9a5e';
    ctxG.beginPath();
    ctxG.arc(W / 2 + RG * v[0] + sway, H / 2 - RG * v[1], RG * 0.011 * a.tam, 0, Math.PI * 2);
    ctxG.fill();
  }
  const rip = (t * 0.5) % 1;
  ctxG.beginPath(); trazaV(circuloV(PARQUE.lon, PARQUE.lat, rip * PARQUE.r * 0.6 * GRAD, 40));
  ctxG.strokeStyle = `rgba(160,220,255,${0.6 * (1 - rip)})`; ctxG.lineWidth = RG * 0.006; ctxG.stroke();

  const ordenados = EDIFICIOS
    .map((e) => ({ e, z: mv(M, e.c)[2] }))
    .filter((o) => o.z > -0.15)
    .sort((a, b) => a.z - b.z);
  for (const { e } of ordenados) dibujarEdificio(e, t);

  for (const c of COCHES) {
    const f = c.dir * c.v * t + c.f;
    const p = enRuta(c.r, f);
    if (mv(M, p)[2] <= 0) continue;
    for (let k = 3; k >= 1; k--) {
      const pk = enRuta(c.r, f - c.dir * 0.006 * k);
      if (mv(M, pk)[2] <= 0) continue;
      const s = proy(pk);
      ctxG.globalAlpha = 0.25 - k * 0.06;
      ctxG.fillStyle = c.c;
      ctxG.beginPath(); ctxG.arc(s[0], s[1], RG * (c.barco ? 0.008 : 0.005), 0, Math.PI * 2); ctxG.fill();
    }
    ctxG.globalAlpha = 0.3;
    const s = proy(p);
    ctxG.fillStyle = c.c;
    ctxG.beginPath(); ctxG.arc(s[0], s[1], RG * (c.barco ? 0.02 : 0.012), 0, Math.PI * 2); ctxG.fill();
    ctxG.globalAlpha = 1;
    ctxG.fillStyle = c.c;
    ctxG.beginPath(); ctxG.arc(s[0], s[1], RG * (c.barco ? 0.011 : 0.007), 0, Math.PI * 2); ctxG.fill();
  }

  dibujarMiembros(t);

  // número de miembros de cada distrito
  for (const d of DISTRITOS) {
    if (!d.total) continue;
    const v = mv(M, CENTRO[d.id]);
    if (v[2] <= 0.05) continue;
    const X = cx + RG * v[0], Y = cy - RG * v[1];
    const txt = `${d.total} ${d.total === 1 ? 'miembro' : 'miembros'}`;
    ctxG.font = '700 12px "Chakra Petch", system-ui, sans-serif';
    const w = ctxG.measureText(txt).width + 18;
    ctxG.fillStyle = 'rgba(5,7,13,0.82)';
    ctxG.strokeStyle = tono(colorZona(d.id), 1, 0, 0.9);
    ctxG.lineWidth = 1.5;
    ctxG.beginPath();
    ctxG.roundRect ? ctxG.roundRect(X - w / 2, Y - 11, w, 22, 11) : ctxG.rect(X - w / 2, Y - 11, w, 22);
    ctxG.fill();
    ctxG.stroke();
    ctxG.fillStyle = '#e9eef6';
    ctxG.textAlign = 'center';
    ctxG.textBaseline = 'middle';
    ctxG.fillText(txt, X, Y);
  }
  ctxG.restore();

  ctxG.beginPath();
  ctxG.arc(cx, cy, RG, 0, Math.PI * 2);
  ctxG.strokeStyle = `rgba(126,224,208,${0.5 + 0.12 * Math.sin(t * 1.4)})`;
  ctxG.lineWidth = 2;
  ctxG.stroke();

  if (foco) {
    const d = DISTRITOS.find((x) => x.id === foco);
    const v = mv(M, CENTRO[foco]);
    if (d && v[2] > 0) {
      ctxG.font = '700 16px "Chakra Petch", system-ui, sans-serif';
      ctxG.textAlign = 'center';
      ctxG.textBaseline = 'middle';
      ctxG.fillStyle = '#e9eef6';
      ctxG.shadowColor = 'rgba(5,7,13,0.95)';
      ctxG.shadowBlur = 8;
      ctxG.fillText(d.nombre.toUpperCase(), cx + RG * v[0], cy - RG * v[1] - RG * 0.12);
      ctxG.shadowBlur = 0;
    }
  }

  dibujarBrujula();
}

function bucleGlobo(now) {
  const activo = document.getElementById('mapa')?.classList.contains('activo');
  if (activo && ctxG) {
    if (anim) {
      const t = Math.min(1, (now - anim.t0) / anim.dur);
      const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      q = qnorm(qslerp(anim.q0, anim.q1, e));
      zoom = anim.z0 + (anim.z1 - anim.z0) * e;
      if (t >= 1) anim = null;
    } else if (!reducirG && !foco && ptrsG.size === 0 && now - ultimoGesto > 2500) {
      q = qnorm(qmul(qeje(0, 1, 0, 0.0012), q));
    }
    dibujar(now);
  }
  requestAnimationFrame(bucleGlobo);

  setInterval(async () => {
    try {
      D = await cargarDatos();
      SIM = D.moneda?.simbolo || SIM;
      MIEMBROS = await cargarMiembros();
      aplicarDatos();
      renderDatos(); renderRanking(); renderEconomia(); renderBuscados();
      renderEvento(); renderCatalogo(document.querySelector('#tabs button.activo')?.dataset.tab || 'armas');
      renderOrden(); renderMovimientos();
    } catch { /* sin red */ }
  }, 5 * 60 * 1000);
}

// ---------- paneles de información (leyenda y tarjetas de distritos)
function renderMapaUI() {
  const max = Math.max(1, ...DISTRITOS.flatMap((d) => Object.values(d.puntos || {})));
  const leyenda = document.getElementById('leyenda-f');
  if (leyenda) {
    leyenda.innerHTML = FACCIONES.map((f) =>
      `<div style="--c:${f.color}"><i></i>${esc(f.nombre)} <b>${poderDe(f.id)}</b></div>`).join('');
  }
  const cont = document.getElementById('distritos');
  if (cont) {
    cont.innerHTML = DISTRITOS.map((d) => {
      const c = ZONA_CTL[d.id];
      const cf = FACCIONES.find((x) => x.id === c);
      return `<article class="dcard${foco === d.id ? ' activa' : ''}" data-id="${esc(d.id)}" style="--c:${cf ? cf.color : '#5b6780'}">
        <h3>${esc(d.nombre)}<span class="ctl">${cf ? esc(cf.nombre) : 'Empate'}</span></h3>
        <small class="sub">${d.total} ${d.total === 1 ? 'miembro' : 'miembros'}</small>
        ${FACCIONES.map((f) => `<div class="barra-f" style="--f:${f.color}">
          <span>${esc(f.nombre)} <em>(${(d.conteo || {})[f.id] || 0})</em></span>
          <div class="pista"><i style="width:${Math.round(((d.puntos || {})[f.id] || 0) / max * 100)}%"></i></div>
          <b>${(d.puntos || {})[f.id] || 0}</b>
        </div>`).join('')}
      </article>`;
    }).join('');
  }
}

// Respaldo global: si cualquier foto falla, se muestra la inicial en vez de un icono roto.
document.addEventListener('error', (e) => {
  const img = e.target;
  if (img && img.tagName === 'IMG' && img.dataset.fb !== '1') {
    img.dataset.fb = '1';
    img.src = avatarRespaldo(img.alt || '?', '#7ee0d0');
  }
}, true);

async function iniciarGlobo() {
  construirCiudad();
  crearCoches();
  MIEMBROS = await cargarMiembros();
  aplicarDatos();

  canvasG = document.getElementById('globo');
  ctxG = canvasG.getContext('2d');
  cajaG = document.getElementById('globo-caja');
  const ajustar = () => {
    const r = cajaG.getBoundingClientRect();
    dpr = Math.min(1.5, window.devicePixelRatio || 1);
    W = r.width; H = r.height;
    canvasG.width = Math.max(1, Math.round(W * dpr));
    canvasG.height = Math.max(1, Math.round(H * dpr));
  };
  ajustar();
  new ResizeObserver(ajustar).observe(cajaG);

  document.getElementById('distritos').addEventListener('click', (e) => {
    const card = e.target.closest('.dcard');
    if (card) enfocar(card.dataset.id);
  });

  canvasG.addEventListener('pointerdown', (e) => {
    canvasG.setPointerCapture(e.pointerId);
    ptrsG.set(e.pointerId, { x: e.clientX, y: e.clientY });
    movG = 0;
    anim = null;
    ultimoGesto = performance.now();
    if (ptrsG.size === 2) {
      const [a, b] = [...ptrsG.values()];
      dIni = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      zIni = zoom;
    }
  });
  canvasG.addEventListener('pointermove', (e) => {
    if (!ptrsG.has(e.pointerId)) return;
    const prev = ptrsG.get(e.pointerId);
    const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
    ptrsG.set(e.pointerId, { x: e.clientX, y: e.clientY });
    movG += Math.abs(dx) + Math.abs(dy);
    ultimoGesto = performance.now();
    if (ptrsG.size === 1) {
      if (movG > 8 && foco) { foco = null; marcarCards(); }
      q = qnorm(qmul(qmul(qeje(0, 1, 0, dx * 0.0065), qeje(1, 0, 0, dy * 0.0065)), q));
    } else if (ptrsG.size === 2) {
      const [a, b] = [...ptrsG.values()];
      zoom = Math.max(0.6, Math.min(4, zIni * (Math.hypot(a.x - b.x, a.y - b.y) / dIni)));
    }
  });
  const soltar = (e) => {
    const fue = ptrsG.size === 1 && movG < 8;
    ptrsG.delete(e.pointerId);
    if (!fue) return;
    const r = canvasG.getBoundingClientRect();
    const d = zonaEn(e.clientX - r.left, e.clientY - r.top);
    if (d) enfocar(d.id);
    else if (foco) vistaGeneral();
  };
  canvasG.addEventListener('pointerup', soltar);
  canvasG.addEventListener('pointercancel', (e) => ptrsG.delete(e.pointerId));
  canvasG.addEventListener('wheel', (e) => {
    e.preventDefault();
    zoom = Math.max(0.6, Math.min(4, zoom * (e.deltaY < 0 ? 1.1 : 0.9)));
    ultimoGesto = performance.now();
  }, { passive: false });

  if (CONFIG.api.miembros) {
    setInterval(async () => {
      MIEMBROS = await cargarMiembros();
      aplicarDatos();
    }, Math.max(10, CONFIG.api.refrescoSegundos) * 1000);
  }

  requestAnimationFrame(bucleGlobo);

  setInterval(async () => {
    try {
      D = await cargarDatos();
      SIM = D.moneda?.simbolo || SIM;
      MIEMBROS = await cargarMiembros();
      aplicarDatos();
      renderDatos(); renderRanking(); renderEconomia(); renderBuscados();
      renderEvento(); renderCatalogo(document.querySelector('#tabs button.activo')?.dataset.tab || 'armas');
      renderOrden(); renderMovimientos();
    } catch { /* sin red */ }
  }, 5 * 60 * 1000);
}

// ---------------------------------------------------------------- navegación por pantallas
const PANELES = ['inicio', 'mapa', 'ranking', 'economia', 'buscados', 'evento', 'mercado', 'orden', 'movimientos'];
const ETIQUETAS = ['Inicio', 'Mapa', 'Ranking', 'Economía', 'Buscados', 'Evento', 'Mercado', 'La Orden', 'Movimientos'];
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
