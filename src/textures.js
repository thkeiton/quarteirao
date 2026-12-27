// Atlas de texturas pixeladas (32 px) desenhadas por código, além de placas de loja, brilho e água.
import * as THREE from 'three';
import { rng } from './world.js';

export const T = { ASPHALT: 0, SIDEWALK: 1, GRASS: 2, SAND: 3, DIRT: 4, PLASTER: 5, WINDOW: 6, DOOR: 7, ROOF: 8, CONCRETE: 9,
  BRICK: 10, CRATE: 11, LEAVES: 12, TRUNK: 13, LINE: 14, BARRIER: 15, PAINT: 16, GLASS: 17, DARK: 18, ZEBRA: 19, MOSAIC: 20,
  BARS: 21, LIT: 22, FIBRO: 23, BASE: 24, MANHOLE: 25, PATCH: 26, SHUTTER: 27, FROND: 28, TUFT: 29, FLOWER: 30, AWNING_R: 31,
  AWNING_G: 32, PALMTRUNK: 33, METAL: 34, WATERTANK: 35, POLE: 36, BLOOM: 37 };
const COLS = 8, ROWS = 8, SLOT = 64, PAD = 16, S = 32;

export function makeAtlas(anisotropy = 4) {
  const cv = document.createElement('canvas');
  cv.width = COLS * SLOT; cv.height = ROWS * SLOT;
  const g = cv.getContext('2d'), rand = rng(7);
  const tile = document.createElement('canvas'); tile.width = tile.height = S;
  const t = tile.getContext('2d');
  const clamp = v => Math.max(0, Math.min(255, v | 0));
  const rect = (c, x, y, w, h) => { t.fillStyle = c; t.fillRect(x, y, w, h); };
  const noise = (base, amp, step = 1) => {
    for (let y = 0; y < S; y += step) for (let x = 0; x < S; x += step) {
      const d = (rand() - 0.5) * amp;
      rect(`rgb(${base.map(v => clamp(v + d))})`, x, y, step, step);
    }
  };
  const speck = (color, n, w = 1, h = 1) => { for (let i = 0; i < n; i++) rect(color, (rand() * (S - w)) | 0, (rand() * (S - h)) | 0, w, h); };
  const walk = (color, x, y, n) => { for (let i = 0; i < n; i++) { rect(color, x, y, 1, 1); x += (rand() * 3 | 0) - 1; y += rand() < 0.8 ? 1 : 0; } };
  const plaster = () => { noise([232, 229, 222], 10, 2); noise2(); speck('rgba(255,255,255,.5)', 24); speck('rgba(120,110,95,.18)', 30, 2, 1); };
  const noise2 = () => { for (let i = 0; i < 9; i++) rect(`rgba(150,140,120,${0.04 + rand() * 0.06})`, rand() * 26 | 0, rand() * 26 | 0, 4 + rand() * 8 | 0, 3 + rand() * 6 | 0); };
  const frame = (glass, shine) => {
    rect('#4a4038', 5, 5, 22, 22); rect(glass, 7, 7, 18, 18); rect('#4a4038', 15, 7, 2, 18); rect(shine, 8, 9, 5, 2); rect(shine, 8, 12, 2, 4);
    rect(shine, 18, 9, 3, 1); rect('#f4f1ea', 4, 27, 24, 2); rect('rgba(0,0,0,.35)', 5, 29, 22, 1);
  };
  const leaves = (base, light) => {
    noise(base.map(v => v * 0.62), 20, 2);
    for (let i = 0; i < 95; i++) { const x = rand() * 30 | 0, y = rand() * 30 | 0, d = (rand() - 0.4) * 60; rect(`rgb(${base.map(v => clamp(v + d))})`, x, y, 3, 2); rect(light, x, y, 1, 1); }
  };
  const awning = c => { for (let x = 0; x < S; x += 8) { rect(c, x, 0, 4, S); rect('#f4efe4', x + 4, 0, 4, S); } rect('rgba(0,0,0,.25)', 0, 27, S, 5); };
  const draw = {
    ASPHALT: () => { noise([72, 74, 79], 16); speck('#8d8f93', 34); speck('#3e4045', 40); },
    PATCH: () => { noise([70, 72, 77], 16); rect('rgba(20,20,22,.28)', 4, 6, 20, 17); speck('#8d8f93', 26); walk('#2e3034', 10, 0, 34); walk('#35373b', 24, 10, 18); },
    SIDEWALK: () => { noise([172, 167, 157], 14); speck('#948f84', 30); for (const v of [0, 16]) { rect('#807b71', v, 0, 1, S); rect('#807b71', 0, v, S, 1); rect('#c3beb2', v + 1, 0, 1, S); rect('#c3beb2', 0, v + 1, S, 1); } },
    MOSAIC: () => { // calçada portuguesa em ondas
      for (let y = 0; y < S; y += 2) for (let x = 0; x < S; x += 2) {
        const dark = ((y + Math.round(Math.sin(x / S * Math.PI * 2) * 5) + 64) % 16) < 7, d = (rand() - 0.5) * 30;
        rect(`rgb(${(dark ? [62, 60, 58] : [214, 208, 196]).map(v => clamp(v + d))})`, x, y, 2, 2);
      } },
    GRASS: () => { noise([80, 142, 56], 30, 2); for (let i = 0; i < 70; i++) rect(rand() < 0.5 ? '#6fb94a' : '#3f7a2c', rand() * 31 | 0, rand() * 29 | 0, 1, 2 + (rand() * 2 | 0)); speck('#c9d96a', 6); },
    SAND: () => { noise([218, 197, 140], 20); speck('#b89a62', 30); speck('#f4e6bd', 24); },
    DIRT: () => { noise([140, 116, 90], 13, 2); speck('#75604a', 16, 2, 2); speck('#a9957a', 10, 2, 1); },
    PLASTER: plaster,
    BASE: () => { plaster(); const gr = t.createLinearGradient(0, 12, 0, S); gr.addColorStop(0, 'rgba(96,76,54,0)'); gr.addColorStop(1, 'rgba(96,76,54,.5)'); t.fillStyle = gr; t.fillRect(0, 12, S, 20); rect('rgba(60,50,40,.45)', 0, 28, S, 4); },
    WINDOW: () => { plaster(); frame('#2c415c', '#8fb4d8'); },
    BARS: () => { plaster(); frame('#26384f', '#7fa0c0'); for (let x = 8; x < 26; x += 4) rect('#d9d9d6', x, 6, 1, 20); rect('#d9d9d6', 6, 13, 20, 1); rect('#d9d9d6', 6, 19, 20, 1); },
    LIT: () => { rect('#ffd97a', 0, 0, S, S); noise([255, 214, 120], 26, 4); rect('#fff1c4', 3, 3, 10, 8); rect('#7a5a2c', 15, 0, 2, S); rect('#7a5a2c', 0, 15, S, 2); rect('rgba(150,80,30,.5)', 20, 20, 8, 12); },
    DOOR: () => { plaster(); rect('#3d2817', 5, 2, 22, 30); rect('#7d5334', 7, 4, 18, 28); for (const y of [7, 20]) { rect('#5e3c23', 10, y, 12, 9); rect('#93664a', 11, y + 1, 10, 1); } rect('#e8c35a', 21, 18, 2, 3); },
    SHUTTER: () => { noise([150, 156, 164], 8, 2); for (let y = 2; y < S; y += 4) { rect('#6d737b', 0, y, S, 1); rect('#c4cad1', 0, y + 1, S, 1); } rect('#4c5057', 13, 26, 6, 2); },
    ROOF: () => { noise([180, 84, 52], 22); for (let y = 0; y < S; y += 8) { for (let x = (y / 8) % 2 * 4; x < S; x += 8) { rect('#d6794f', x + 1, y + 1, 3, 6); rect('#8a3a24', x + 6, y, 2, 8); } rect('#6e2c1c', 0, y + 7, S, 1); } speck('#5c6b3a', 6, 2, 1); },
    FIBRO: () => { noise([150, 152, 150], 14); for (let x = 0; x < S; x += 8) { rect('#b9bbb8', x, 0, 3, S); rect('#7c7f7d', x + 5, 0, 2, S); } speck('#5f625f', 14, 2, 2); },
    CONCRETE: () => { noise([188, 188, 183], 12, 2); noise2(); speck('#8f8f8a', 16); },
    BRICK: () => { rect('#cfc5b4', 0, 0, S, S); for (let y = 0; y < S; y += 8) for (let x = (y / 8) % 2 * -8; x < S; x += 16) { const d = (rand() - 0.5) * 36; rect(`rgb(${clamp(174 + d)},${clamp(80 + d)},${clamp(54 + d)})`, x + 1, y + 1, 14, 6); rect('rgba(255,255,255,.18)', x + 1, y + 1, 14, 1); } speck('rgba(60,30,20,.4)', 26); },
    CRATE: () => { noise([174, 126, 68], 14); for (let y = 8; y < 28; y += 6) rect('#8a5f30', 4, y, 24, 1); for (let i = 4; i < 28; i++) { rect('#8f6432', i, i, 4, 2); rect('#c08d50', i, i, 4, 1); } for (const [x, y, w, h] of [[0, 0, S, 4], [0, 28, S, 4], [0, 0, 4, S], [28, 0, 4, S]]) rect('#6d4a24', x, y, w, h); for (const x of [1, 29]) for (const y of [1, 29]) rect('#d8d2c4', x, y, 2, 2); },
    LEAVES: () => leaves([62, 134, 48], '#9fd66a'),
    BLOOM: () => leaves([214, 214, 206], '#ffffff'),
    TRUNK: () => { noise([108, 78, 50], 18); for (let x = 2; x < S; x += 6) walk('#4a3320', x, 0, 40); speck('#8f6a46', 30, 1, 3); },
    PALMTRUNK: () => { noise([140, 116, 84], 14); for (let y = 0; y < S; y += 6) { rect('#6b5539', 0, y, S, 2); rect('#a78c66', 0, y + 2, S, 1); } },
    FROND: () => { t.clearRect(0, 0, S, S); rect('#2f7d32', 0, 14, S, 4); for (let x = 1; x < S; x += 3) { const l = 14 - x * 0.3 | 0; rect('#3f9b3a', x, 15 - l, 2, l); rect('#358a34', x, 17, 2, l); rect('#6cc24a', x, 15 - l, 1, l - 2); } },
    TUFT: () => { t.clearRect(0, 0, S, S); for (let i = 0; i < 17; i++) { let x = 3 + rand() * 26, h = 10 + rand() * 18; const lean = (rand() - 0.5) * 0.5; const c = rand() < 0.5 ? '#6db847' : '#4c9433'; for (let y = 0; y < h; y++) rect(c, x + lean * y | 0, S - 1 - y, 2, 1); } },
    FLOWER: () => { t.clearRect(0, 0, S, S); for (let i = 0; i < 6; i++) { const x = 3 + rand() * 24 | 0, y = 4 + rand() * 14 | 0; rect('#3f8a30', x + 2, y + 4, 2, S - y - 4); const c = ['#ff6b8b', '#ffd23f', '#ffffff', '#b46cff'][rand() * 4 | 0]; rect(c, x, y + 1, 6, 3); rect(c, x + 1, y, 4, 5); rect('#e8a200', x + 2, y + 1, 2, 2); } },
    LINE: () => { noise([72, 74, 79], 16); speck('#8d8f93', 26); rect('#e9c23a', 12, 0, 7, S); speck('rgba(72,74,79,.6)', 22); },
    ZEBRA: () => { noise([222, 222, 214], 14); speck('#9b9c98', 40, 2, 1); speck('#6a6c70', 10); },
    MANHOLE: () => { noise([72, 74, 79], 16); t.fillStyle = '#3a3c40'; t.beginPath(); t.arc(16, 16, 12, 0, 7); t.fill(); t.fillStyle = '#5a5d62'; t.beginPath(); t.arc(16, 16, 10, 0, 7); t.fill(); for (let y = 9; y < 25; y += 4) for (let x = 9; x < 25; x += 4) rect('#3a3c40', x, y, 2, 2); },
    BARRIER: () => { noise([198, 194, 186], 12); for (let y = 8; y < 24; y++) for (let x = 0; x < S; x++) rect(((x + y) >> 3) & 1 ? '#e05f2a' : '#f2efe8', x, y, 1, 1); rect('rgba(0,0,0,.2)', 0, 28, S, 4); },
    AWNING_R: () => awning('#c93b3b'),
    AWNING_G: () => awning('#2e8b57'),
    PAINT: () => { noise([228, 228, 228], 6, 2); rect('rgba(255,255,255,.8)', 0, 5, S, 2); rect('rgba(0,0,0,.16)', 0, 26, S, 6); },
    GLASS: () => { noise([54, 80, 108], 6, 2); for (let i = 0; i < 26; i++) { rect('#a9cbe6', 4 + i * 0.7 | 0, 26 - i, 4, 1); } rect('#20262c', 0, 0, S, 2); rect('#20262c', 15, 0, 2, S); },
    DARK: () => { noise([36, 36, 39], 10, 2); speck('#5a5a5e', 10); },
    METAL: () => { noise([168, 172, 178], 8); for (let y = 0; y < S; y += 3) rect('rgba(255,255,255,.14)', 0, y, S, 1); rect('#777c84', 0, 0, S, 2); },
    WATERTANK: () => { noise([52, 122, 204], 12, 2); for (const y of [6, 16, 26]) { rect('#2b6ab4', 0, y, S, 2); rect('#77b0ea', 0, y + 2, S, 1); } },
    POLE: () => { noise([156, 150, 140], 14); rect('#7d776d', 0, 0, 3, S); speck('#6e685f', 20, 2, 2); rect('#d7b23a', 8, 20, 16, 7); },
  };
  g.imageSmoothingEnabled = false;
  for (const [name, idx] of Object.entries(T)) {
    t.clearRect(0, 0, S, S);
    draw[name]();
    const x = (idx % COLS) * SLOT + PAD, y = ((idx / COLS) | 0) * SLOT + PAD;
    // bordas estendidas evitam vazamento entre texturas nos mipmaps
    for (const [sx, sy, sw, sh, dx, dy, dw, dh] of [[0, 0, 1, S, -PAD, 0, PAD, S], [S - 1, 0, 1, S, S, 0, PAD, S], [0, 0, S, 1, 0, -PAD, S, PAD], [0, S - 1, S, 1, 0, S, S, PAD]])
      g.drawImage(tile, sx, sy, sw, sh, x + dx, y + dy, dw, dh);
    g.drawImage(tile, x, y);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

export function uvRect(idx) {
  const W = COLS * SLOT, H = ROWS * SLOT, x = (idx % COLS) * SLOT + PAD, y = ((idx / COLS) | 0) * SLOT + PAD;
  return [x / W, 1 - (y + S) / H, (x + S) / W, 1 - y / H];
}

export const SHOPS = ['PADARIA', 'MERCADINHO', 'FARMÁCIA', 'LANCHONETE', 'AÇAÍ', 'BARBEARIA', 'SORVETERIA', 'PAPELARIA', 'OFICINA', 'TAPIOCA', 'LOTERIA', 'FEIRINHA', 'PASTELARIA', 'ÓTICA', 'PET SHOP', 'CUSCUZ'];

// 16 placas em uma textura; a do jogador (se houver) ocupa várias posições.
export function makeSignAtlas(custom) {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512;
  const g = cv.getContext('2d'), colors = ['#b3261e', '#12458f', '#1f7a43', '#f2b705', '#6a2c91', '#e8641a', '#0f766e', '#2b2d33'];
  for (let i = 0; i < 16; i++) {
    const x = (i % 4) * 256, y = ((i / 4) | 0) * 128, bg = colors[(i * 3) % colors.length];
    const text = custom && i % 4 === 1 ? custom.toUpperCase() : SHOPS[i];
    g.fillStyle = bg; g.fillRect(x, y, 256, 128);
    g.strokeStyle = '#fff8e6'; g.lineWidth = 6; g.strokeRect(x + 7, y + 7, 242, 114);
    g.fillStyle = bg === '#f2b705' ? '#2b2d33' : '#fff8e6'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '900 46px "Trebuchet MS", sans-serif'; g.fillText(text, x + 128, y + 66, 222);
  }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  return tex;
}
export const signUv = i => [(i % 4) / 4, 1 - (((i / 4) | 0) + 1) / 4, (i % 4 + 1) / 4, 1 - ((i / 4) | 0) / 4];

export function makeGlow() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const g = cv.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(cv);
}

export function makeWaterTexture() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64;
  const g = cv.getContext('2d'), rand = rng(21);
  g.fillStyle = '#2e74b8'; g.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 110; i++) { g.fillStyle = ['#3f8cd0', '#2766a6', '#7fc0ee', '#3884c8'][rand() * 4 | 0]; g.fillRect(rand() * 60 | 0, rand() * 62 | 0, 4 + rand() * 10 | 0, 2); }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.NearestFilter; tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
