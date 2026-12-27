// Busca dados reais de ruas/construções e converte para uma lista simples de feições
// em metros locais: x = leste, z = sul, origem no canto noroeste da área de jogo.
import { VectorTile, classifyRings } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';

const TILEJSON = 'https://tiles.openfreemap.org/planet';
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
const Z = 14, EARTH = 40075016.686;

const mercX = lon => (lon + 180) / 360;
const mercY = lat => { const r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2; };

async function get(url, opts = {}, ms = 15000) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
  try {
    const r = await fetch(url, { ...opts, signal: c.signal });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await (opts.as === 'json' ? r.json() : r.arrayBuffer());
  } finally { clearTimeout(t); }
}

const empty = () => ({ roads: [], buildings: [], water: [], rivers: [], green: [], sand: [], names: [] });

async function fromTiles(lat, lon, size) {
  const tj = await get(TILEJSON, { as: 'json' });
  const tpl = tj.tiles[0];
  const n = 2 ** Z, mpu = EARTH * Math.cos(lat * Math.PI / 180);
  const x0 = mercX(lon) - size / 2 / mpu, y0 = mercY(lat) - size / 2 / mpu;
  const x1 = x0 + size / mpu, y1 = y0 + size / mpu;
  const jobs = [];
  for (let tx = Math.floor(x0 * n); tx <= Math.floor(x1 * n); tx++)
    for (let ty = Math.floor(y0 * n); ty <= Math.floor(y1 * n); ty++) {
      const url = tpl.replace('{z}', Z).replace('{x}', tx).replace('{y}', ty);
      jobs.push(get(url).then(buf => ({ tx, ty, vt: new VectorTile(new PbfReader(new Uint8Array(buf))) })));
    }
  const tiles = await Promise.all(jobs);
  const out = empty();
  for (const { tx, ty, vt } of tiles) {
    const each = (layer, fn) => {
      const l = vt.layers[layer];
      if (!l) return;
      for (let i = 0; i < l.length; i++) {
        const f = l.feature(i);
        const geom = f.loadGeometry();
        const conv = ring => ring.map(p => [((tx + p.x / l.extent) / n - x0) * mpu, ((ty + p.y / l.extent) / n - y0) * mpu]);
        fn(f.properties, f.type, geom, conv);
      }
    };
    const polys = (geom, conv) => classifyRings(geom).map(poly => poly.map(conv));
    each('transportation', (p, type, g, conv) => {
      if (type !== 2 || p.brunnel === 'tunnel') return;
      const cls = String(p.class || '');
      if (cls.endsWith('_construction') || ['rail', 'transit', 'ferry', 'aerialway', 'pier'].includes(cls)) return;
      for (const line of g) out.roads.push({ cls, pts: conv(line) });
    });
    each('transportation_name', (p, type, g, conv) => {
      const name = p.name || p['name:latin'];
      if (type !== 2 || !name) return;
      for (const line of g) out.names.push({ name, pts: conv(line) });
    });
    each('building', (p, type, g, conv) => {
      if (type !== 3) return;
      for (const rings of polys(g, conv)) out.buildings.push({ rings, height: +p.render_height || 0 });
    });
    each('water', (p, type, g, conv) => { if (type === 3) for (const rings of polys(g, conv)) out.water.push(rings); });
    each('waterway', (p, type, g, conv) => {
      if (type === 2 && p.brunnel !== 'tunnel') for (const line of g) out.rivers.push({ cls: p.class, pts: conv(line) });
    });
    for (const layer of ['landcover', 'park', 'landuse'])
      each(layer, (p, type, g, conv) => {
        if (type !== 3) return;
        const c = p.class;
        const green = layer === 'park' || ['grass', 'wood', 'farmland', 'wetland', 'cemetery', 'pitch', 'stadium', 'playground'].includes(c);
        if (green) for (const rings of polys(g, conv)) out.green.push({ rings, wood: c === 'wood' });
        else if (c === 'sand') for (const rings of polys(g, conv)) out.sand.push(rings);
      });
  }
  return out;
}

const OSM_CLASS = { motorway: 'motorway', trunk: 'trunk', primary: 'primary', secondary: 'secondary', tertiary: 'tertiary',
  residential: 'minor', unclassified: 'minor', living_street: 'minor', road: 'minor', service: 'service', track: 'track',
  pedestrian: 'path', footway: 'path', path: 'path', steps: 'path', cycleway: 'path' };

async function fromOverpass(url, lat, lon, size) {
  const dLat = size / 2 / 111320, dLon = size / 2 / (111320 * Math.cos(lat * Math.PI / 180));
  const bb = `${lat - dLat},${lon - dLon},${lat + dLat},${lon + dLon}`;
  const q = `[out:json][timeout:20];(way[highway](${bb});way[building](${bb});way[natural~"^(water|wood|sand|beach)$"](${bb});way[waterway](${bb});way[leisure~"^(park|pitch)$"](${bb});way[landuse~"^(grass|forest|cemetery)$"](${bb}););out geom qt;`;
  const j = await get(url, { method: 'POST', body: new URLSearchParams({ data: q }), as: 'json' }, 25000);
  const mpu = EARTH * Math.cos(lat * Math.PI / 180), x0 = mercX(lon) - size / 2 / mpu, y0 = mercY(lat) - size / 2 / mpu;
  const out = empty();
  for (const e of j.elements || []) {
    if (!e.geometry) continue;
    const pts = e.geometry.map(g => [(mercX(g.lon) - x0) * mpu, (mercY(g.lat) - y0) * mpu]);
    const t = e.tags || {};
    if (t.highway) {
      const cls = OSM_CLASS[t.highway.replace('_link', '')];
      if (!cls || t.tunnel === 'yes') continue;
      out.roads.push({ cls, pts });
      if (t.name) out.names.push({ name: t.name, pts });
    } else if (t.building) out.buildings.push({ rings: [pts], height: (parseFloat(t.height) || (+t['building:levels'] || 0) * 3) });
    else if (t.natural === 'water') out.water.push([pts]);
    else if (t.waterway) out.rivers.push({ cls: t.waterway, pts });
    else if (t.natural === 'sand' || t.natural === 'beach') out.sand.push([pts]);
    else out.green.push({ rings: [pts], wood: t.natural === 'wood' || t.landuse === 'forest' });
  }
  return out;
}

export async function loadMap(lat, lon, size, onStatus) {
  const tries = [['OpenFreeMap', () => fromTiles(lat, lon, size)],
    ...OVERPASS.map(u => ['Overpass (' + new URL(u).host + ')', () => fromOverpass(u, lat, lon, size)])];
  const errors = [];
  for (const [label, fn] of tries) {
    try {
      onStatus(`Baixando o mapa de ${label}…`);
      const data = await fn();
      data.source = label;
      return data;
    } catch (e) { errors.push(`${label}: ${e.name === 'AbortError' ? 'tempo esgotado' : e.message}`); }
  }
  throw new Error(errors.join(' | '));
}

// Cidade fictícia, usada só quando nenhum servidor responde (o jogo avisa na tela).
export function trainingMap(size) {
  const out = empty();
  const step = 48;
  for (let v = 20, i = 1; v < size; v += step, i++) {
    out.roads.push({ cls: i % 3 ? 'minor' : 'secondary', pts: [[0, v], [size, v]] });
    out.roads.push({ cls: i % 2 ? 'minor' : 'tertiary', pts: [[v, 0], [v, size]] });
    out.names.push({ name: 'Rua de Treino ' + i, pts: [[0, v], [size, v]] });
    out.names.push({ name: 'Travessa Fictícia ' + i, pts: [[v, 0], [v, size]] });
  }
  out.green.push({ rings: [[[72, 72], [110, 72], [110, 110], [72, 110]]], wood: false });
  out.source = 'treino';
  return out;
}
