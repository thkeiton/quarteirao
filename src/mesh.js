// Gera a malha 3D da cidade em pedaços: chão, fachadas, lojas, telhados, árvores, carros e postes.
import * as THREE from 'three';
import { T, uvRect, signUv } from './textures.js';
import { GROUND, KIND, rng } from './world.js';

const HOUSE_COLORS = ['#f4d35e', '#ee964b', '#f95d6a', '#7ec4cf', '#a8d08d', '#f2e8cf', '#c3a6d8', '#8fb8ff', '#ffb4a2', '#ffffff'];
const TOWER_COLORS = ['#d9d9d6', '#c9c2b4', '#b7c4cf', '#e6dccb', '#bfc7bd', '#d8cbbf', '#aab4bd', '#e9e9e9', '#cdbfae', '#c5ced6'];
const CAR_COLORS = ['#d63b3b', '#2f6fd6', '#f2f2f2', '#444a52', '#e8b923', '#3d9a5b', '#9aa3ad', '#7b3fb3', '#e06a2b', '#2a2a2e'];
const GTEX = [T.ASPHALT, T.SIDEWALK, T.GRASS, T.ASPHALT, T.SAND, T.DIRT, T.LINE, T.ZEBRA];
const rgb = hex => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const WHITE = [1, 1, 1];
export const hash = (a, b, c = 0) => {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

const lit = [0, 0, 0];
class Builder {
  constructor(light) { this.light = light; this.pos = []; this.uv = []; this.col = []; this.idx = []; }
  // p: 4 cantos em ordem anti-horária vista de fora (inf-esq, inf-dir, sup-dir, sup-esq)
  quad(p, tex, color = WHITE, { ao = 1, skip = 0.2, glow = 0, uv = null, normal = null } = {}) {
    const n = this.pos.length / 3, [u0, v0, u1, v1] = uv || uvRect(tex);
    const ax = p[1][0] - p[0][0], ay = p[1][1] - p[0][1], az = p[1][2] - p[0][2];
    const bx = p[3][0] - p[0][0], by = p[3][1] - p[0][1], bz = p[3][2] - p[0][2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    const len = Math.hypot(nx, ny, nz) || 1; nx /= len; ny /= len; nz /= len;
    if (normal) [nx, ny, nz] = normal;
    const cx = (p[0][0] + p[1][0] + p[2][0] + p[3][0]) / 4, cy = (p[0][1] + p[1][1] + p[2][1] + p[3][1]) / 4, cz = (p[0][2] + p[1][2] + p[2][2] + p[3][2]) / 4;
    for (let i = 0; i < 4; i++) {
      const v = p[i], o = Array.isArray(ao) ? ao[i] : ao;
      this.pos.push(v[0], v[1], v[2]);
      if (glow) { this.col.push(glow * color[0], glow * color[1], glow * color[2]); continue; }
      this.light.shade(lit, v[0] + (cx - v[0]) * 0.05 + nx * 0.04, v[1] + (cy - v[1]) * 0.05 + ny * 0.04, v[2] + (cz - v[2]) * 0.05 + nz * 0.04, nx, ny, nz, skip, o);
      this.col.push(color[0] * lit[0], color[1] * lit[1], color[2] * lit[2]);
    }
    this.uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    this.idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  both(p, tex, color, opts) { this.quad(p, tex, color, opts); this.quad([p[1], p[0], p[3], p[2]], tex, color, opts); }
  box(x0, y0, z0, x1, y1, z1, tex, color = WHITE, opts = {}) {
    const { top = tex, ...o } = opts;
    this.quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], tex, color, o);
    this.quad([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], tex, color, o);
    this.quad([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], tex, color, o);
    this.quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], tex, color, o);
    this.quad([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], top, color, o);
  }
  mesh(material) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return new THREE.Mesh(g, material);
  }
}

// Postes ao longo das calçadas das ruas reais (com fiação e, à noite, luz).
function placePoles(world, rand) {
  const { N, road, H, water } = world, poles = [], lines = [], used = new Set();
  for (const r of world.roadLines) {
    if (r.w < 7) continue;
    let prev = null, left = 6;
    for (let s = 0; s + 1 < r.pts.length; s++) {
      const [ax, az] = r.pts[s], [bx, bz] = r.pts[s + 1], len = Math.hypot(bx - ax, bz - az);
      if (len < 0.1) continue;
      const dx = (bx - ax) / len, dz = (bz - az) / len;
      let t = left;
      for (; t < len; t += 17) {
        const x = ax + dx * t - dz * (r.w / 2 + 1.1), z = az + dz * t + dx * (r.w / 2 + 1.1);
        const i = Math.floor(x), j = Math.floor(z), k = j * N + i;
        if (i < 1 || j < 1 || i >= N - 1 || j >= N - 1 || road[k] !== 1 || H[k] > 0 || water[k]) { prev = null; continue; }
        const key = ((i / 8) | 0) + ',' + ((j / 8) | 0);
        if (used.has(key)) { prev = null; continue; }
        used.add(key);
        const pole = { x, z, dx, dz, lamp: rand() < 0.62 };
        poles.push(pole);
        if (prev && Math.hypot(prev.x - x, prev.z - z) < 24) lines.push([prev, pole]);
        prev = pole;
      }
      left = t - len;
    }
  }
  return { poles, lines };
}

export function buildCity(world, light, materials, { detail = 2, seed = 99 } = {}) {
  const { N, H, ground, kind, color, water, road } = world, CH = 40, group = new THREE.Group();
  const house = HOUSE_COLORS.map(rgb), tower = TOWER_COLORS.map(rgb), cars = CAR_COLORS.map(rgb), rand = rng(seed);
  const night = light.time === 'noite';
  const solid = (i, j) => { // altura das colunas que compõem a malha (construções e muros)
    if (i < 0 || j < 0 || i >= N || j >= N) return 0;
    const k = j * N + i;
    return kind[k] === KIND.HOUSE || kind[k] === KIND.BUILDING || kind[k] === KIND.WALL ? H[k] : 0;
  };
  const tall = (i, j) => solid(i, j) >= 2;
  const isHouse = (i, j) => solid(i, j) >= 3 && kind[j * N + i] === KIND.HOUSE;

  const { poles, lines } = placePoles(world, rand);
  const glows = [];
  for (const p of poles) if (p.lamp) {
    p.lx = p.x + p.dz * 1.3; p.lz = p.z - p.dx * 1.3; // braço voltado para a rua
    light.addLamp(p.lx, 4.6, p.lz);
    if (night) glows.push(p.lx, 4.6, p.lz);
  }

  // telhados inclinados para as casas geradas
  const pitched = new Uint8Array(N * N), roofs = [];
  for (const h of world.houses) {
    const r = hash(h.x, h.z, 3);
    if (h.h > 6 || r > 0.78) continue;
    roofs.push({ ...h, fibro: r > 0.55 });
    for (let j = h.z; j < h.z + h.d; j++) for (let i = h.x; i < h.x + h.w; i++) pitched[j * N + i] = 1;
  }

  const bucket = list => {
    const map = new Map();
    for (const o of list) {
      const key = ((o.x / CH) | 0) + ',' + ((o.z / CH) | 0);
      (map.get(key) || map.set(key, []).get(key)).push(o);
    }
    return map;
  };
  const propsBy = bucket(world.props), roofsBy = bucket(roofs), polesBy = bucket(poles);

  for (let cz = 0; cz * CH < N; cz++)
    for (let cx = 0; cx * CH < N; cx++) {
      const b = new Builder(light), cut = new Builder(light), sg = new Builder(light);
      for (let j = cz * CH; j < Math.min(N, (cz + 1) * CH); j++)
        for (let i = cx * CH; i < Math.min(N, (cx + 1) * CH); i++) {
          const k = j * N + i, h = solid(i, j);
          if (!h) {
            if (water[k]) { // barranco nas margens
              for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                const a = i + di, c = j + dj;
                if (a < 0 || c < 0 || a >= N || c >= N || water[c * N + a]) continue;
                const P = (u, y) => dj ? [dj > 0 ? i + 1 - u : i + u, y, dj > 0 ? j + 1 : j] : [di > 0 ? i + 1 : i, y, di > 0 ? j + u : j + 1 - u];
                b.quad([P(0, -0.4), P(1, -0.4), P(1, 0), P(0, 0)], T.CONCRETE, WHITE, { ao: 0.75 });
              }
              continue;
            }
            const ao = (x, z) => (tall(x - 1, z - 1) || tall(x, z - 1) || tall(x - 1, z) || tall(x, z)) ? 0.7 : 1;
            const v = 0.95 + ((i * 7 + j * 13) % 5) * 0.012;
            let tex = GTEX[ground[k]];
            if (tex === T.ASPHALT) { const r = hash(i, j, 1); tex = r < 0.004 ? T.MANHOLE : hash(i >> 1, j >> 1, 2) < 0.07 ? T.PATCH : T.ASPHALT; }
            else if (tex === T.SIDEWALK && hash(i >> 6, j >> 6, seed) < 0.4) tex = T.MOSAIC;
            b.quad([[i, 0, j + 1], [i + 1, 0, j + 1], [i + 1, 0, j], [i, 0, j]], tex, WHITE, { ao: [ao(i, j + 1) * v, ao(i + 1, j + 1) * v, ao(i + 1, j) * v, ao(i, j) * v] });
            // degrau do meio-fio entre calçada e asfalto
            if (ground[k] === GROUND.SIDEWALK && road[k] === 1)
              for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                const m = (j + dj) * N + i + di;
                if (i + di < 0 || j + dj < 0 || i + di >= N || j + dj >= N || road[m] !== 2) continue;
                const x0 = di > 0 ? i + 0.86 : i, x1 = di < 0 ? i + 0.14 : i + 1, z0 = dj > 0 ? j + 0.86 : j, z1 = dj < 0 ? j + 0.14 : j + 1;
                b.box(x0, 0, z0, x1, 0.07, z1, T.CONCRETE);
              }
            if (detail < 2 || H[k] > 0) continue;
            if (ground[k] === GROUND.GRASS && !road[k]) {
              const r = hash(i, j, 5);
              if (r < 0.2) plant(cut, i, j, r < 0.035 ? T.FLOWER : T.TUFT);
              else if (r > 0.985) b.box(i + 0.15, 0, j + 0.15, i + 0.85, 0.55, j + 0.85, T.LEAVES);
            } else if (road[k] === 1 && hash(i, j, 6) < 0.004) { // lixeira
              b.box(i + 0.3, 0, j + 0.3, i + 0.7, 0.8, j + 0.7, T.PAINT, rgb(hash(i, j, 7) < 0.5 ? '#2f8f4e' : '#e07b22'), { skip: 0.6 });
              b.box(i + 0.27, 0.8, j + 0.27, i + 0.73, 0.9, j + 0.73, T.DARK, WHITE, { skip: 0.6 });
            }
            continue;
          }

          const type = kind[k];
          const tint = type === KIND.BUILDING ? tower[color[k]] : house[color[k]];
          if (!pitched[k]) {
            b.quad([[i, h, j + 1], [i + 1, h, j + 1], [i + 1, h, j], [i, h, j]], T.CONCRETE, type === KIND.WALL ? tint : WHITE);
            roofDetails(b, i, j, h, type, tint);
          }
          for (const [di, dj] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
            const nh = solid(i + di, j + dj);
            if (nh >= h) continue;
            const along = dj ? i : j, plane = dj ? (dj > 0 ? j + 1 : j) : (di > 0 ? i + 1 : i), dir = di + dj;
            const forward = dj > 0 || di < 0;
            const P = (a, y, o = 0) => dj ? [a, y, plane + dir * o] : [plane + dir * o, y, a];
            const a0 = forward ? along : along + 1, a1 = forward ? along + 1 : along;
            const face = (y0, y1, tex, col, o = 0, opts) => b.quad([P(a0, y0, o), P(a1, y0, o), P(a1, y1, o), P(a0, y1, o)], tex, col, opts);
            const onStreet = type !== KIND.WALL && nh === 0 && facesStreet(i, j, di, dj);
            const group3 = Math.floor(along / 3), shop = detail && onStreet && isHouse(i, j) && hash(group3, plane, dir + 7) < 0.34 && shopFits(group3 * 3, plane, di, dj, h);
            for (let y = nh; y < h; y++) {
              let tex = y === 0 ? T.BASE : T.PLASTER, pane = false;
              if (type === KIND.WALL) tex = color[k] < 3 ? T.BRICK : y === 0 ? T.BASE : T.PLASTER;
              else if (shop && y < 2) tex = along % 3 === 2 ? T.BARS : T.SHUTTER;
              else if (y % 3 === 1 && (along + color[k]) % 3 !== 0) { tex = y < 3 ? T.BARS : T.WINDOW; pane = true; }
              else if (y === 0 && (along + color[k] * 2) % 7 === 4) tex = T.DOOR;
              const bottom = y === 0 ? 0.72 : 1;
              face(y, Math.min(h, y + 1), tex, tex === T.BRICK || tex === T.SHUTTER ? WHITE : tint, 0, { ao: [bottom, bottom, 1, 1] });
              if (pane && night && hash(i * 3 + di, j * 3 + dj, y) < 0.4) { // janela acesa
                const q = 0.22, s0 = a0 + (a1 - a0) * q, s1 = a1 - (a1 - a0) * q;
                b.quad([P(s0, y + q, 0.012), P(s1, y + q, 0.012), P(s1, y + 1 - q, 0.012), P(s0, y + 1 - q, 0.012)], T.LIT, WHITE, { glow: 1 });
              }
            }
            if (shop && along % 3 === 0) storefront(b, sg, P, group3 * 3, forward, plane, dir);
            if (detail >= 2 && type === KIND.BUILDING && onStreet) // aparelhos de ar-condicionado
              for (let y = 3; y < h; y += 3) if (hash(i, j, y + di * 5 + dj * 9) < 0.09) {
                const c = P((a0 + a1) / 2, 0, 0.16);
                b.box(c[0] - (dj ? 0.3 : 0.14), y + 0.35, c[2] - (dj ? 0.14 : 0.3), c[0] + (dj ? 0.3 : 0.14), y + 0.8, c[2] + (dj ? 0.14 : 0.3), T.METAL);
              }
          }
        }
      for (const r of roofsBy.get(cx + ',' + cz) || []) gable(b, r);
      for (const p of propsBy.get(cx + ',' + cz) || []) prop(b, cut, p);
      for (const p of polesBy.get(cx + ',' + cz) || []) pole(b, p);
      if (b.pos.length) group.add(b.mesh(materials.solid));
      if (cut.pos.length) group.add(cut.mesh(materials.cutout));
      if (sg.pos.length) group.add(sg.mesh(materials.sign));
    }

  // muro em volta da área de jogo
  const edge = new Builder(light);
  for (let i = 0; i < N; i++)
    for (let y = 0; y < 4; y++) {
      edge.quad([[i, y, 0], [i + 1, y, 0], [i + 1, y + 1, 0], [i, y + 1, 0]], T.BRICK);
      edge.quad([[i + 1, y, N], [i, y, N], [i, y + 1, N], [i + 1, y + 1, N]], T.BRICK);
      edge.quad([[0, y, i + 1], [0, y, i], [0, y + 1, i], [0, y + 1, i + 1]], T.BRICK);
      edge.quad([[N, y, i], [N, y, i + 1], [N, y + 1, i + 1], [N, y + 1, i]], T.BRICK);
    }
  group.add(edge.mesh(materials.solid));

  if (detail >= 1 && lines.length) { // fiação
    const pts = [];
    for (const [a, c] of lines)
      for (const [off, y] of [[-0.5, 5.35], [0, 5.42], [0.5, 5.35], [0.12, 4.7]]) {
        let prev = null;
        for (let s = 0; s <= 4; s++) {
          const t = s / 4, p = [a.x - a.dz * off + (c.x - c.dz * off - a.x + a.dz * off) * t, y - Math.sin(t * Math.PI) * 0.35, a.z + a.dx * off + (c.z + c.dx * off - a.z - a.dx * off) * t];
          if (prev) pts.push(...prev, ...p);
          prev = p;
        }
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    group.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: night ? 0x05060a : 0x23262b })));
  }
  return { group, glows };

  // ----- peças -----
  function facesStreet(i, j, di, dj) {
    for (let s = 1; s <= 5; s++) {
      const a = i + di * s, c = j + dj * s;
      if (a < 0 || c < 0 || a >= N || c >= N || solid(a, c)) return false;
      if (road[c * N + a]) return true;
    }
    return false;
  }
  function shopFits(start, plane, di, dj, h) {
    for (let a = start; a < start + 3; a++) {
      const i = dj ? a : (di > 0 ? plane - 1 : plane), j = dj ? (dj > 0 ? plane - 1 : plane) : a;
      if (!isHouse(i, j) || solid(i, j) !== h || solid(i + di, j + dj)) return false;
    }
    return true;
  }
  function storefront(b, sg, P, s, forward, plane, dir) {
    const a0 = forward ? s : s + 3, a1 = forward ? s + 3 : s;
    const tex = hash(s, plane, 11) < 0.5 ? T.AWNING_R : T.AWNING_G;
    for (let n = 0; n < 3; n++) {
      const u0 = a0 + (a1 - a0) * n / 3, u1 = a0 + (a1 - a0) * (n + 1) / 3;
      b.both([P(u0, 2.02, 0.85), P(u1, 2.02, 0.85), P(u1, 2.33, 0.02), P(u0, 2.33, 0.02)], tex, WHITE);
    }
    const s0 = a0 + (a1 - a0) * 0.08, s1 = a1 - (a1 - a0) * 0.08, id = (hash(s, plane, dir) * 16) | 0;
    sg.quad([P(s0, 2.34, 0.04), P(s1, 2.34, 0.04), P(s1, 2.92, 0.04), P(s0, 2.92, 0.04)], 0, WHITE,
      night ? { glow: 0.95, uv: signUv(id) } : { uv: signUv(id) });
  }
  function roofDetails(b, i, j, h, type, tint) {
    if (!detail || type === KIND.WALL) {
      if (detail && type === KIND.WALL) b.box(i, h, j, i + 1, h + 0.09, j + 1, T.CONCRETE);
      return;
    }
    for (const [di, dj] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { // platibanda
      if (solid(i + di, j + dj) >= h) continue;
      const P = (u, y, o) => dj ? [dj > 0 ? i + u : i + 1 - u, y, (dj > 0 ? j + 1 : j) - dj * o] : [(di > 0 ? i + 1 : i) - di * o, y, di > 0 ? j + 1 - u : j + u];
      b.both([P(0, h, 0), P(1, h, 0), P(1, h + 0.32, 0), P(0, h + 0.32, 0)], T.PLASTER, tint);
    }
    if (detail < 2 || solid(i + 1, j) !== h || solid(i, j + 1) !== h || solid(i + 1, j + 1) !== h || solid(i - 1, j) !== h) return;
    const r = hash(i, j, 13);
    if (r < 0.02) { // caixa d'água
      b.box(i + 0.35, h, j + 0.35, i + 1.45, h + 0.25, j + 1.45, T.CONCRETE);
      b.box(i + 0.25, h + 0.25, j + 0.25, i + 1.55, h + 1.15, j + 1.55, T.WATERTANK);
      b.box(i + 0.2, h + 1.15, j + 0.2, i + 1.6, h + 1.28, j + 1.6, T.WATERTANK);
    } else if (r < 0.028) { // antena
      b.box(i + 0.47, h, j + 0.47, i + 0.53, h + 2, j + 0.53, T.DARK);
      for (const y of [1.5, 1.8]) b.box(i + 0.1, h + y, j + 0.48, i + 0.9, h + y + 0.04, j + 0.52, T.METAL);
    } else if (r < 0.038 && type === KIND.BUILDING) b.box(i + 0.1, h, j + 0.1, i + 1.6, h + 0.8, j + 1.2, T.METAL);
  }
  function gable(b, r) {
    const { x, z, w, d, h, c, fibro } = r, alongX = w >= d, over = 0.3;
    const len = alongX ? w : d, span = alongX ? d : w, rise = Math.min(1.45, span * 0.2), tex = fibro ? T.FIBRO : T.ROOF;
    const P = (u, v, y) => alongX ? [x + u, y, z + v] : [x + v, y, z + u];
    const n = Math.ceil(len);
    for (const side of [0, 1]) {
      const edge = side ? span + over : -over, mid = span / 2;
      for (let a = 0; a < n; a++)
        for (let s = 0; s < 2; s++) {
          const u0 = -over + (len + 2 * over) * a / n, u1 = -over + (len + 2 * over) * (a + 1) / n;
          const v0 = edge + (mid - edge) * s / 2, v1 = edge + (mid - edge) * (s + 1) / 2;
          const y0 = h - 0.05 + rise * s / 2, y1 = h - 0.05 + rise * (s + 1) / 2;
          // a ordem dos cantos depende do lado, para a face apontar para fora
          if ((side === 1) === alongX) b.quad([P(u0, v0, y0), P(u1, v0, y0), P(u1, v1, y1), P(u0, v1, y1)], tex);
          else b.quad([P(u1, v0, y0), P(u0, v0, y0), P(u0, v1, y1), P(u1, v1, y1)], tex);
        }
    }
    for (const u of [0, len]) { // empenas
      const top = P(u, span / 2, h + rise - 0.08);
      const tri = [P(u, 0, h), P(u, span, h), top, top];
      b.both(tri, T.PLASTER, house[c]);
    }
    b.box(...P(-over, span / 2 - 0.12, h + rise - 0.12), ...P(len + over, span / 2 + 0.12, h + rise + 0.04), T.BRICK);
  }
  function plant(b, i, j, tex) {
    const x = i + 0.2 + hash(i, j, 21) * 0.6, z = j + 0.2 + hash(i, j, 22) * 0.6, s = 0.3 + hash(i, j, 23) * 0.18, h = s * 1.5;
    const up = [0, 1, 0];
    b.both([[x - s, 0, z - s], [x + s, 0, z + s], [x + s, h, z + s], [x - s, h, z - s]], tex, WHITE, { normal: up });
    b.both([[x - s, 0, z + s], [x + s, 0, z - s], [x + s, h, z - s], [x - s, h, z + s]], tex, WHITE, { normal: up });
  }
  function pole(b, p) {
    const { x, z, dx, dz } = p, o = { skip: 0.6 };
    b.box(x - 0.13, 0, z - 0.13, x + 0.13, 5.5, z + 0.13, T.POLE, WHITE, o);
    const ax = Math.abs(dz) * 0.65 + 0.05, az = Math.abs(dx) * 0.65 + 0.05;
    b.box(x - ax, 5.22, z - az, x + ax, 5.32, z + az, T.DARK, WHITE, o);
    if (hash(x | 0, z | 0, 31) < 0.14) b.box(x - 0.38, 3.9, z - 0.38, x + 0.38, 4.7, z + 0.38, T.METAL, WHITE, o); // transformador
    if (!p.lamp) return;
    for (let s = 1; s <= 5; s++) {
      const t = s / 5, px = x + (p.lx - x) * t, pz = z + (p.lz - z) * t;
      b.box(px - 0.07, 4.78, pz - 0.07, px + 0.07, 4.86, pz + 0.07, T.DARK, WHITE, o);
    }
    b.box(p.lx - 0.22, 4.66, p.lz - 0.22, p.lx + 0.22, 4.8, p.lz + 0.22, T.METAL, WHITE, o);
    b.box(p.lx - 0.16, 4.58, p.lz - 0.16, p.lx + 0.16, 4.66, p.lz + 0.16, T.LIT, night ? [2, 1.8, 1.3] : WHITE, night ? { glow: 1 } : o);
  }
  function tree(b, cut, p) {
    const { x, z } = p, cx = x + 0.5, cz = z + 0.5, r = hash(x, z, 41), o = { skip: 2.2 };
    if (r < 0.27) { // coqueiro
      const lean = (hash(x, z, 42) - 0.5) * 0.9, lz = (hash(x, z, 43) - 0.5) * 0.9, top = 5 + hash(x, z, 44) * 1.2;
      let px = cx, pz = cz;
      for (let s = 0; s < 6; s++) {
        const t = (s + 1) / 6, w = 0.24 - s * 0.018;
        px = cx + lean * t * t; pz = cz + lz * t * t;
        b.box(px - w, top * s / 6, pz - w, px + w, top * t, pz + w, T.PALMTRUNK, WHITE, o);
      }
      for (let a = 0; a < 7; a++) {
        const ang = a / 7 * Math.PI * 2 + r * 9, ux = Math.cos(ang), uz = Math.sin(ang), wx = -uz * 0.55, wz = ux * 0.55;
        let y = top, d = 0;
        for (const [nd, ny] of [[1.2, top + 0.45], [2.4, top - 0.45]]) {
          const A = [px + ux * d, y, pz + uz * d], B = [px + ux * nd, ny, pz + uz * nd], [u0, v0, u1, v1] = uvRect(T.FROND), um = (u0 + u1) / 2;
          cut.both([[A[0] - wx, A[1], A[2] - wz], [B[0] - wx, B[1], B[2] - wz], [B[0] + wx, B[1], B[2] + wz], [A[0] + wx, A[1], A[2] + wz]], T.FROND, WHITE,
            { normal: [0, 1, 0], skip: 3, uv: d ? [um, v0, u1, v1] : [u0, v0, um, v1] });
          y = ny; d = nd;
        }
      }
      for (const [ex, ez] of [[0.2, 0], [-0.1, 0.18], [-0.1, -0.18]]) b.box(px + ex - 0.13, top - 0.34, pz + ez - 0.13, px + ex + 0.13, top - 0.08, pz + ez + 0.13, T.TRUNK, rgb('#9fbf5a'), o);
      return;
    }
    const bloom = r > 0.86 ? '#ffd21f' : r > 0.79 ? '#ff5a2e' : r > 0.73 ? '#ff8fc4' : null;
    const tex = bloom ? T.BLOOM : T.LEAVES, col = bloom ? rgb(bloom) : r > 0.55 ? rgb('#c8e6b0') : WHITE;
    b.box(x + 0.22, 0, z + 0.22, x + 0.78, 3.1, z + 0.78, T.TRUNK, WHITE, o);
    const s = 1.15 + hash(x, z, 45) * 0.55;
    b.box(cx - s, 2.7, cz - s, cx + s, 4.3, cz + s, tex, col, o);
    b.box(cx - s * 0.65, 4.3, cz - s * 0.65, cx + s * 0.65, 5.2, cz + s * 0.65, tex, col, o);
    for (let a = 0; a < 3; a++) {
      const ang = a * 2.1 + r * 7, ex = cx + Math.cos(ang) * s * 0.85, ez = cz + Math.sin(ang) * s * 0.85, q = s * 0.45;
      b.box(ex - q, 3 + a * 0.35, ez - q, ex + q, 4 + a * 0.35, ez + q, tex, col, o);
    }
    if (bloom && detail >= 2) // pétalas caídas
      for (let n = 0; n < 14; n++) {
        const px = cx + (hash(x, z, 50 + n) - 0.5) * 3.6, pz = cz + (hash(x, z, 70 + n) - 0.5) * 3.6, i = px | 0, j = pz | 0;
        if (i < 0 || j < 0 || i >= N || j >= N || H[j * N + i] > 0 || water[j * N + i]) continue;
        b.quad([[px, 0.012, pz + 0.13], [px + 0.13, 0.012, pz + 0.13], [px + 0.13, 0.012, pz], [px, 0.012, pz]], T.PAINT, col, { skip: 2.2 });
      }
  }
  function prop(b, cut, p) {
    const { x, z, w, d, h } = p;
    if (p.type === KIND.CRATE) { for (let y = 0; y < h; y++) b.box(x + 0.01, y, z + 0.01, x + 0.99, y + 1, z + 0.99, T.CRATE, WHITE, { skip: 0.9 }); return; }
    if (p.type === KIND.BARRIER) { b.box(x, 0, z, x + w, h * 0.3, z + d, T.CONCRETE, WHITE, { skip: 0.9 }); b.box(x + 0.12, h * 0.3, z + 0.12, x + w - 0.12, h, z + d - 0.12, T.BARRIER, WHITE, { top: T.CONCRETE, skip: 0.9 }); return; }
    if (p.type === KIND.TREE) return tree(b, cut, p);
    const c = cars[p.c], lx = w > d, flip = hash(x, z, 61) < 0.5, pickup = hash(x, z, 62) < 0.25, o = { skip: 3 };
    // coordenadas locais: u = comprimento (0..4), v = largura (0..2)
    const bx = (u0, y0, v0, u1, y1, v1, tex, col = WHITE, opt = o) => {
      const a = flip ? 4 - u1 : u0, e = flip ? 4 - u0 : u1;
      if (lx) b.box(x + a, y0, z + v0, x + e, y1, z + v1, tex, col, opt); else b.box(x + v0, y0, z + a, x + v1, y1, z + e, tex, col, opt);
    };
    bx(0.12, 0.3, 0.12, 3.88, 0.88, 1.88, T.PAINT, c);
    bx(0.05, 0.3, 0.1, 0.16, 0.52, 1.9, T.DARK); bx(3.84, 0.3, 0.1, 3.95, 0.52, 1.9, T.DARK);
    const [c0, c1] = pickup ? [1.9, 3.05] : [1.0, 3.0];
    bx(c0, 0.88, 0.18, c1, 1.35, 1.82, T.GLASS);
    bx(c0 + 0.06, 1.35, 0.2, c1 - 0.14, 1.46, 1.8, T.PAINT, c);
    if (pickup) { bx(0.14, 0.88, 0.12, c0, 1.05, 0.24, T.PAINT, c); bx(0.14, 0.88, 1.76, c0, 1.05, 1.88, T.PAINT, c); bx(0.14, 0.88, 0.24, 0.26, 1.05, 1.76, T.PAINT, c); }
    for (const v of [0.25, 1.45]) {
      bx(3.87, 0.62, v, 3.92, 0.78, v + 0.3, T.LIT, [1, 1, 0.9], night ? { glow: 1.4 } : o);
      bx(0.08, 0.62, v, 0.13, 0.78, v + 0.3, T.PAINT, [1, 0.05, 0.03], night ? { glow: 0.8 } : o);
    }
    for (const u of [0.5, 2.8]) for (const [v0, v1] of [[0.02, 0.3], [1.7, 1.98]]) {
      bx(u, 0, v0, u + 0.7, 0.56, v1, T.DARK);
      bx(u + 0.22, 0.17, v0 < 1 ? 0 : v1, u + 0.48, 0.4, v0 < 1 ? v0 : 2, T.METAL);
    }
  }
}

// Água como malha separada, para a textura poder se mover.
export function buildWater(world, material) {
  const { N, water, road } = world, pos = [], uv = [], idx = [];
  for (let k = 0; k < N * N; k++) {
    if (!water[k] || road[k] === 2) continue;
    const i = k % N, j = (k / N) | 0, n = pos.length / 3;
    pos.push(i, -0.22, j + 1, i + 1, -0.22, j + 1, i + 1, -0.22, j, i, -0.22, j);
    uv.push(i / 6, (j + 1) / 6, (i + 1) / 6, (j + 1) / 6, (i + 1) / 6, j / 6, i / 6, j / 6);
    idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return new THREE.Mesh(g, material);
}

// Placas azuis com o nome das ruas.
export function buildSigns(world, time) {
  const group = new THREE.Group(), { N, names, road, H, water } = world;
  const list = [...names].filter(n => n.cells.length > 80).sort((a, b) => b.cells.length - a.cells.length).slice(0, 40);
  const pole = new THREE.MeshBasicMaterial({ color: time === 'noite' ? 0x23262b : 0x666c73 });
  const tone = time === 'noite' ? 0x9aa0b4 : time === 'tarde' ? 0xffd9bd : 0xffffff;
  for (const s of list) {
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 112;
    const g = cv.getContext('2d');
    g.fillStyle = '#12458f'; g.fillRect(0, 0, 512, 112);
    g.strokeStyle = '#fff'; g.lineWidth = 6; g.strokeRect(8, 8, 496, 96);
    g.fillStyle = '#fff'; g.font = 'bold 46px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(s.name, 256, 58, 470);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, color: tone, fog: true });
    let placed = 0;
    for (let n = 0; n < s.cells.length && placed < 2; n += 1) {
      const k = s.cells[(Math.floor(s.cells.length * (placed ? 0.75 : 0.25)) + n) % s.cells.length];
      for (const m of [k - 1, k + 1, k - N, k + N]) {
        if (m < 0 || m >= N * N || road[m] !== 1 || H[m] > 0 || water[m]) continue;
        const x = (m % N) + 0.5, z = ((m / N) | 0) + 0.5;
        const sp = new THREE.Sprite(mat); sp.position.set(x, 3.1, z); sp.scale.set(3, 0.66, 1);
        const p = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.8, 0.1), pole); p.position.set(x, 1.4, z);
        group.add(sp, p); placed++;
        break;
      }
    }
  }
  return group;
}
