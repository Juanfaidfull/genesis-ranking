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
  window.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} };
  window.requestAnimationFrame = (cb) => setTimeout(() => cb(window.performance.now()), 0);
  window.HTMLCanvasElement.prototype.getContext = () => ({
    clearRect() {}, beginPath() {}, arc() {}, fill() {}, moveTo() {}, lineTo() {}, stroke() {},
    set fillStyle(_v) {}, set strokeStyle(_v) {}, set lineWidth(_v) {},
  });

  window.eval(app);
  await new Promise((r) => setTimeout(r, 120));

  const doc = window.document;
  assert.equal(doc.body.textContent.includes('No se pudo cargar datos.json'), false);
  assert.match(doc.querySelector('#ranking-lista').textContent, /Ciudadano/);
  assert.ok(doc.querySelectorAll('#catalogo-grid .item').length > 0);
  assert.ok(doc.querySelectorAll('#orden-lista .orden-fila').length > 0);
  assert.match(doc.querySelector('#dona-total').textContent, /𝓖\$/);
  assert.ok(doc.querySelector('#evento-nombre').textContent.length > 0);
  assert.ok(doc.querySelector('#ticker').textContent.includes('GENESIS CITY'));
  window.close();
});
