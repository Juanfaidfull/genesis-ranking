const $ = (s) => document.querySelector(s);
const NF = new Intl.NumberFormat('es-DO');
const fmt = (n) => NF.format(Math.round(Number(n) || 0));
let D = null;
let SIM = '𝓖$';

const dinero = (n) => `${SIM} ${fmt(n)}`;
const fecha = (ts) => new Date(ts).toLocaleDateString('es-DO', { day: '2-digit', month: 'short' });
const hora = (ts) => new Date(ts).toLocaleTimeString('es-DO', { hour: '2-digit', minute: '2-digit' });
const estrellas = (heat) => {
  const n = Math.max(0, Math.min(5, Math.ceil((Number(heat) || 0) / 20)));
  return '⭐'.repeat(n) + '☆'.repeat(5 - n);
};

function animarNumero(el, objetivo, conMoneda = false) {
  const inicio = performance.now();
  const dur = 1200;
  const paso = (t) => {
    const p = Math.min(1, (t - inicio) / dur);
    const v = Math.floor(objetivo * (1 - Math.pow(1 - p, 3)));
    el.textContent = conMoneda ? `${SIM} ${fmt(v)}` : fmt(v);
    if (p < 1) requestAnimationFrame(paso);
  };
  requestAnimationFrame(paso);
}

// ---------------------------------------------------------------- HUD
function renderHud() {
  animarNumero($('#hud-jugadores'), D.resumen.jugadores);
  animarNumero($('#hud-dinero'), D.resumen.dineroTotal, true);
  animarNumero($('#hud-clases'), D.academia?.total || 0);
  animarNumero($('#hud-miembros'), D.servidor.miembros || 0);
  $('#actualizado').textContent = `ACTUALIZADO ${fecha(D.actualizado).toUpperCase()} ${hora(D.actualizado)}`;
  $('#anio').textContent = new Date().getFullYear();
}

// ---------------------------------------------------------------- ticker
function renderTicker() {
  const lider = D.top[0]?.alias || 'Nadie aún';
  const items = [
    ['EVENTO', D.evento ? D.evento.nombre : 'Ciudad en calma'],
    ['LÍDER', lider],
    ['MERCADO', 'Negro abierto'],
    ['ORDEN', 'Vigilando la ciudad'],
    ['ACADEMIA', `${D.academia?.total || 0} clases publicadas`],
    ['BANCO', 'Interés diario disponible'],
    ['GENESIS CITY', 'La ciudad no duerme'],
  ];
  const html = items.map(([k, v]) => `<span class="ticker-item"><b>${k}</b> · ${v}</span>`).join('');
  $('#ticker').innerHTML = html + html;
}

// ---------------------------------------------------------------- ranking
function renderRanking() {
  const lista = D.top || [];
  const max = Math.max(1, ...lista.map((x) => x.total));
  const medallas = ['🥇', '🥈', '🥉'];
  const html = lista.map((x, i) => `
    <div class="ranking-fila">
      <div class="puesto">${medallas[i] || '#' + (i + 1)}</div>
      <div class="ranking-datos">
        <div class="ranking-nombre">
          <strong>${x.alias}</strong>
          <span class="nivel-chip">NIVEL ${x.nivel}</span>
        </div>
        <div class="barra-rank"><i data-ancho="${Math.round((x.total / max) * 100)}"></i></div>
      </div>
      <div class="monto">${dinero(x.total)}</div>
    </div>`).join('');
  $('#ranking-lista').innerHTML = html + (lista.length < 3
    ? '<div class="vacio">La ciudad espera más ciudadanos. Únete al servidor y aparece aquí.</div>' : '');
  requestAnimationFrame(() => {
    document.querySelectorAll('.barra-rank i').forEach((el) => { el.style.width = `${el.dataset.ancho}%`; });
  });
}

// ---------------------------------------------------------------- economía
function renderEconomia() {
  const r = D.resumen;
  const partes = [
    { nombre: 'Efectivo', valor: r.efectivo, color: '#39ff14' },
    { nombre: 'Banco', valor: r.banco, color: '#00e5ff' },
    { nombre: 'Sucio', valor: r.sucio, color: '#8a2be2' },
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
  $('#buscados').innerHTML = lista.length ? lista.map((x) => `
    <li>
      <span class="nombre">${x.alias}</span>
      <span class="estrellas">${estrellas(x.heat)}</span>
      <span class="barra-heat"><i style="width:${Math.min(100, x.heat || 0)}%"></i></span>
    </li>`).join('') : '<div class="vacio">Nadie está siendo buscado ahora mismo.</div>';
}

// ---------------------------------------------------------------- evento
const DESC_EVENTO = {
  'Fiebre de oro': 'Los trabajos pagan más mientras dure el evento.',
  'Ola de crimen': 'Los atracos dan más botín, pero la búsqueda policial sube más rápido.',
  'Tregua policial': 'La búsqueda sube la mitad durante la tregua.',
  'Feria negra': 'Descuento en toda la tienda de la ciudad.',
  'Noche de suerte': 'Los premios de los minijuegos pagan más.',
};
let timerEvento = null;
function renderEvento() {
  const ev = D.evento;
  if (!ev) {
    $('#evento-icono').textContent = '🌆';
    $('#evento-nombre').textContent = 'La ciudad está en calma';
    $('#evento-detalle').textContent = 'No hay eventos activos. Vuelve pronto.';
    $('#evento-tiempo').textContent = '';
    return;
  }
  $('#evento-icono').textContent = ev.emoji || '🔥';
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
  $('#catalogo-grid').innerHTML = items.map((x, i) => `
    <div class="item" style="animation-delay:${i * 40}ms">
      ${x.icono ? `<img src="${x.icono}" alt="">` : '<div style="width:62px"></div>'}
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
  entrega: '🏳️', renta: '🏠',
};
function renderMovimientos() {
  const lista = D.transacciones || [];
  $('#movimientos').innerHTML = lista.length ? lista.map((t) => `
    <div class="mov">
      <div><strong>${ICONO_MOV[t.tipo] || '▸'} ${t.alias}</strong>
        <div class="detalle">${t.detalle || t.tipo} · ${fecha(t.ts)} ${hora(t.ts)}</div>
      </div>
      <div class="monto ${t.monto < 0 ? 'neg' : ''}">${t.monto < 0 ? '-' : '+'}${dinero(Math.abs(t.monto))}</div>
    </div>`).join('') : '<div class="vacio">Todavía no hay movimientos registrados.</div>';
}

// ---------------------------------------------------------------- reveal
function revelar() {
  const obs = new IntersectionObserver((entradas) => {
    for (const e of entradas) if (e.isIntersecting) { e.target.classList.add('visible'); obs.unobserve(e.target); }
  }, { threshold: 0.12 });
  document.querySelectorAll('.reveal').forEach((el) => obs.observe(el));
}

// ---------------------------------------------------------------- partículas
function particulas() {
  const canvas = $('#particulas');
  const ctx = canvas.getContext('2d');
  const reducido = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let ancho = 0, alto = 0, puntos = [];
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  function medir() {
    ancho = canvas.width = innerWidth * dpr;
    alto = canvas.height = innerHeight * dpr;
    canvas.style.width = innerWidth + 'px';
    canvas.style.height = innerHeight + 'px';
    puntos = Array.from({ length: Math.min(90, Math.floor(innerWidth / 14)) }, () => ({
      x: Math.random() * ancho, y: Math.random() * alto,
      vx: (Math.random() - 0.5) * 0.25 * dpr, vy: (Math.random() - 0.5) * 0.25 * dpr,
      r: (Math.random() * 1.6 + 0.4) * dpr,
    }));
  }
  function dibujar() {
    ctx.clearRect(0, 0, ancho, alto);
    for (const p of puntos) {
      p.x += p.vx; p.y += p.vy;
      if (p.x < 0 || p.x > ancho) p.vx *= -1;
      if (p.y < 0 || p.y > alto) p.vy *= -1;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(0,229,255,.55)';
      ctx.fill();
    }
    for (let i = 0; i < puntos.length; i++) {
      for (let j = i + 1; j < puntos.length; j++) {
        const a = puntos[i], b = puntos[j];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d < 120 * dpr) {
          ctx.beginPath();
          ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
          ctx.strokeStyle = `rgba(138,43,226,${(1 - d / (120 * dpr)) * 0.22})`;
          ctx.lineWidth = dpr * 0.7;
          ctx.stroke();
        }
      }
    }
    if (!reducido) requestAnimationFrame(dibujar);
  }
  medir();
  dibujar();
  addEventListener('resize', () => { medir(); if (reducido) dibujar(); });
}

// ---------------------------------------------------------------- inicio
async function main() {
  const res = await fetch('datos.json', { cache: 'no-store' });
  D = await res.json();
  SIM = D.moneda?.simbolo || SIM;
  document.title = `${D.marca} · Ranking de la Ciudad`;
  renderHud();
  renderTicker();
  renderRanking();
  renderEconomia();
  renderBuscados();
  renderEvento();
  renderCatalogo();
  conectarTabs();
  renderOrden();
  renderMovimientos();
  revelar();
  particulas();
}

main().catch((e) => {
  console.error(e);
  document.body.insertAdjacentHTML('afterbegin',
    '<p style="padding:20px;color:#ff3131">No se pudo cargar datos.json</p>');
});
