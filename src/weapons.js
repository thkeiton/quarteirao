import * as THREE from 'three';
import { merged } from './boxes.js';

export const WEAPONS = {
  knife:   { name: 'Faca', slot: 3, price: 0, dmg: 55, delay: 0.55, mag: 0, reserve: 0, spread: 0, kick: 0, range: 2.1, speed: 1.12, snd: 'knife' },
  pistol:  { name: 'Pistola', slot: 2, price: 0, dmg: 28, delay: 0.17, mag: 15, reserve: 60, reload: 1.5, spread: 0.012, kick: 0.014, range: 200, speed: 1.05, snd: 'pistol' },
  smg:     { name: 'Submetralhadora', slot: 1, price: 1200, dmg: 22, delay: 0.075, mag: 30, reserve: 120, reload: 2.0, spread: 0.022, kick: 0.009, range: 200, auto: true, speed: 1.0, snd: 'smg' },
  rifle:   { name: 'Fuzil', slot: 1, price: 2700, dmg: 34, delay: 0.1, mag: 30, reserve: 90, reload: 2.5, spread: 0.009, kick: 0.016, range: 300, auto: true, speed: 0.92, snd: 'rifle' },
  sniper:  { name: 'Precisão', slot: 1, price: 3800, dmg: 105, delay: 1.35, mag: 5, reserve: 20, reload: 3.0, spread: 0.06, kick: 0.07, range: 500, speed: 0.85, scope: true, snd: 'sniper' },
};

// posição da boca do cano (para o clarão) e da janela de ejeção, no espaço do modelo
export const MUZZLE = { pistol: -0.3, smg: -0.56, rifle: -0.8, sniper: -1.0 };

const metal = 0x4a4f57, steel = 0x6d737c, dark = 0x23252a, black = 0x141519, wood = 0x95602f, wood2 = 0x7a4a22, skin = 0xc68a5e, glove = 0x2a2d33, sleeve = 0x3b6ea5, cuff = 0x24476e;

// Modelos em blocos da arma na mão. `mag` é separado para animar a recarga.
export function viewModel(id) {
  const g = new THREE.Group();
  let parts = [], mag = [];
  const b = (w, h, d, x, y, z, c, rx, ry) => parts.push([w, h, d, x, y, z, c, rx, ry]);
  const m = (w, h, d, x, y, z, c, rx) => mag.push([w, h, d, x, y, z, c, rx]);
  const rightHand = () => { b(0.1, 0.1, 0.11, 0.0, -0.1, 0.07, glove); b(0.035, 0.035, 0.09, -0.04, -0.055, 0.02, skin); b(0.085, 0.085, 0.08, 0.02, -0.12, 0.15, cuff); b(0.09, 0.09, 0.34, 0.06, -0.15, 0.35, sleeve, 0.1, 0.12); };
  const leftHand = z => { b(0.085, 0.065, 0.1, -0.033, -0.052, z, skin); b(0.03, 0.06, 0.085, 0.048, -0.01, z, skin); b(0.09, 0.09, 0.05, -0.055, -0.085, z + 0.075, cuff, 0.3, -0.55); b(0.075, 0.075, 0.32, -0.125, -0.12, z + 0.17, sleeve, 0.3, -0.55); };

  if (id === 'knife') {
    b(0.022, 0.085, 0.3, 0, 0.035, -0.22, 0xcfd8e0); b(0.024, 0.02, 0.3, 0, 0.082, -0.22, 0xf2f6f9); b(0.022, 0.05, 0.08, 0, 0.02, -0.4, 0xcfd8e0, 0.5);
    b(0.06, 0.13, 0.03, 0, 0.02, -0.06, steel); b(0.05, 0.065, 0.15, 0, 0, 0.03, black); for (const z of [-0.01, 0.03, 0.07]) b(0.056, 0.07, 0.012, 0, 0, z, metal);
    rightHand();
  } else if (id === 'pistol') {
    b(0.072, 0.07, 0.32, 0, 0.05, -0.11, steel); b(0.064, 0.035, 0.26, 0, 0.0, -0.09, dark); for (let i = 0; i < 4; i++) b(0.076, 0.05, 0.008, 0, 0.055, 0.0 + i * 0.012, dark);
    b(0.018, 0.024, 0.02, 0, 0.096, -0.25, black); b(0.05, 0.022, 0.022, 0, 0.096, 0.02, black); b(0.035, 0.035, 0.02, 0, 0.05, -0.275, black);
    b(0.062, 0.15, 0.085, 0, -0.075, 0.025, dark, -0.22); b(0.03, 0.016, 0.09, 0, -0.045, -0.07, black);
    m(0.052, 0.04, 0.075, 0, -0.165, 0.045, metal);
    rightHand();
  } else if (id === 'smg') {
    b(0.085, 0.11, 0.4, 0, 0.03, -0.13, dark); b(0.07, 0.03, 0.36, 0, 0.098, -0.12, metal); b(0.046, 0.046, 0.18, 0, 0.04, -0.42, steel); b(0.064, 0.064, 0.05, 0, 0.04, -0.52, black);
    b(0.03, 0.05, 0.03, 0, 0.13, -0.28, black); b(0.055, 0.045, 0.03, 0, 0.128, 0.03, black); b(0.062, 0.14, 0.075, 0, -0.085, 0.04, black, -0.2); b(0.05, 0.05, 0.18, 0, 0.01, 0.17, metal); b(0.06, 0.11, 0.04, 0, -0.01, 0.27, black);
    m(0.052, 0.21, 0.075, 0, -0.125, -0.13, metal, 0.08);
    rightHand(); leftHand(-0.28);
  } else if (id === 'rifle') {
    b(0.085, 0.1, 0.34, 0, 0.035, -0.08, metal); b(0.066, 0.03, 0.3, 0, 0.1, -0.08, dark); b(0.092, 0.085, 0.24, 0, 0.022, -0.37, wood); for (const z of [-0.31, -0.37, -0.43]) b(0.096, 0.02, 0.02, 0, 0.022, z, wood2);
    b(0.04, 0.04, 0.3, 0, 0.045, -0.63, dark); b(0.03, 0.03, 0.2, 0, 0.09, -0.55, steel); b(0.052, 0.052, 0.07, 0, 0.045, -0.76, black);
    b(0.016, 0.075, 0.022, 0, 0.11, -0.69, black); b(0.05, 0.035, 0.03, 0, 0.125, -0.19, black);
    b(0.064, 0.13, 0.075, 0, -0.08, 0.05, black, -0.28); b(0.07, 0.095, 0.2, 0, 0.005, 0.19, wood, 0.08); b(0.074, 0.14, 0.08, 0, -0.015, 0.31, wood); b(0.076, 0.15, 0.02, 0, -0.015, 0.355, black);
    m(0.055, 0.12, 0.09, 0, -0.085, -0.13, dark, 0.2); m(0.055, 0.1, 0.09, 0, -0.18, -0.165, dark, 0.45);
    rightHand(); leftHand(-0.38);
  } else if (id === 'sniper') {
    const green = 0x55663f, green2 = 0x3f4d2e;
    b(0.085, 0.1, 0.52, 0, 0.02, -0.16, green); b(0.07, 0.05, 0.28, 0, -0.03, -0.46, green2); b(0.036, 0.036, 0.52, 0, 0.042, -0.7, dark); b(0.055, 0.055, 0.08, 0, 0.042, -0.95, black);
    b(0.062, 0.062, 0.3, 0, 0.14, -0.12, black); b(0.088, 0.088, 0.07, 0, 0.14, -0.28, black); b(0.078, 0.078, 0.06, 0, 0.14, 0.05, black); b(0.05, 0.05, 0.005, 0, 0.14, -0.318, 0x6fb4e8);
    b(0.03, 0.05, 0.03, 0, 0.09, -0.2, metal); b(0.03, 0.05, 0.03, 0, 0.09, -0.03, metal); b(0.09, 0.022, 0.022, 0.08, 0.05, 0.0, steel); b(0.028, 0.028, 0.028, 0.13, 0.05, 0.0, black);
    b(0.064, 0.12, 0.075, 0, -0.085, 0.03, black, -0.25); b(0.072, 0.13, 0.26, 0, -0.01, 0.23, green); b(0.076, 0.14, 0.02, 0, -0.01, 0.37, black);
    m(0.055, 0.09, 0.09, 0, -0.07, -0.14, dark);
    rightHand(); leftHand(-0.45);
  } else if (id === 'grenade') {
    b(0.11, 0.13, 0.11, 0, 0.02, -0.08, 0x55723a); b(0.116, 0.02, 0.116, 0, 0.02, -0.08, 0x3b5027); b(0.02, 0.134, 0.116, 0, 0.02, -0.08, 0x3b5027);
    b(0.06, 0.04, 0.06, 0, 0.102, -0.08, 0xb9bcc0); b(0.02, 0.09, 0.03, 0.045, 0.08, -0.08, 0x8d9096, 0, 0); b(0.05, 0.05, 0.012, -0.05, 0.12, -0.08, 0xe8c35a);
    rightHand();
  }
  g.add(merged(parts));
  if (mag.length) { const mm = merged(mag); g.add(mm); g.userData.mag = mm; }
  return g;
}
