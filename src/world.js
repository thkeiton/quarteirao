// Converte as feições em uma grade de blocos de 1 m: altura sólida, tipo de chão, nomes de rua.
export const GROUND = { ASPHALT: 0, SIDEWALK: 1, GRASS: 2, WATER: 3, SAND: 4, DIRT: 5, LINE: 6, ZEBRA: 7 };
export const KIND = { NONE: 0, HOUSE: 1, BUILDING: 2, CRATE: 3, TREE: 4, CAR: 5, WALL: 6, BARRIER: 7 };

const WIDTH = { motorway: 14, trunk: 13, primary: 12, secondary: 10, tertiary: 9, minor: 7, service: 4, track: 4, path: 2, busway: 7 };

export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// Preenchimento par-ímpar de um polígono (com furos) nas células cujo centro está dentro.
function fillPoly(N, rings, fn) {
  let minZ = Infinity, maxZ = -Infinity;
  for (const r of rings) for (const p of r) { if (p[1] < minZ) minZ = p[1]; if (p[1] > maxZ) maxZ = p[1]; }
  for (let j = Math.max(0, Math.floor(minZ)); j <= Math.min(N - 1, Math.ceil(maxZ)); j++) {
    const z = j + 0.5, xs = [];
    for (const r of rings)
      for (let a = 0, b = r.length - 1; a < r.length; b = a++) {
        const p = r[a], q = r[b];
        if ((p[1] > z) !== (q[1] > z)) xs.push(p[0] + (z - p[1]) / (q[1] - p[1]) * (q[0] - p[0]));
      }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2)
      for (let i = Math.max(0, Math.ceil(xs[k] - 0.5)); i <= Math.min(N - 1, Math.floor(xs[k + 1] - 0.5)); i++) fn(j * N + i, i, j);
  }
}

// Todas as células a até `half` metros de uma polilinha.
function strokeLine(N, pts, half, fn) {
  for (let s = 0; s + 1 < pts.length; s++) {
    const [ax, az] = pts[s], [bx, bz] = pts[s + 1];
    const dx = bx - ax, dz = bz - az, len2 = dx * dx + dz * dz || 1e-9;
    const i0 = Math.max(0, Math.floor(Math.min(ax, bx) - half)), i1 = Math.min(N - 1, Math.ceil(Math.max(ax, bx) + half));
    const j0 = Math.max(0, Math.floor(Math.min(az, bz) - half)), j1 = Math.min(N - 1, Math.ceil(Math.max(az, bz) + half));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const t = Math.max(0, Math.min(1, ((i + 0.5 - ax) * dx + (j + 0.5 - az) * dz) / len2));
        const d = Math.hypot(i + 0.5 - ax - t * dx, j + 0.5 - az - t * dz);
        if (d <= half) fn(j * N + i, d, i, j);
      }
  }
}

export function buildWorld(map, size, { seed = 1, fillHouses = true } = {}) {
  const N = size, C = N * N, rand = rng(seed);
  const H = new Float32Array(C), ground = new Uint8Array(C).fill(GROUND.DIRT), kind = new Uint8Array(C);
  const water = new Uint8Array(C), road = new Uint8Array(C), color = new Uint8Array(C), nameId = new Int16Array(C).fill(-1);
  const inMap = (i, j) => i >= 0 && j >= 0 && i < N && j < N;

  for (const g of map.green) fillPoly(N, g.rings, k => ground[k] = GROUND.GRASS);
  for (const s of map.sand) fillPoly(N, s, k => ground[k] = GROUND.SAND);
  const wet = k => { water[k] = 1; ground[k] = GROUND.WATER; };
  for (const w of map.water) fillPoly(N, w, wet);
  for (const r of map.rivers) strokeLine(N, r.pts, r.cls === 'river' ? 6 : 1.5, wet);

  // Calçadas primeiro, depois o asfalto por cima. Ruas sobre água viram pontes.
  const roads = map.roads.map(r => ({ ...r, w: WIDTH[r.cls] || 6 }));
  for (const r of roads)
    if (r.cls !== 'path' && r.cls !== 'track')
      strokeLine(N, r.pts, r.w / 2 + 2, k => { if (!water[k]) { ground[k] = GROUND.SIDEWALK; road[k] = Math.max(road[k], 1); } });
  for (const r of roads.sort((a, b) => a.w - b.w))
    strokeLine(N, r.pts, r.w / 2, (k, d) => {
      water[k] = 0;
      road[k] = 2;
      ground[k] = r.cls === 'path' ? GROUND.SIDEWALK : r.cls === 'track' ? GROUND.DIRT : r.w >= 9 && d < 0.55 ? GROUND.LINE : GROUND.ASPHALT;
    });

  paintCrosswalks(N, roads, ground, road);

  const names = [], nameIndex = new Map();
  for (const n of map.names) {
    let id = nameIndex.get(n.name);
    if (id === undefined) { id = names.length; names.push({ name: n.name, cells: [] }); nameIndex.set(n.name, id); }
    strokeLine(N, n.pts, 6, (k) => { if (road[k] === 2 && nameId[k] < 0) { nameId[k] = id; names[id].cells.push(k); } });
  }

  // Construções do mapa. Alturas genéricas (<=5 m) ganham variação.
  let mapped = 0;
  for (const b of map.buildings) {
    const h = b.height > 5 ? Math.min(40, Math.round(b.height)) : 3 + Math.floor(rand() * 4);
    const c = Math.floor(rand() * 10);
    let used = false;
    fillPoly(N, b.rings, k => {
      if (road[k] === 2 || water[k]) return;
      H[k] = h; kind[k] = h > 8 ? KIND.BUILDING : KIND.HOUSE; color[k] = c; used = true;
    });
    if (used) mapped++;
  }

  // Onde o OpenStreetMap não desenhou as casas, gera casas ao longo das ruas reais.
  let generated = 0;
  const houses = [];
  if (fillHouses) {
    const dist = new Int16Array(C).fill(999), q = [];
    for (let k = 0; k < C; k++) if (road[k]) { dist[k] = 0; q.push(k); }
    for (let h = 0; h < q.length; h++) {
      const k = q[h], i = k % N, j = (k / N) | 0;
      if (dist[k] >= 24) continue;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]])
        if (inMap(i + di, j + dj)) { const m = k + dj * N + di; if (dist[m] > dist[k] + 1) { dist[m] = dist[k] + 1; q.push(m); } }
    }
    const free = (i0, j0, w, d) => {
      for (let j = j0 - 1; j <= j0 + d; j++)
        for (let i = i0 - 1; i <= i0 + w; i++) {
          if (!inMap(i, j)) return false;
          const k = j * N + i;
          if (road[k] || water[k] || H[k] > 0 || ground[k] === GROUND.GRASS || ground[k] === GROUND.SAND) return false;
        }
      return true;
    };
    const spots = [];
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const d = dist[j * N + i]; if (d >= 1 && d <= 14) spots.push(j * N + i); }
    spots.sort((a, b) => dist[a] - dist[b] || a - b);
    for (const k of spots) {
      if (H[k] > 0) continue;
      const i = k % N, j = (k / N) | 0, w = 5 + Math.floor(rand() * 6), d = 5 + Math.floor(rand() * 6);
      const i0 = i - (rand() < 0.5 ? 0 : w - 1), j0 = j - (rand() < 0.5 ? 0 : d - 1);
      if (!free(i0, j0, w, d)) continue;
      const r = rand(), h = r < 0.7 ? 3 : r < 0.94 ? 6 : 9, c = Math.floor(rand() * 10);
      const yard = rand() < 0.18; // lote murado com portão aberto
      const gate = Math.floor(rand() * 4);
      for (let b = 0; b < d; b++)
        for (let a = 0; a < w; a++) {
          const m = (j0 + b) * N + i0 + a;
          if (yard) {
            const side = b === 0 ? 0 : b === d - 1 ? 1 : a === 0 ? 2 : a === w - 1 ? 3 : -1;
            ground[m] = GROUND.DIRT;
            if (side < 0) continue;
            const along = side < 2 ? a - (w >> 1) : b - (d >> 1);
            if ((side === gate || side === (gate ^ 1)) && Math.abs(along) <= 1) continue;
            H[m] = 2; kind[m] = KIND.WALL; color[m] = c;
          } else { H[m] = h; kind[m] = KIND.HOUSE; color[m] = c; }
        }
      if (!yard) houses.push({ x: i0, z: j0, w, d, h, c });
      generated++;
    }
  }

  // Manchas de grama nos vazios, para o chão não ficar todo de terra.
  const patch = rng(seed + 3), cell = Math.ceil(N / 8), patches = Array.from({ length: 64 }, () => patch() < 0.45);
  for (let k = 0; k < C; k++)
    if (ground[k] === GROUND.DIRT && !road[k] && !H[k] && patches[((k / N / cell) | 0) * 8 + (((k % N) / cell) | 0)]) ground[k] = GROUND.GRASS;

  // Cobertura tática e vegetação.
  const props = [];
  const clear = (i0, j0, w, d) => {
    for (let j = j0 - 1; j <= j0 + d; j++)
      for (let i = i0 - 1; i <= i0 + w; i++) if (!inMap(i, j) || H[j * N + i] > 0 || water[j * N + i]) return false;
    return true;
  };
  const place = (type, i0, j0, w, d, h, c) => {
    for (let j = j0; j < j0 + d; j++) for (let i = i0; i < i0 + w; i++) { H[j * N + i] = h; kind[j * N + i] = type; color[j * N + i] = c; }
    props.push({ type, x: i0, z: j0, w, d, h, c });
  };
  const scatter = (count, filter, fn) => {
    for (let n = 0, placed = 0; n < count * 30 && placed < count; n++) {
      const i = 2 + Math.floor(rand() * (N - 6)), j = 2 + Math.floor(rand() * (N - 6));
      if (filter(j * N + i) && fn(i, j)) placed++;
    }
  };
  const area = C / 90000;
  scatter(Math.round(150 * area), k => ground[k] === GROUND.GRASS, (i, j) => clear(i, j, 1, 1) && (place(KIND.TREE, i, j, 1, 1, 4, 0), true));
  scatter(Math.round(45 * area), k => road[k] === 1, (i, j) => clear(i, j, 1, 1) && (place(KIND.TREE, i, j, 1, 1, 4, 0), true));
  scatter(Math.round(70 * area), k => road[k] === 2, (i, j) => {
    if (!clear(i, j, 2, 2)) return false;
    place(KIND.CRATE, i, j, 1, 1, 1, 0);
    if (rand() < 0.5) place(KIND.CRATE, i + 1, j, 1, 1, rand() < 0.3 ? 2 : 1, 0);
    return true;
  });
  scatter(Math.round(35 * area), k => road[k] === 2, (i, j) => {
    const flat = rand() < 0.5, w = flat ? 4 : 2, d = flat ? 2 : 4;
    return clear(i, j, w, d) && (place(KIND.CAR, i, j, w, d, 1.1, Math.floor(rand() * 10)), true);
  });
  scatter(Math.round(25 * area), k => road[k] === 2, (i, j) => {
    const flat = rand() < 0.5, w = flat ? 3 : 1, d = flat ? 1 : 3;
    return clear(i, j, w, d) && (place(KIND.BARRIER, i, j, w, d, 1, 0), true);
  });

  const world = { N, H, ground, kind, water, road, color, nameId, names, props, houses, roadLines: roads,
    stats: { mapped, generated, roadCells: road.reduce((a, v) => a + (v === 2), 0) } };
  findPlayArea(world);
  return world;
}

// Faixas de pedestre perto dos cruzamentos (só pintura no chão).
function paintCrosswalks(N, roads, ground, road) {
  const segs = [];
  roads.forEach((r, id) => {
    if (r.w < 7) return;
    for (let s = 0; s + 1 < r.pts.length; s++) {
      const a = r.pts[s], b = r.pts[s + 1];
      if (Math.max(a[0], b[0]) < 0 || Math.min(a[0], b[0]) > N || Math.max(a[1], b[1]) < 0 || Math.min(a[1], b[1]) > N) continue;
      segs.push({ a, b, id, w: r.w });
    }
  });
  const done = [];
  for (let m = 0; m < segs.length && done.length < 60; m++)
    for (let n = m + 1; n < segs.length; n++) {
      const p = segs[m], q = segs[n];
      if (p.id === q.id) continue;
      const rx = p.b[0] - p.a[0], rz = p.b[1] - p.a[1], sx = q.b[0] - q.a[0], sz = q.b[1] - q.a[1];
      const lp = Math.hypot(rx, rz), lq = Math.hypot(sx, sz), den = rx * sz - rz * sx;
      if (Math.abs(den) < 0.5 * lp * lq) continue; // quase paralelas
      const t = ((q.a[0] - p.a[0]) * sz - (q.a[1] - p.a[1]) * sx) / den, u = ((q.a[0] - p.a[0]) * rz - (q.a[1] - p.a[1]) * rx) / den;
      if (t < 0 || t > 1 || u < 0 || u > 1) continue;
      const x = p.a[0] + rx * t, z = p.a[1] + rz * t;
      if (x < 0 || z < 0 || x > N || z > N || done.some(d => Math.hypot(d[0] - x, d[1] - z) < 14)) continue;
      done.push([x, z]);
      for (const [dx, dz, half, other] of [[rx / lp, rz / lp, p.w / 2, q.w / 2], [sx / lq, sz / lq, q.w / 2, p.w / 2]])
        for (const side of [-1, 1]) {
          const cx = x + dx * side * (other + 2.6), cz = z + dz * side * (other + 2.6);
          for (let j = Math.floor(cz - 9); j <= cz + 9; j++)
            for (let i = Math.floor(cx - 9); i <= cx + 9; i++) {
              if (i < 0 || j < 0 || i >= N || j >= N || road[j * N + i] !== 2) continue;
              const ex = i + 0.5 - cx, ez = j + 0.5 - cz, along = ex * dx + ez * dz, across = ez * dx - ex * dz;
              if (Math.abs(along) <= 1.5 && Math.abs(across) < half - 0.3)
                ground[j * N + i] = (Math.floor(across + 50) & 1) ? GROUND.ZEBRA : GROUND.ASPHALT;
            }
        }
    }
}

export const passable = (w, k) => !w.water[k] && w.H[k] < 0.5;

// Maior região conectada: é nela que jogadores e bots nascem.
function findPlayArea(w) {
  const { N } = w, comp = new Int32Array(N * N), sizes = [0], q = new Int32Array(N * N);
  for (let s = 0; s < N * N; s++) {
    if (comp[s] || !passable(w, s)) continue;
    const id = sizes.length;
    let head = 0, tail = 0;
    q[tail++] = s; comp[s] = id;
    while (head < tail) {
      const k = q[head++], i = k % N, j = (k / N) | 0;
      for (const m of [i > 0 ? k - 1 : -1, i < N - 1 ? k + 1 : -1, j > 0 ? k - N : -1, j < N - 1 ? k + N : -1])
        if (m >= 0 && !comp[m] && passable(w, m)) { comp[m] = id; q[tail++] = m; }
    }
    sizes.push(tail);
  }
  let best = 1;
  for (let i = 2; i < sizes.length; i++) if (sizes[i] > sizes[best]) best = i;
  const open = k => { // célula com folga de 1 bloco em volta
    const i = k % N, j = (k / N) | 0;
    if (i < 1 || j < 1 || i >= N - 1 || j >= N - 1) return false;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) if (!passable(w, k + dj * N + di)) return false;
    return true;
  };
  w.spawnCells = [];
  for (let k = 0; k < N * N; k++) if (comp[k] === best && open(k)) w.spawnCells.push(k);
  const streets = w.spawnCells.filter(k => w.road[k]);
  if (streets.length > 200) w.spawnCells = streets;
}
