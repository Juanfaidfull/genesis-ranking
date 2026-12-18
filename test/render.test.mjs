import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { JSDOM } from 'jsdom';

const RAIZ = path.resolve(import.meta.dirname, '..');

test('la página se renderiza con datos.json', async () => {
  const html = fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8')
    .replace('<script src="app.js"></script>', '');
  const datos = JSON.parse(fs.readFileSync(path.join(RAIZ, 'datos.json'), 'utf8'));
  const app = fs.readFileSync(path.join(RAIZ, 'app.js'), 'utf8');

  const dom = new JSDOM(html, {
    runScripts: 'outside-only',
    pretendToBeVisual: true,
    url: 'https://genesis-ranking.test/',
  });
  const { window } = dom;

  window.fetch = async () => ({ ok: true, json: async () => datos });
  window.matchMedia = () => ({ matches: true, addEventListener() {}, removeEventListener() {} });
  window.requestAnimationFrame = () => 0;
  window.cancelAnimationFrame = () => {};
  window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  window.HTMLMediaElement.prototype.play = () => Promise.resolve();
  window.HTMLMediaElement.prototype.pause = () => {};
  window.Element.prototype.setPointerCapture = () => {};
  window.Element.prototype.releasePointerCapture = () => {};

  const contexto = new Proxy({}, {
    get(objetivo, clave) {
      if (clave === 'measureText') return () => ({ width: 10 });
      if (clave === 'createLinearGradient' || clave === 'createRadialGradient') return () => ({ addColorStop() {} });
      if (clave in objetivo) return objetivo[clave];
      return () => {};
    },
    set(objetivo, clave, valor) { objetivo[clave] = valor; return true; },
  });
  window.HTMLCanvasElement.prototype.getContext = () => contexto;

  window.eval(app);
  await new Promise((r) => setTimeout(r, 400));

  const doc = window.document;
  assert.equal(doc.body.textContent.includes('No se pudo cargar el registro'), false);
  assert.ok(doc.querySelectorAll('#ranking-lista .fila').length > 0);
  assert.match(doc.querySelector('#total').textContent, /𝓖\$/);
  assert.ok(doc.querySelectorAll('#catalogo-grid .item').length > 0);
  assert.ok(doc.querySelectorAll('#orden-lista .rol').length > 0);
  assert.equal(doc.querySelectorAll('#pills button').length, 9);
  assert.ok(doc.querySelector('#sesion .entrar'));
  assert.ok(doc.querySelector('#mapa'));
  assert.ok(doc.querySelectorAll('#distritos .dcard').length > 0);
  window.close();
});
