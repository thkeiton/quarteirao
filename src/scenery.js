// Monta a cena completa (cidade + céu + água) e anima o que se mexe.
import * as THREE from 'three';
import { makeAtlas, makeSignAtlas, makeGlow, makeWaterTexture } from './textures.js';
import { makeLight } from './light.js';
import { buildCity, buildWater, buildSigns } from './mesh.js';
import { rng } from './world.js';

let atlas, glowTex, waterTex;
export const glowTexture = () => (glowTex ||= makeGlow());

export function disposeScene(scene) {
  scene?.traverse(o => {
    if (o.userData.keep) return;
    o.geometry?.dispose();
    const m = o.material;
    if (m && !Array.isArray(m) && !m.userData.keep) {
      if (m.map && m.map !== atlas && m.map !== glowTex && m.map !== waterTex) m.map.dispose();
      m.dispose();
    }
  });
}

export function createScene(world, { time = 'dia', quality = 'alta', sign = '', anisotropy = 4 } = {}) {
  atlas ||= makeAtlas(anisotropy);
  waterTex ||= makeWaterTexture();
  const detail = quality === 'baixa' ? 0 : quality === 'media' ? 1 : 2;
  const light = makeLight(world, time, detail > 0), cfg = light.cfg, N = world.N;
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(cfg.horizon, ...cfg.fog);
  scene.background = new THREE.Color(cfg.horizon);
  const materials = {
    solid: new THREE.MeshBasicMaterial({ map: atlas, vertexColors: true }),
    cutout: new THREE.MeshBasicMaterial({ map: atlas, vertexColors: true, alphaTest: 0.45 }),
    sign: new THREE.MeshBasicMaterial({ map: makeSignAtlas(sign), vertexColors: true }),
  };
  const city = buildCity(world, light, materials, { detail });
  scene.add(city.group, buildSigns(world, time));

  const waterTint = time === 'noite' ? 0x39446b : time === 'tarde' ? 0xffb98c : 0xffffff;
  const water = buildWater(world, new THREE.MeshBasicMaterial({ map: waterTex, color: waterTint }));
  if (water) scene.add(water);
  const under = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0x4d6b3f).multiplyScalar(time === 'noite' ? 0.12 : time === 'tarde' ? 0.6 : 0.9) }));
  under.rotation.x = -Math.PI / 2; under.position.set(N / 2, -0.55, N / 2); scene.add(under);

  if (city.glows.length) { // halo dos postes
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(city.glows, 3));
    scene.add(new THREE.Points(g, new THREE.PointsMaterial({ map: glowTexture(), color: 0xffc56a, size: 2.6, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
  }

  // céu em degradê que acompanha a câmera
  const sky = new THREE.Group(); scene.add(sky);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(420, 24, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(cfg.top) }, horizon: { value: new THREE.Color(cfg.horizon) }, sunDir: { value: new THREE.Vector3(...light.dir) }, glow: { value: new THREE.Color(time === 'noite' ? 0x35406e : time === 'tarde' ? 0xff7a30 : 0xfff2c0) } },
    vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 top, horizon, sunDir, glow; varying vec3 d;
      void main(){ float h = clamp(d.y * 1.7, 0.0, 1.0); vec3 c = mix(horizon, top, pow(h, 0.65));
        float s = max(dot(normalize(d), sunDir), 0.0); c += glow * (pow(s, 12.0) * 0.28 + pow(s, 180.0) * 0.5);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  dome.renderOrder = -10; dome.frustumCulled = false; sky.add(dome);
  const sun = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshBasicMaterial({ color: time === 'noite' ? 0xdfe6ff : time === 'tarde' ? 0xffc36b : 0xfff6c2, fog: false }));
  sun.position.set(...light.dir).multiplyScalar(380); sun.lookAt(0, 0, 0); sky.add(sun);
  const rand = rng(5);
  if (time === 'noite') {
    const pts = [];
    for (let i = 0; i < 700; i++) {
      const a = rand() * Math.PI * 2, y = 0.08 + rand() * 0.9, r = Math.sqrt(1 - y * y);
      pts.push(Math.cos(a) * r * 400, y * 400, Math.sin(a) * r * 400);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    sky.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, fog: false })));
  }
  // morros em blocos no horizonte
  const hillColor = new THREE.Color(cfg.horizon).lerp(new THREE.Color(time === 'noite' ? 0x05070f : 0x2f5b46), 0.42);
  const hill = new THREE.MeshBasicMaterial({ color: hillColor, fog: false });
  const box = new THREE.BoxGeometry(1, 1, 1), hills = new THREE.InstancedMesh(box, hill, 180), m = new THREE.Matrix4();
  for (let i = 0; i < 180; i++) {
    const a = i / 180 * Math.PI * 2, h = 5 + Math.max(0, Math.sin(a * 3 + 1) * 16 + Math.sin(a * 7) * 7) + rand() * 4;
    m.makeRotationY(-a).scale(new THREE.Vector3(14, h, 15));
    m.setPosition(Math.cos(a) * 300, h / 2 - 3, Math.sin(a) * 300);
    hills.setMatrixAt(i, m);
  }
  hills.frustumCulled = false; hills.renderOrder = -9;
  const far = new THREE.Group(); far.add(hills); scene.add(far);

  const cloudMat = new THREE.MeshBasicMaterial({ color: cfg.cloud, fog: false, transparent: true, opacity: time === 'noite' ? 0.45 : 0.85 });
  const clouds = new THREE.InstancedMesh(box, cloudMat, 90);
  for (let i = 0; i < 90; i += 3) {
    const x = rand() * 800 - 400 + N / 2, z = rand() * 800 - 400 + N / 2, y = 85 + rand() * 20, w = 16 + rand() * 22, d = 10 + rand() * 14;
    for (let k = 0; k < 3; k++) {
      m.makeScale(w * (1 - k * 0.25), 2.5, d * (1 - k * 0.2));
      m.setPosition(x + (k - 1) * w * 0.35, y + (k === 1 ? 1.8 : 0), z + (k - 1) * 3);
      clouds.setMatrixAt(i + k, m);
    }
  }
  clouds.frustumCulled = false; scene.add(clouds);

  let t = 0;
  function update(dt, camera) {
    t += dt;
    sky.position.copy(camera.position);
    far.position.set(camera.position.x, 0, camera.position.z);
    clouds.position.x = ((t * 1.4 + 400) % 800) - 400;
    if (water) { waterTex.offset.set(t * 0.03, Math.sin(t * 0.5) * 0.08); water.position.y = Math.sin(t * 1.3) * 0.02; }
  }
  return { scene, light, update };
}
