// Gera blocos vetoriais FICTÍCIOS no formato do OpenFreeMap (esquema OpenMapTiles) para os testes.
import geojsonvt from 'geojson-vt';
import vtpbf from 'vt-pbf';
import { writeFileSync, mkdirSync } from 'node:fs';
const lat = -7.11509, lon = -34.8641, m = 1 / 111320, k = m / Math.cos(lat * Math.PI / 180);
const P = (x, y) => [lon + x * k, lat + y * m]; // metros a leste/norte do centro
const F = (type, coordinates, properties) => ({ type: 'Feature', geometry: { type, coordinates }, properties });
const rect = (x, y, w, h) => [[P(x, y), P(x + w, y), P(x + w, y + h), P(x, y + h), P(x, y)]];
const layers = { transportation: [], transportation_name: [], building: [], water: [], landcover: [] };
const street = (name, cls, a, b) => {
  layers.transportation.push(F('LineString', [P(...a), P(...b)], { class: cls }));
  layers.transportation_name.push(F('LineString', [P(...a), P(...b)], { class: cls, name }));
};
street('Avenida Teste Principal', 'primary', [-400, 0], [400, 12]);
street('Rua do Ensaio', 'minor', [-400, 70], [400, 60]);
street('Rua da Amostra', 'minor', [-400, -75], [400, -85]);
street('Travessa Modelo', 'minor', [-60, -400], [-50, 400]);
street('Rua Protótipo', 'tertiary', [55, -400], [75, 400]);
street('Beco Simulado', 'service', [-60, 30], [65, 35]);
for (let i = 0; i < 8; i++) layers.building.push(F('Polygon', rect(-45 + i * 12, 14, 9, 11), { render_height: i === 3 ? 24 : 5 }));
layers.building.push(F('Polygon', rect(-40, -55, 30, 25), { render_height: 12 }));
layers.water.push(F('Polygon', rect(95, -150, 40, 110), { class: 'lake' }));
layers.landcover.push(F('Polygon', rect(-135, -55, 60, 40), { class: 'grass' }));
const index = Object.fromEntries(Object.entries(layers).map(([n, f]) => [n, new geojsonvt({ type: 'FeatureCollection', features: f }, { maxZoom: 14, indexMaxZoom: 0, buffer: 64, extent: 4096 })]));
const n = 2 ** 14, tx = Math.floor((lon + 180) / 360 * n), r = lat * Math.PI / 180, ty = Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n);
mkdirSync('test/tiles', { recursive: true });
let count = 0;
for (let x = tx - 1; x <= tx + 1; x++) for (let y = ty - 1; y <= ty + 1; y++) {
  const set = {};
  for (const [name, idx] of Object.entries(index)) { const t = idx.getTile(14, x, y); if (t) set[name] = t; }
  writeFileSync(`test/tiles/14-${x}-${y}.pbf`, vtpbf.fromGeojsonVt(set, { version: 2 }));
  count++;
}
console.log('blocos', count);
