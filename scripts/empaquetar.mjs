// Genera un HTML autocontenido en Descargas para editarlo con otra IA.
// Uso: node scripts/empaquetar.mjs
import fs from 'node:fs';
import path from 'node:path';

const RAIZ = path.resolve(import.meta.dirname, '..');
const SALIDA = '/storage/emulated/0/Download/genesis-ranking.html';

const leer = (p) => fs.readFileSync(path.join(RAIZ, p), 'utf8');
const dataUri = (p, mime) => `data:${mime};base64,${fs.readFileSync(path.join(RAIZ, p)).toString('base64')}`;

const logo = dataUri('assets/logo_gc.png', 'image/png');
const fondo = dataUri('assets/fondo.jpg', 'image/jpeg');
const datos = leer('datos.json');
let css = leer('styles.css').replaceAll("url('assets/fondo.jpg')", `url('${fondo}')`);
let app = leer('app.js').replace(
  "D = await (await fetch('datos.json', { cache: 'no-store' })).json();",
  'D = DATOS;',
);
app = `const DATOS = ${datos.replace(/<\//g, '<\\/')};\n${app}`;

let html = leer('index.html')
  .replace('<link rel="stylesheet" href="styles.css">', () => `<style>\n${css}\n</style>`)
  .replace('<script src="app.js"></script>', () => `<script>\n${app}\n</script>`)
  .replaceAll('assets/logo_gc.png', logo)
  .replace('<!DOCTYPE html>', '<!DOCTYPE html>\n<!-- GENESIS CITY · página autocontenida. Edita libremente y devuélvela al terminar. -->');

fs.writeFileSync(SALIDA, html, 'utf8');
console.log(`✅ ${SALIDA} (${(Buffer.byteLength(html) / 1024).toFixed(0)} KB)`);
