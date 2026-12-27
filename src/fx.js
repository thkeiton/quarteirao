// Efeitos: partículas em bloco, traçantes, marcas de tiro, clarões e fumaça. Tudo reaproveitado.
import * as THREE from 'three';
import { glowTexture } from './scenery.js';

const MAX = 600, DECALS = 90;
const tmp = new THREE.Object3D(), color = new THREE.Color();

export function createFx(scene, world) {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const cubes = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial(), MAX);
  const sparks = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }), MAX);
  const decals = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0x050505, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), DECALS);
  for (const m of [cubes, sparks, decals]) { m.frustumCulled = false; m.count = 0; scene.add(m); }
  cubes.setColorAt(0, color.set(0xffffff)); sparks.setColorAt(0, color);
  let parts = [], nextDecal = 0;
  const sprites = [], tracers = [];
  for (let i = 0; i < 40; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), transparent: true, depthWrite: false }));
    s.visible = false; scene.add(s); sprites.push({ s, life: 0 });
  }
  const beam = new THREE.BoxGeometry(1, 1, 1);
  for (let i = 0; i < 24; i++) {
    const m = new THREE.Mesh(beam, new THREE.MeshBasicMaterial({ color: 0xffdf80, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.visible = false; scene.add(m); tracers.push({ m, life: 0 });
  }
  let si = 0, ti = 0;

  const solidAt = (x, y, z) => y < 0 || (x >= 0 && z >= 0 && x < world.N && z < world.N && y < world.H[Math.floor(z) * world.N + Math.floor(x)]);

  function particle(x, y, z, c, { vx = 0, vy = 0, vz = 0, size = 0.07, life = 0.5, gravity = 12, glow = false } = {}) {
    if (parts.length >= MAX) parts.shift();
    parts.push({ x, y, z, vx, vy, vz, c, size, life, max: life, gravity, glow, spin: Math.random() * 6 });
  }
  function burst(p, c, n, { speed = 4, up = 3, size = 0.07, life = 0.5, gravity = 12, glow = false } = {}) {
    for (let i = 0; i < n; i++)
      particle(p.x, p.y, p.z, c, { vx: (Math.random() - 0.5) * speed, vy: Math.random() * up, vz: (Math.random() - 0.5) * speed,
        size: size * (0.6 + Math.random() * 0.8), life: life * (0.6 + Math.random() * 0.8), gravity, glow });
  }
  function sprite(x, y, z, c, size, life, { grow = 0, rise = 0, additive = true, opacity = 1 } = {}) {
    const e = sprites[si = (si + 1) % sprites.length];
    e.s.position.set(x, y, z); e.s.scale.setScalar(size); e.s.material.color.set(c);
    e.s.material.blending = additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    e.s.visible = true; Object.assign(e, { life, max: life, grow, rise, size, opacity });
  }
  function tracer(a, b) {
    const e = tracers[ti = (ti + 1) % tracers.length];
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, len = Math.hypot(dx, dy, dz);
    if (len < 0.5) return;
    e.m.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    e.m.scale.set(0.018, 0.018, len); e.m.lookAt(b.x, b.y, b.z);
    e.m.visible = true; e.life = 0.07;
  }
  // marca de tiro na face atingida
  function decal(p, size = 0.16) {
    let nx = 0, ny = 0, nz = 0;
    const fx = p.x - Math.round(p.x), fz = p.z - Math.round(p.z);
    if (p.y < 0.02) ny = 1;
    else if (Math.abs(fx) < 0.02) nx = solidAt(p.x + 0.05, p.y, p.z) ? -1 : 1;
    else if (Math.abs(fz) < 0.02) nz = solidAt(p.x, p.y, p.z + 0.05) ? -1 : 1;
    else ny = 1;
    tmp.position.set(p.x + nx * 0.012, p.y + ny * 0.012, p.z + nz * 0.012);
    tmp.lookAt(tmp.position.x + nx, tmp.position.y + ny, tmp.position.z + nz);
    tmp.scale.setScalar(size); tmp.updateMatrix();
    decals.setMatrixAt(nextDecal, tmp.matrix);
    nextDecal = (nextDecal + 1) % DECALS;
    decals.count = Math.min(DECALS, decals.count + 1);
    decals.instanceMatrix.needsUpdate = true;
  }
  function impact(p, ground) {
    const c = ground ? 0x8d8478 : 0xd8cfbd;
    burst(p, c, 5, { speed: 2.5, up: 2.5, size: 0.055 });
    burst(p, 0xffd27a, 3, { speed: 5, up: 3, size: 0.03, life: 0.18, glow: true });
    sprite(p.x, p.y, p.z, 0xbdb5a6, 0.25, 0.35, { grow: 1.6, rise: 0.5, additive: false, opacity: 0.55 });
    decal(p);
  }
  function explosion(p) {
    sprite(p.x, p.y + 0.5, p.z, 0xfff0b0, 6, 0.16, { grow: 25 });
    sprite(p.x, p.y + 0.8, p.z, 0xff7a20, 4, 0.45, { grow: 6 });
    burst(p, 0xffa62b, 50, { speed: 11, up: 8, size: 0.14, life: 0.55, glow: true });
    burst(p, 0x4a4540, 40, { speed: 9, up: 9, size: 0.13, life: 0.9 });
    for (let i = 0; i < 9; i++)
      sprite(p.x + (Math.random() - 0.5) * 2.5, p.y + Math.random() * 1.5, p.z + (Math.random() - 0.5) * 2.5, 0x4d4a47, 1.4, 1.2 + Math.random(), { grow: 1.3, rise: 0.9, additive: false, opacity: 0.7 });
    decal({ x: p.x, y: 0.001, z: p.z }, 3.2);
  }

  function update(dt) {
    let n = 0, m = 0;
    parts = parts.filter(p => (p.life -= dt) > 0);
    for (const p of parts) {
      p.vy -= p.gravity * dt;
      const x = p.x + p.vx * dt, y = p.y + p.vy * dt, z = p.z + p.vz * dt;
      if (solidAt(x, y, z)) { p.vy *= -0.35; p.vx *= 0.5; p.vz *= 0.5; } else { p.x = x; p.y = y; p.z = z; }
      tmp.position.set(p.x, p.y, p.z); tmp.rotation.set(p.spin, p.spin * 0.7, 0);
      tmp.scale.setScalar(p.size * Math.min(1, p.life / p.max * 2)); tmp.updateMatrix();
      const mesh = p.glow ? sparks : cubes, i = p.glow ? m++ : n++;
      mesh.setMatrixAt(i, tmp.matrix); mesh.setColorAt(i, color.set(p.c));
    }
    cubes.count = n; sparks.count = m;
    for (const mesh of [cubes, sparks]) { mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; }
    for (const e of sprites) {
      if (!e.s.visible) continue;
      e.life -= dt;
      if (e.life <= 0) { e.s.visible = false; continue; }
      e.s.scale.setScalar(e.size + e.grow * (e.max - e.life)); e.s.position.y += e.rise * dt;
      e.s.material.opacity = e.opacity * (e.life / e.max);
    }
    for (const e of tracers) {
      if (!e.m.visible) continue;
      e.life -= dt;
      e.m.material.opacity = Math.max(0, e.life / 0.07);
      if (e.life <= 0) e.m.visible = false;
    }
  }
  function clear() {
    parts = []; decals.count = 0; nextDecal = 0; cubes.count = sparks.count = 0;
    for (const e of sprites) e.s.visible = false;
    for (const e of tracers) e.m.visible = false;
  }
  return { burst, particle, sprite, tracer, impact, explosion, decal, update, clear };
}
