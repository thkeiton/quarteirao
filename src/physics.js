// Colisão, raios e busca de caminho sobre a grade.
import { passable } from './world.js';

export const RADIUS = 0.3;

function heightAt(w, i, j) { // altura para colisão: fora do mapa e água são intransponíveis
  if (i < 0 || j < 0 || i >= w.N || j >= w.N) return 99;
  const k = j * w.N + i;
  return w.water[k] ? 99 : w.H[k];
}

function blocked(w, x, y, z) {
  for (let j = Math.floor(z - RADIUS); j <= Math.floor(z + RADIUS); j++)
    for (let i = Math.floor(x - RADIUS); i <= Math.floor(x + RADIUS); i++)
      if (heightAt(w, i, j) > y + 0.2) return true;
  return false;
}

export function floorAt(w, x, y, z) {
  let f = 0;
  for (let j = Math.floor(z - RADIUS); j <= Math.floor(z + RADIUS); j++)
    for (let i = Math.floor(x - RADIUS); i <= Math.floor(x + RADIUS); i++) {
      const h = heightAt(w, i, j);
      if (h <= y + 0.2 && h > f) f = h;
    }
  return f;
}

// e: {x,y,z,vy,onGround}
export function moveEntity(w, e, dx, dz, dt) {
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / 0.2));
  for (let s = 0; s < steps; s++) {
    if (dx && !blocked(w, e.x + dx / steps, e.y, e.z)) e.x += dx / steps;
    if (dz && !blocked(w, e.x, e.y, e.z + dz / steps)) e.z += dz / steps;
  }
  e.vy -= 20 * dt;
  let ny = e.y + e.vy * dt;
  const floor = floorAt(w, e.x, e.y, e.z);
  e.onGround = ny <= floor;
  if (e.onGround) { ny = floor; e.vy = 0; }
  e.y = ny;
}

// Raio contra o mundo (DDA). Retorna a distância até o primeiro bloco ou chão, ou maxDist.
export function raycast(w, ox, oy, oz, dx, dy, dz, maxDist) {
  let i = Math.floor(ox), j = Math.floor(oz), t = 0;
  const si = dx > 0 ? 1 : -1, sj = dz > 0 ? 1 : -1;
  const tdx = dx ? Math.abs(1 / dx) : Infinity, tdz = dz ? Math.abs(1 / dz) : Infinity;
  let tx = dx ? (dx > 0 ? i + 1 - ox : ox - i) * tdx : Infinity;
  let tz = dz ? (dz > 0 ? j + 1 - oz : oz - j) * tdz : Infinity;
  while (t < maxDist) {
    const exit = Math.min(tx, tz, maxDist);
    const inside = i >= 0 && j >= 0 && i < w.N && j < w.N;
    const h = inside ? w.H[j * w.N + i] : 4;
    const y0 = oy + dy * t, y1 = oy + dy * exit;
    if (h > 0) {
      if (y0 < h) return t;
      if (y1 < h) return (h - oy) / dy;
    }
    if (y1 < 0) return Math.min(maxDist, -oy / dy);
    if (!inside) return t;
    t = exit;
    if (tx < tz) { tx += tdx; i += si; } else { tz += tdz; j += sj; }
  }
  return maxDist;
}

export function lineOfSight(w, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dx, dy, dz);
  return d < 0.01 || raycast(w, a.x, a.y, a.z, dx / d, dy / d, dz / d, d) >= d - 0.05;
}

// A* 8 direções. Retorna lista de células (sem a inicial) ou [] se não houver caminho.
export function findPath(w, start, goal, limit = 40000) {
  const { N } = w;
  if (start === goal) return [];
  const gx = goal % N, gz = (goal / N) | 0;
  const g = new Map([[start, 0]]), from = new Map(), heap = [[0, start]];
  const push = (f, k) => {
    heap.push([f, k]);
    let c = heap.length - 1;
    while (c > 0) { const p = (c - 1) >> 1; if (heap[p][0] <= f) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      for (let p = 0; ;) {
        let c = 2 * p + 1;
        if (c >= heap.length) break;
        if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
        if (heap[p][0] <= heap[c][0]) break;
        [heap[p], heap[c]] = [heap[c], heap[p]]; p = c;
      }
    }
    return top;
  };
  const ok = (i, j) => i >= 0 && j >= 0 && i < N && j < N && passable(w, j * N + i);
  let best = start, bestH = Infinity, n = 0;
  while (heap.length && n++ < limit) {
    const k = pop()[1];
    if (k === goal) { best = k; break; }
    const i = k % N, j = (k / N) | 0;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      if (!ok(i + di, j + dj) || (di && dj && (!ok(i + di, j) || !ok(i, j + dj)))) continue;
      const m = k + dj * N + di;
      // penaliza andar rente às paredes
      const wall = !ok(i + di + 1, j + dj) || !ok(i + di - 1, j + dj) || !ok(i + di, j + dj + 1) || !ok(i + di, j + dj - 1);
      const cost = g.get(k) + (di && dj ? 1.414 : 1) + (wall ? 0.8 : 0);
      if (cost >= (g.get(m) ?? Infinity)) continue;
      g.set(m, cost); from.set(m, k);
      const h = Math.hypot(gx - i - di, gz - j - dj);
      if (h < bestH) { bestH = h; best = m; }
      push(cost + h * 1.15, m);
    }
  }
  const path = [];
  for (let k = best; k !== start && k !== undefined; k = from.get(k)) path.push(k);
  return path.reverse();
}
