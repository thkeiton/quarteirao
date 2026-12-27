// Caixas com sombreamento nas cores dos vértices.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const SHADE = [0.78, 0.62, 1.12, 0.48, 0.92, 0.74]; // +x, -x, +y, -y, +z, -z
const material = new THREE.MeshBasicMaterial({ vertexColors: true });
material.userData.keep = true;

export const actorMaterial = () => new THREE.MeshBasicMaterial({ vertexColors: true });

export function shadedGeometry(w, h, d, color) {
  const g = new THREE.BoxGeometry(w, h, d), c = new THREE.Color(color), col = [];
  for (const s of SHADE) for (let i = 0; i < 4; i++) col.push(c.r * s, c.g * s, c.b * s);
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.clearGroups();
  return g;
}

export function shadedBox(w, h, d, x, y, z, color) {
  const m = new THREE.Mesh(shadedGeometry(w, h, d, color), material); m.position.set(x, y, z);
  return m;
}

// Várias caixas [w,h,d,x,y,z,cor,rotX,rotY] em uma única malha (uma chamada de desenho).
export function merged(parts, mat = material) {
  const list = parts.map(([w, h, d, x, y, z, color, rx = 0, ry = 0]) => {
    const g = shadedGeometry(w, h, d, color);
    if (rx) g.rotateX(rx);
    if (ry) g.rotateY(ry);
    return g.translate(x, y, z);
  });
  const g = mergeGeometries(list);
  for (const l of list) l.dispose();
  return new THREE.Mesh(g, mat);
}
