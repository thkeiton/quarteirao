// Iluminação "assada" nos vértices: sol/lua com sombras, luz do céu e postes à noite.
import { KIND } from './world.js';

export const TIMES = {
  dia:   { dir: [0.45, 0.78, 0.36], sun: [0.78, 0.70, 0.55], amb: [0.50, 0.56, 0.70], top: 0x3f86e0, horizon: 0xbfe2ff, fog: [60, 250], cloud: 0xffffff },
  tarde: { dir: [0.80, 0.40, 0.30], sun: [1.25, 0.66, 0.30], amb: [0.42, 0.37, 0.56], top: 0x4a4f9c, horizon: 0xffb070, fog: [50, 235], cloud: 0xffc9a0 },
  noite: { dir: [-0.40, 0.75, -0.42], sun: [0.11, 0.15, 0.28], amb: [0.13, 0.16, 0.30], top: 0x070b1c, horizon: 0x1d2a52, fog: [40, 170], cloud: 0x2c3658 },
};

export function makeLight(world, time, shadows) {
  const { N, H, kind } = world, cfg = TIMES[time] || TIMES.dia;
  const len = Math.hypot(...cfg.dir), [sx, sy, sz] = cfg.dir.map(v => v / len);
  const occ = Float32Array.from(H);
  for (const p of world.props) // copa das árvores também faz sombra
    if (p.type === KIND.TREE)
      for (let j = p.z - 1; j <= p.z + 1; j++) for (let i = p.x - 1; i <= p.x + 1; i++)
        if (i >= 0 && j >= 0 && i < N && j < N) occ[j * N + i] = Math.max(occ[j * N + i], 4.6);
  let top = 0;
  for (let k = 0; k < occ.length; k++) if (occ[k] > top) top = occ[k];
  const hor = Math.hypot(sx, sz), ux = sx / hor, uz = sz / hor, rise = sy / hor;

  // 1 = sol, 0 = sombra. `skip` ignora o próprio objeto (carros, árvores, caixas).
  function visible(x, y, z, skip = 0.2) {
    if (!shadows) return 1;
    for (let t = skip; t < 48; t += t < 8 ? 0.45 : 1) {
      const py = y + rise * t;
      if (py > top) return 1;
      const i = Math.floor(x + ux * t), j = Math.floor(z + uz * t);
      if (i < 0 || j < 0 || i >= N || j >= N) return 1;
      if (occ[j * N + i] > py) return 0;
    }
    return 1;
  }

  const lamps = new Map(), CELL = 10;
  function addLamp(x, y, z) {
    const key = ((x / CELL) | 0) + ((z / CELL) | 0) * 1000;
    (lamps.get(key) || lamps.set(key, []).get(key)).push([x, y, z]);
  }
  function lampAt(x, y, z, nx, ny, nz) {
    if (time !== 'noite') return 0;
    let v = 0;
    const cx = (x / CELL) | 0, cz = (z / CELL) | 0;
    for (let b = cz - 1; b <= cz + 1; b++) for (let a = cx - 1; a <= cx + 1; a++)
      for (const [lx, ly, lz] of lamps.get(a + b * 1000) || []) {
        const dx = lx - x, dy = ly - y, dz = lz - z, d = Math.hypot(dx, dy, dz);
        if (d >= 10) continue;
        const f = 1 - d / 10;
        v += f * f * (ny === undefined ? 1 : Math.max(0.25, (dx * nx + dy * ny + dz * nz) / (d || 1)));
      }
    return Math.min(1.6, v * 2.4);
  }

  // Cor da luz em um ponto de uma face com normal (nx,ny,nz). Escreve em `out`.
  function shade(out, x, y, z, nx, ny, nz, skip, ao) {
    const facing = nx * sx + ny * sy + nz * sz;
    const sun = facing > 0 ? facing * visible(x, y, z, skip) : 0;
    const sky = 0.86 + ny * 0.14 - Math.abs(nx) * 0.1;
    const lamp = lampAt(x, y, z, nx, ny, nz);
    out[0] = (cfg.amb[0] * sky + cfg.sun[0] * sun + lamp * 1.0) * ao;
    out[1] = (cfg.amb[1] * sky + cfg.sun[1] * sun + lamp * 0.72) * ao;
    out[2] = (cfg.amb[2] * sky + cfg.sun[2] * sun + lamp * 0.38) * ao;
    return out;
  }

  // Tom aplicado a bonecos e objetos móveis.
  function tint(color, x, y, z) {
    const vis = visible(x, y + 1.2, z, 0.3), lamp = lampAt(x, y + 1, z);
    const k = time === 'noite' ? [0.34, 0.38, 0.58] : time === 'tarde' ? (vis ? [1.12, 0.86, 0.68] : [0.6, 0.55, 0.72]) : (vis ? [1.08, 1.05, 0.98] : [0.66, 0.7, 0.84]);
    color.setRGB(k[0] + lamp * 0.8, k[1] + lamp * 0.56, k[2] + lamp * 0.3);
  }

  return { cfg, time, dir: [sx, sy, sz], shade, tint, visible, addLamp };
}
