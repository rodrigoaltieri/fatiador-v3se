// Modo Modelar: abrir um modelo guardado na conta e mexer nos parâmetros.
// A conta simulada devolve os documentos congelados, como a capacidade db de verdade
// (foi isso que travou os controles em 28/11). Rodar depois de tests/modelador.js, que baixa o OpenSCAD.
//   python3 -m http.server 8765 &  depois  node tests/guardados.js
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const BASE = process.env.BASE || 'http://localhost:8765';
process.chdir(path.join(__dirname, '..'));
let falhas = 0;
function confere(c, m) { console.log((c ? 'ok    ' : 'FALHA ') + m); if (!c) falhas++; }
const fmtN = (v) => v + ',0';
(async () => {
  const html = fs.readFileSync('modelador/index.html', 'utf8');
  const esq = '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0}[hidden]{display:none!important}</style></head><body>';
  const b = await chromium.launch(), pg = await b.newPage({ viewport: { width: 1280, height: 900 } });
  const erros = []; pg.on('pageerror', (e) => erros.push(e.message));
  await pg.route(BASE + '/modelador/index.html', (r) => r.fulfill({ contentType: 'text/html; charset=utf-8', body: esq + html + '</body></html>' }));
  await pg.route('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js', (r) => r.fulfill({ path: 'vendor/three.min.js', contentType: 'application/javascript' }));
  await pg.route('https://fonts.googleapis.com/**', (r) => r.abort());
  await pg.addInitScript(() => {
    window.__CDN_MODELADOR = location.origin + '/tests/out/cdn-npm/';
    const code = '/* [Medidas] */\n// Largura (mm)\nlargura = 40; // [10:1:100]\n// Altura (mm)\naltura = 5; // [1:0.5:20]\n/* [Hidden] */\n$fa = 2; $fs = 0.4;\ncube([largura, 20, altura]);\n';
    const store = { 'data/users/u1/modelos/lista/g1': { titulo: 'Placa', origem: 'ia', pedido: 'placa', spec: 'x', entendimento: null, esboco: '<svg viewBox="0 0 640 360"><rect width="640" height="360" fill="#fff"/></svg>', codigo: code, ajustes: {}, notas: '', criado: 1, atualizado: 2 } };
    const ouv = [];
    const congela = (o) => { if (o && typeof o === 'object') { Object.values(o).forEach(congela); Object.freeze(o); } return o; };
    const snap = (p) => ({ id: p.split('/').pop(), exists: !!store[p], data: () => congela(JSON.parse(JSON.stringify(store[p]))) });
    const docRef = (p) => ({ id: p.split('/').pop(), get: async () => snap(p), set: async (d) => { store[p] = JSON.parse(JSON.stringify(d)); ouv.forEach((f) => setTimeout(f, 0)); }, delete: async () => { delete store[p]; } });
    const collection = (c) => { const api = { doc: (id) => docRef(c + '/' + id), orderBy: () => api, limit: () => api,
      get: async () => ({ docs: Object.keys(store).filter((k) => k.startsWith(c + '/') && !k.slice(c.length + 1).includes('/')).map(snap) }),
      onSnapshot: (cb) => { const f = () => cb({ docs: Object.keys(store).filter((k) => k.startsWith(c + '/') && !k.slice(c.length + 1).includes('/')).map(snap) }); ouv.push(f); setTimeout(f, 0); return () => {}; } }; return api; };
    const db = { collection, doc: docRef }, user = { id: async () => 'u1', isOwner: () => true };
    window.claude = { use: async (n) => ({ db, user })[n] || null };
  });
  await pg.goto(BASE + '/modelador/index.html');
  await pg.waitForFunction(() => /pronto/.test(document.getElementById('chip-motor').textContent), null, { timeout: 90000 });
  await pg.click('#ir-modelar');
  await pg.click('#btn-guardados');
  await pg.click('#lista-guardados li button:has-text("Abrir")');
  await pg.waitForFunction(() => S.compiledCode && S.compiledCode === S.codigo, null, { timeout: 30000 });
  confere((await pg.textContent('#dim')) === '40,0 × 20,0 × 5,0 mm', 'modelo guardado aberto');
  for (const v of [60, 75, 90]) {
    await pg.evaluate((v) => { const rg = document.querySelector('#params input[type=range]'); rg.value = v; rg.dispatchEvent(new Event('input', { bubbles: true })); }, v);
    await pg.waitForTimeout(1500);
    confere((await pg.textContent('#dim')).startsWith(fmtN(v)), 'controle em ' + v + ' recompila: ' + await pg.textContent('#dim'));
  }
  await pg.waitForTimeout(4000);

  await pg.evaluate(() => { const rg = document.querySelector('#params input[type=range]'); rg.value = 30; rg.dispatchEvent(new Event('input', { bubbles: true })); });
  await pg.waitForTimeout(2000);
  confere((await pg.textContent('#dim')).startsWith('30,0'), 'depois de salvar na conta, o controle ainda recompila: ' + await pg.textContent('#dim'));
  confere(erros.length === 0, 'sem erros na página' + (erros.length ? ': ' + erros.slice(0, 2).join(' | ') : ''));
  await b.close();
  console.log(falhas ? falhas + ' falha(s)' : 'OK sem erros');
  process.exit(falhas ? 1 : 0);
})();
