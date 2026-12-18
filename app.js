const $ = (s) => document.querySelector(s);
const NF = new Intl.NumberFormat('es-DO');
const fmt = (n) => NF.format(Math.round(Number(n) || 0));
let D = null;
let SIM = '𝓖$';
let viewer = null;

const CLIENT_ID = '1583259106507231346';
const REDIRECT = location.origin + '/';
const OAUTH = 'https://discord.com/oauth2/authorize'
  + `?client_id=${CLIENT_ID}&response_type=token`
  + `&redirect_uri=${encodeURIComponent(REDIRECT)}&scope=identify`;

const dinero = (n) => `${SIM} ${fmt(n)}`;
const fecha = (ts) => new Date(ts).toLocaleDateString('es-DO', { day: '2-digit', month: 'short' });
const hora = (ts) => new Date(ts).toLocaleTimeString('es-DO', { hour: '2-digit', minute: '2-digit' });
const estrellas = (heat) => {
  const n = Math.max(0, Math.min(5, Math.ceil((Number(heat) || 0) / 20)));
  return '★'.repeat(n) + '☆'.repeat(5 - n);
};

// ---------------------------------------------------------------- Discord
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
    const res = await fetch('https://discord.com/api/v10/users/@me', { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) { sessionStorage.removeItem('discord_token'); return null; }
    return await res.json();
  } catch { return null; }
}

function avatarDefecto(id) {
  try { return `https://cdn.discordapp.com/embed/avatars/${Number((BigInt(id) >> 22n) % 6n)}.png`; } catch { return ''; }
}

function avatarUrl(u) {
  if (u.avatar) {
    const ext = u.avatar.startsWith('a_') ? 'gif' : 'png';
    return `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.${ext}?size=128`;
  }
  return avatarDefecto(u.id);
}

function renderDiscord() {
  const slot = $('#discord-slot');
  if (viewer) {
    const enTop = (D?.top || []).find((x) => String(x.id) === String(viewer.id));
    const foto = enTop?.avatar || avatarUrl(viewer);
    slot.innerHTML = `<div class="cuenta">
      <img src="${foto}" alt="" onerror="this.src='${avatarDefecto(viewer.id)}'">
      <span>${viewer.global_name || viewer.username}</span>
      <button id="salir-discord" title="Desconectar">×</button></div>`;
    slot.querySelector('#salir-discord').addEventListener('click', () => {
      sessionStorage.removeItem('discord_token');
      viewer = null;
      renderDiscord();
      renderRanking();
    });
  } else {
    slot.innerHTML = `<a class="discord-btn" href="${OAUTH}">CONECTAR DISCORD</a>`;
  }
}

// ---------------------------------------------------------------- datos
function renderDatos() {
  const r = D.resumen;
  $('#dato-jugadores').textContent = fmt(r.jugadores);
  $('#dato-dinero').textContent = `${SIM} ${fmt(r.dineroTotal)}`;
  $('#dato-miembros').textContent = fmt(D.servidor.miembros);
  $('#dato-boosts').textContent = fmt(D.servidor.boosts);
  $('#hero-dato').textContent = `${r.jugadores} ciudadanos · ${dinero(r.dineroTotal)} en circulación · nivel medio ${r.nivelMedio}`;
  $('#actualizado').textContent = `ACTUALIZADO ${fecha(D.actualizado).toUpperCase()} ${hora(D.actualizado)}`;
  $('#anio').textContent = new Date().getFullYear();
}

// ---------------------------------------------------------------- ranking
function renderRanking() {
  const lista = D.top || [];
  const max = Math.max(1, ...lista.map((x) => x.total));
  const html = lista.map((x, i) => {
    const yo = viewer && String(x.id) === String(viewer.id);
    const nombre = yo ? (viewer.global_name || viewer.username) : x.alias;
    return `<div class="ranking-fila ${yo ? 'yo' : ''}">
      <div class="puesto">${String(i + 1).padStart(2, '0')}</div>
      <img class="rank-avatar" src="${x.avatar || avatarDefecto(x.id)}" alt=""
        onerror="this.src='${avatarDefecto(x.id)}'">
      <div class="ranking-datos">
        <div class="ranking-nombre">
          <strong>${nombre}</strong>
          <span class="nivel-chip">NV ${x.nivel}</span>
          ${yo ? '<span class="yo-chip">TÚ</span>' : ''}
        </div>
        <div class="barra-rank"><i data-ancho="${Math.round((x.total / max) * 100)}"></i></div>
      </div>
      <div class="monto">${dinero(x.total)}</div>
    </div>`;
  }).join('');
  $('#ranking-lista').innerHTML = html;
  requestAnimationFrame(() => {
    document.querySelectorAll('.barra-rank i').forEach((el) => { el.style.width = `${el.dataset.ancho}%`; });
  });
}

// ---------------------------------------------------------------- economía
function renderEconomia() {
  const r = D.resumen;
  const partes = [
    { nombre: 'Efectivo', valor: r.efectivo, color: '#6affb0' },
    { nombre: 'Banco', valor: r.banco, color: '#b45cff' },
    { nombre: 'Sucio', valor: r.sucio, color: '#ff5e9c' },
  ];
  const total = Math.max(1, r.dineroTotal);
  let acumulado = 0;
  const stops = partes.map((p) => {
    const ini = (acumulado / total) * 100;
    acumulado += p.valor;
    return `${p.color} ${ini}% ${(acumulado / total) * 100}%`;
  });
  $('#dona').style.background = `conic-gradient(${stops.join(', ')}, rgba(255,255,255,.05) ${(acumulado / total) * 100}% 100%)`;
  $('#dona-total').textContent = dinero(r.dineroTotal);
  $('#leyenda').innerHTML = partes.map((p) => `
    <li><span class="color" style="color:${p.color}"></span>${p.nombre}<b>${dinero(p.valor)}</b></li>`).join('');
}

// ---------------------------------------------------------------- buscados
function renderBuscados() {
  const lista = D.buscados || [];
  $('#lista-buscados').innerHTML = lista.length ? lista.map((x) => `
    <li>
      <span class="nombre">${x.alias}</span>
      <span class="estrellas">${estrellas(x.heat)}</span>
      <span class="barra-heat"><i style="width:${Math.min(100, x.heat || 0)}%"></i></span>
    </li>`).join('') : '<div class="vacio">Sin búsquedas activas.</div>';
}

// ---------------------------------------------------------------- evento
const DESC_EVENTO = {
  'Fiebre de oro': 'Los trabajos pagan más mientras dure el evento.',
  'Ola de crimen': 'Los atracos dan más botín, pero la búsqueda sube más rápido.',
  'Tregua policial': 'La búsqueda sube la mitad durante la tregua.',
  'Feria negra': 'Descuento en toda la tienda de la ciudad.',
  'Noche de suerte': 'Los premios de los minijuegos pagan más.',
};
let timerEvento = null;
function renderEvento() {
  const ev = D.evento;
  if (!ev) {
    $('#evento-emoji').textContent = '🌆';
    $('#evento-nombre').textContent = 'Sin eventos';
    $('#evento-detalle').textContent = 'La ciudad está en calma.';
    $('#evento-tiempo').textContent = '';
    return;
  }
  $('#evento-emoji').textContent = ev.emoji || '🔥';
  $('#evento-nombre').textContent = ev.nombre;
  $('#evento-detalle').textContent = DESC_EVENTO[ev.nombre] || 'Evento activo en la ciudad.';
  if (timerEvento) clearInterval(timerEvento);
  const tick = () => {
    const s = Math.max(0, Math.floor((ev.hasta - Date.now()) / 1000));
    if (!s) { $('#evento-tiempo').textContent = 'FINALIZADO'; clearInterval(timerEvento); return; }
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    $('#evento-tiempo').textContent = h ? `${h}h ${m}m` : `${m}m ${s % 60}s`;
  };
  tick();
  timerEvento = setInterval(tick, 1000);
}

// ---------------------------------------------------------------- catálogo
function renderCatalogo(tab = 'armas') {
  const items = D.catalogo[tab] || [];
  $('#catalogo-grid').innerHTML = items.map((x) => `
    <div class="item">
      ${x.icono ? `<img src="${x.icono}" alt="">` : '<div style="width:54px"></div>'}
      <div class="info">
        <strong>${x.nombre}</strong>
        <small>${x.desc || ''}</small>
        <span class="precio">${dinero(x.precio)}</span>
      </div>
    </div>`).join('');
}
function conectarTabs() {
  document.querySelectorAll('#tabs button').forEach((b) => {
    b.addEventListener('click', () => {
      document.querySelectorAll('#tabs button').forEach((x) => x.classList.remove('activo'));
      b.classList.add('activo');
      renderCatalogo(b.dataset.tab);
    });
  });
}

// ---------------------------------------------------------------- orden
function renderOrden() {
  $('#orden-lista').innerHTML = (D.jerarquia || []).map((r) => `
    <div class="orden-fila">
      <span class="punto-rol" style="color:${r.color}"></span>
      <span>${r.nombre}</span>
      <span class="rango">#${r.posicion}</span>
    </div>`).join('');
}

// ---------------------------------------------------------------- movimientos
const ICONO_MOV = {
  trabajo: '💼', atraco: '🔫', deposito: '🏦', retiro: '🏦', lavado: '🧼', interes: '📈',
  compra: '🛒', arresto: '🚔', mision: '🎯', minijuego: '🎮', soborno: '💵', abogado: '⚖️',
  entrega: '🏳️', renta: '🏠', mercado: '🛒',
};
function renderMovimientos() {
  const lista = D.transacciones || [];
  $('#movimientos').innerHTML = lista.length ? lista.map((t) => `
    <div class="mov">
      <div><strong>${ICONO_MOV[t.tipo] || '▸'} ${t.alias}</strong>
        <div class="detalle">${t.detalle || t.tipo} · ${fecha(t.ts)} ${hora(t.ts)}</div>
      </div>
      <div class="monto ${t.monto < 0 ? 'neg' : ''}">${t.monto < 0 ? '−' : '+'}${dinero(Math.abs(t.monto))}</div>
    </div>`).join('') : '<div class="vacio">Todavía no hay movimientos.</div>';
}

// ---------------------------------------------------------------- inicio
async function main() {
  D = await (await fetch('datos.json', { cache: 'no-store' })).json();
  SIM = D.moneda?.simbolo || SIM;
  document.title = `${D.marca} · Registro de la Ciudad`;
  viewer = await cargarDiscord();
  renderDiscord();
  renderDatos();
  renderRanking();
  renderEconomia();
  renderBuscados();
  renderEvento();
  renderCatalogo();
  conectarTabs();
  renderOrden();
  renderMovimientos();
}

main().catch((e) => {
  console.error(e);
  document.body.insertAdjacentHTML('afterbegin',
    '<p style="padding:20px;color:#ff5e9c">No se pudo cargar datos.json</p>');
});
