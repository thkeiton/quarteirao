import * as THREE from 'three';
import { createScene, disposeScene } from './scenery.js';
import { createFx } from './fx.js';
import { buildWorld, passable } from './world.js';
import { moveEntity, raycast, lineOfSight } from './physics.js';
import { WEAPONS, MUZZLE, viewModel } from './weapons.js';
import { makeBody, thinkBot, EYE, DIFF } from './actors.js';
import { sound, initAudio, suspendAudio, resumeAudio } from './audio.js';
import { online } from './online.js';
import { ads } from './ads.js';
import { goFullscreen, keepAwake, onBack, isTouch } from './native.js';
import { loadMap, trainingMap } from './map.js';
import { initUI, ui, hud, drawRadar, drawFullMap, makeMapImage } from './ui.js';

const NAMES = ['Biu', 'Duda', 'Caju', 'Tico', 'Nina', 'Zeca', 'Lia', 'Beto', 'Jaca', 'Pipa', 'Cacau', 'Rafa', 'Mel', 'Juca', 'Tuca', 'Bela', 'Guga', 'Nando'];
const BUY = [['smg', '1'], ['rifle', '2'], ['sniper', '3'], ['vest', '4'], ['grenade', '5'], ['ammo', '6']];

const canvas = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.autoClear = false;
renderer.info.autoReset = false;
const camera = new THREE.PerspectiveCamera(74, 1, 0.05, 600);
const vmCamera = new THREE.PerspectiveCamera(60, 1, 0.01, 10);
const vmScene = new THREE.Scene();
let scene, stage, fx, backdrop = null;
const PIXELS = { alta: 2, media: 1.25, baixa: 1 };
let ratio = Math.min(devicePixelRatio, 1.5);
function setRatio(r) { ratio = r; renderer.setPixelRatio(r); renderer.setSize(innerWidth, innerHeight); }
const resize = () => {
  renderer.setPixelRatio(ratio);
  renderer.setSize(innerWidth, innerHeight);
  for (const c of [camera, vmCamera]) { c.aspect = innerWidth / innerHeight; c.updateProjectionMatrix(); }
};
addEventListener('resize', resize); resize();

const game = {
  running: false, paused: false, phase: 'menu', actors: [], time: 0, roundTime: 0, pathBudget: 0,
  options: null, world: null, player: null, score: [0, 0], round: 0, grenades: [],
};
const VM = { s: 0.7, x: 0.25, y: -0.235, z: -0.58 }; // tamanho e posição da arma na tela
const keys = new Set();
const feel = { shake: 0, land: 0, bob: 0, roll: 0, swayX: 0, swayY: 0, raise: 0, streak: 0, streakT: -9, ambient: 3, wasAir: false, fall: 0 };
const input = { fire: false, firePressed: false, aim: false, jx: 0, jz: 0, jump: false };

// ---------- jogador ----------
function newPlayer() {
  return { name: 'Você', team: 0, isPlayer: true, x: 0, y: 0, z: 0, vy: 0, yaw: 0, pitch: 0, hp: 100, armor: 0, alive: true,
    money: 800, owned: ['knife', 'pistol'], cur: 'pistol', last: 'knife', ammo: {}, grenades: 0, cool: 0, reloading: 0,
    recoil: 0, kills: 0, deaths: 0, lastShot: -9, speedNow: 0, crouch: false, stepAcc: 0 };
}
const fillAmmo = (p, id) => { const w = WEAPONS[id]; p.ammo[id] = { mag: w.mag, res: w.reserve }; };

let vm = null;
function equip(id) {
  const p = game.player;
  if (id !== 'grenade' && !p.owned.includes(id)) return;
  if (id === 'grenade' && !p.grenades) return;
  if (p.cur !== id) p.last = p.cur;
  p.cur = id; p.reloading = 0; p.cool = Math.max(p.cool, 0.25); input.aim = false;
  if (vm) { vmScene.remove(vm); vm.traverse(o => o.geometry?.dispose()); }
  vm = viewModel(id); vm.scale.setScalar(VM.s); vmScene.add(vm);
  feel.raise = 1;
}

function reload() {
  const p = game.player, w = WEAPONS[p.cur];
  if (!w || !w.mag || p.reloading > 0) return;
  const a = p.ammo[p.cur];
  if (a.mag >= w.mag || !a.res) return;
  p.reloading = w.reload; input.aim = false; sound('reload');
}

function buy(item) {
  const p = game.player;
  if (game.phase !== 'buy' || !p.alive) return hud.toast('A loja só abre no início da rodada');
  const price = item === 'vest' ? 650 : item === 'grenade' ? 300 : item === 'ammo' ? 200 : WEAPONS[item].price;
  const deny = m => { sound('no'); hud.toast(m); };
  if (item === 'vest' && p.armor >= 100) return deny('Colete já está completo');
  if (item === 'grenade' && p.grenades >= 2) return deny('Você já leva 2 granadas');
  if (WEAPONS[item] && p.owned.includes(item)) return deny('Você já tem essa arma');
  if (p.money < price) return deny('Dinheiro insuficiente');
  p.money -= price; sound('buy');
  if (item === 'vest') p.armor = 100;
  else if (item === 'grenade') p.grenades++;
  else if (item === 'ammo') { for (const id of p.owned) if (WEAPONS[id].mag) fillAmmo(p, id); }
  else {
    p.owned = p.owned.filter(id => WEAPONS[id].slot !== WEAPONS[item].slot);
    p.owned.push(item); fillAmmo(p, item); equip(item);
  }
  hud.shop(true, p);
}

// ---------- tiro e dano ----------
function rayBox(o, d, min, max) {
  let t0 = 0, t1 = Infinity;
  for (const k of ['x', 'y', 'z']) {
    const inv = 1 / (d[k] || 1e-9);
    let a = (min[k] - o[k]) * inv, b = (max[k] - o[k]) * inv;
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    if (t0 > t1) return Infinity;
  }
  return t0;
}

game.fire = (shooter, origin, dir, w) => {
  const weapon = w.name;
  online.shot(shooter, origin, dir, w);
  const wall = raycast(game.world, origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, w.range);
  let best = wall, victim = null, head = false;
  for (const a of game.actors) {
    if (a === shooter || !a.alive || a.team === shooter.team) continue;
    const low = a.crouch ? 0.45 : 0;
    const body = rayBox(origin, dir, { x: a.x - 0.34, y: a.y, z: a.z - 0.34 }, { x: a.x + 0.34, y: a.y + 1.4 - low, z: a.z + 0.34 });
    const hd = rayBox(origin, dir, { x: a.x - 0.24, y: a.y + 1.4 - low, z: a.z - 0.24 }, { x: a.x + 0.24, y: a.y + 1.9 - low, z: a.z + 0.24 });
    const t = Math.min(body, hd);
    if (t < best) { best = t; victim = a; head = hd < body; }
  }
  const end = { x: origin.x + dir.x * best, y: origin.y + dir.y * best, z: origin.z + dir.z * best };
  if (w.range > 5) {
    const side = shooter.isPlayer && !input.aim ? 0.16 : 0;
    const from = { x: origin.x + dir.x * 1.1 - Math.cos(shooter.yaw) * side, y: origin.y - 0.14 + dir.y * 1.1, z: origin.z + dir.z * 1.1 + Math.sin(shooter.yaw) * side };
    fx.tracer(from, end);
  }
  if (victim) {
    fx.burst(end, head ? 0xffe066 : 0xff8a3d, head ? 12 : 7, { speed: 3.5, size: 0.06, glow: head });
    const dealt = w.dmg * (head ? (w.scope ? 1.5 : 3) : 1), before = victim.hp;
    damage(victim, dealt, shooter, head, weapon);
    if (shooter.isPlayer) { hud.hitmarker(head); sound(head ? 'head' : 'hit'); damageNumber(end, before - victim.hp, head); }
  } else if (best < w.range) {
    if (w.range > 5) fx.impact(end, end.y < 0.05);
  }
  return victim;
};

const projected = new THREE.Vector3();
function damageNumber(pos, amount, head) {
  if (amount <= 0) return;
  projected.set(pos.x, pos.y + 0.25, pos.z).project(camera);
  if (projected.z < 1) hud.number((projected.x + 1) / 2 * innerWidth, (1 - projected.y) / 2 * innerHeight, amount, head);
}

function damage(a, amount, from, head, weapon) {
  if (online.claimHit(a, amount, head, weapon)) return; // convidado: quem decide é o anfitrião
  if (!a.alive || game.phase === 'over') return;
  online.hurt(a, from);
  if (a.armor > 0 && !head) { const soak = Math.min(a.armor, amount * 0.5); a.armor -= soak; amount -= soak; }
  a.hp -= Math.round(amount);
  if (a.isPlayer) {
    sound('hurt'); hud.pain();
    if (game.options.shake) feel.shake = Math.max(feel.shake, 0.12);
    if (from && from !== a) hud.damageFrom(Math.atan2(from.x - a.x, from.z - a.z) - a.yaw);
  } else if (from && from.team !== a.team) { a.lastSeen = { x: from.x, z: from.z }; a.path = []; a.repath = 0; }
  if (a.hp <= 0) kill(a, from, head, weapon);
}

const STREAK = ['', '', 'DUPLA!', 'TRIPLA!', 'QUÁDRUPLA!', 'IMPARÁVEL!'];
function kill(a, from, head, weapon) {
  online.killed(a, from, head, weapon);
  a.hp = 0; a.alive = false; a.deaths++;
  if (a.body) { a.deadT = 0; fx.burst({ x: a.x, y: a.y + 1, z: a.z }, a.team ? 0xd8432f : 0x2f6fe0, 22, { speed: 4.5, up: 4, size: 0.11, life: 0.7 }); }
  if (from && from !== a && from.team !== a.team) {
    from.kills++;
    if (from.isPlayer) {
      from.money += 300;
      feel.streak = game.time - feel.streakT < 5 ? feel.streak + 1 : 1;
      feel.streakT = game.time;
      const big = STREAK[Math.min(feel.streak, 5)];
      if (big) { hud.announce(big, head ? 'na cabeça' : ''); sound('streak'); }
      else if (head) hud.announce('NA CABEÇA!', a.name);
      else hud.announce('Abate', a.name, true);
    }
  }
  hud.feed(from, a, head, weapon);
}

// ---------- efeitos ----------
game.playAt = (name, a) => { const p = game.player; sound(name, Math.hypot(a.x - p.x, a.z - p.z)); };
game.muzzle = a => {
  const x = a.x + Math.sin(a.yaw) * 1.0 - Math.cos(a.yaw) * 0.11, z = a.z + Math.cos(a.yaw) * 1.0 + Math.sin(a.yaw) * 0.11;
  fx.sprite(x, a.y + 1.25, z, 0xffc860, 0.55, 0.06);
};

function throwGrenade() {
  const p = game.player;
  if (!p.grenades) return;
  p.grenades--;
  const d = lookDir(), m = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.26, 0.22), new THREE.MeshBasicMaterial({ color: 0x6f9a48 }));
  scene.add(m);
  const g = { m, x: p.x, y: p.y + EYE, z: p.z, vx: d.x * 15, vy: d.y * 15 + 3, vz: d.z * 15, t: 2 };
  game.grenades.push(g);
  online.grenade(g);
  p.cool = 0.8;
  hud.shop(false);
  if (!p.grenades) equip(p.owned.find(id => WEAPONS[id].slot === 1) || 'pistol');
}

// granada de outro jogador: só o visual; o dano é calculado por quem jogou
function ghostGrenade({ x, y, z, vx, vy, vz }) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.26, 0.22), new THREE.MeshBasicMaterial({ color: 0x6f9a48 }));
  scene.add(m);
  game.grenades.push({ m, x, y, z, vx, vy, vz, t: 2, ghost: true });
}

const removeGrenade = g => { scene.remove(g.m); g.m.geometry.dispose(); g.m.material.dispose(); };

function updateGrenades(dt) {
  const w = game.world;
  const solid = (x, y, z) => x < 0 || z < 0 || x >= w.N || z >= w.N || y < w.H[Math.floor(z) * w.N + Math.floor(x)];
  for (const g of [...game.grenades]) {
    g.t -= dt; g.vy -= 16 * dt;
    let n = g.x + g.vx * dt; if (solid(n, g.y, g.z)) g.vx *= -0.4; else g.x = n;
    n = g.z + g.vz * dt; if (solid(g.x, g.y, n)) g.vz *= -0.4; else g.z = n;
    n = g.y + g.vy * dt;
    if (n < 0.1 || solid(g.x, n, g.z)) { g.vy *= -0.35; g.vx *= 0.7; g.vz *= 0.7; } else g.y = n;
    g.m.position.set(g.x, g.y, g.z); g.m.rotation.x += dt * 8;
    if (Math.random() < dt * 30) fx.particle(g.x, g.y, g.z, 0xcfcfcf, { size: 0.05, life: 0.3, gravity: -1 });
    if (g.t > 0) continue;
    removeGrenade(g); game.grenades.splice(game.grenades.indexOf(g), 1);
    const c = { x: g.x, y: g.y + 0.2, z: g.z };
    game.playAt('boom', g);
    fx.explosion(c);
    if (game.options.shake) feel.shake = Math.max(feel.shake, 0.6 / (1 + Math.hypot(c.x - game.player.x, c.z - game.player.z) / 8));
    if (g.ghost) continue;
    for (const a of game.actors) {
      if (!a.alive || (a.team === 0 && !a.isPlayer)) continue;
      const chest = { x: a.x, y: a.y + 1, z: a.z }, d = Math.hypot(a.x - c.x, a.y + 1 - c.y, a.z - c.z);
      if (d < 7 && lineOfSight(w, c, chest)) damage(a, 120 * (1 - d / 8), game.player, false, 'Granada');
    }
  }
}

const lookDir = (sx = 0, sy = 0) => {
  const p = game.player, yaw = p.yaw + sx, pitch = p.pitch + p.recoil + sy;
  return { x: Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: Math.cos(yaw) * Math.cos(pitch) };
};

function playerShoot() {
  const p = game.player, w = WEAPONS[p.cur];
  if (p.cur === 'grenade') { if (input.firePressed) throwGrenade(); return; }
  if (p.reloading > 0 || p.cool > 0) return;
  if (!w.auto && !input.firePressed) return;
  if (w.mag) {
    const a = p.ammo[p.cur];
    if (!a.mag) { if (input.firePressed) sound('empty'); reload(); return; }
    a.mag--;
  }
  p.cool = w.delay;
  let spread = w.spread + p.recoil * 0.12;
  if (w.scope && input.aim) spread = 0.001;
  if (p.speedNow > 2.5) spread += 0.02;
  if (!p.onGround) spread += 0.05;
  if (p.crouch) spread *= 0.55;
  const r = () => (Math.random() - 0.5) * 2 * spread;
  p.lastShot = game.time;
  game.fire(p, { x: p.x, y: p.y + (p.crouch ? 1.05 : EYE), z: p.z }, lookDir(r(), r()), w);
  sound(w.snd);
  p.recoil = Math.min(0.18, p.recoil + w.kick);
  p.yaw += (Math.random() - 0.5) * w.kick * 0.5;
  if (vm) vm.userData.kick = 1;
  if (w.mag) flash();
  if (w.scope) input.aim = false;
  if (game.options.shake && w.snd === 'sniper') feel.shake = 0.18;
}
const flashGroup = new THREE.Group();
{
  const glow = c => new THREE.MeshBasicMaterial({ color: c, blending: THREE.AdditiveBlending, transparent: true, depthTest: false });
  for (const [w, h, c] of [[0.2, 0.035, 0xffb030], [0.035, 0.2, 0xffb030], [0.09, 0.09, 0xfff1a8]]) flashGroup.add(new THREE.Mesh(new THREE.PlaneGeometry(w, h), glow(c)));
}
flashGroup.visible = false; vmScene.add(flashGroup);
let flashT = 0;
const shellGeo = new THREE.BoxGeometry(0.014, 0.014, 0.038), shellMat = new THREE.MeshBasicMaterial({ color: 0xe0b040 }), shells = [];
function flash() {
  flashT = 0.05;
  const cur = game.player.cur;
  flashGroup.position.set(VM.x, VM.y + 0.05 * VM.s, VM.z + MUZZLE[cur] * VM.s); flashGroup.rotation.z = Math.random() * 3;
  flashGroup.scale.setScalar(0.8 + Math.random() * 0.5);
  if (shells.length > 8) vmScene.remove(shells.shift().m);
  const m = new THREE.Mesh(shellGeo, shellMat); m.position.set(0.28, -0.18, -0.55); vmScene.add(m);
  shells.push({ m, life: 0.5, vx: 0.8 + Math.random() * 0.5, vy: 0.9 + Math.random() * 0.4 });
  if (cur !== 'sniper') sound('shell');
  const p = game.player;
  fx.sprite(p.x + Math.sin(p.yaw), p.y + 1.35, p.z + Math.cos(p.yaw), 0xffa040, 0.9, 0.05, { opacity: 0.35 });
}

function updatePlayer(dt) {
  const p = game.player;
  p.cool -= dt;
  p.recoil = Math.max(0, p.recoil - dt * (input.fire ? 0.04 : 0.22));
  if (p.reloading > 0) {
    p.reloading -= dt;
    if (p.reloading <= 0) {
      const w = WEAPONS[p.cur], a = p.ammo[p.cur], n = Math.min(w.mag - a.mag, a.res);
      a.mag += n; a.res -= n;
    }
  }
  if (!p.alive) return;
  p.crouch = keys.has('KeyC') || keys.has('ControlLeft');
  const walk = keys.has('ShiftLeft') || keys.has('ShiftRight');
  let f = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - input.jz;
  let s = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0) + input.jx;
  const l = Math.hypot(f, s); if (l > 1) { f /= l; s /= l; }
  const speed = game.phase === 'buy' ? 0 : 5.2 * (WEAPONS[p.cur]?.speed || 1) * (p.crouch ? 0.45 : walk ? 0.55 : 1) * (input.aim ? 0.5 : 1);
  // frente = (sin yaw, cos yaw); direita = (-cos yaw, sin yaw)
  const dx = (Math.sin(p.yaw) * f - Math.cos(p.yaw) * s) * speed * dt;
  const dz = (Math.cos(p.yaw) * f + Math.sin(p.yaw) * s) * speed * dt;
  if ((keys.has('Space') || input.jump) && p.onGround && game.phase !== 'buy') p.vy = 7.1;
  const ox = p.x, oz = p.z;
  const fallSpeed = p.vy;
  moveEntity(game.world, p, dx, dz, dt);
  if (p.onGround && feel.wasAir && fallSpeed < -3) { feel.land = Math.min(1, -fallSpeed / 9); sound('land'); }
  feel.wasAir = !p.onGround;
  feel.roll += ((game.options.shake ? -s * 0.014 : 0) - feel.roll) * Math.min(1, dt * 8);
  const moved = Math.hypot(p.x - ox, p.z - oz);
  p.speedNow = moved / Math.max(dt, 1e-4);
  if (p.onGround && !walk && !p.crouch) { p.stepAcc += moved; if (p.stepAcc > 2.2) { p.stepAcc = 0; sound('step'); } }
  if (input.fire && game.phase === 'live') playerShoot();
  input.firePressed = false;
}

// ---------- rodadas ----------
game.randomCellNear = (a, r) => {
  const w = game.world;
  for (let n = 0; n < 30; n++) {
    const i = Math.floor(a.x + (Math.random() - 0.5) * 2 * r), j = Math.floor(a.z + (Math.random() - 0.5) * 2 * r);
    if (i > 0 && j > 0 && i < w.N && j < w.N && passable(w, j * w.N + i)) return j * w.N + i;
  }
  return Math.floor(a.z) * w.N + Math.floor(a.x);
};

// Escolhe as duas bases: longe o bastante para dar tempo, perto o bastante para se encontrarem.
function pickSpawns() {
  const w = game.world, { N, spawnCells } = w, c = N / 2;
  const pos = k => [(k % N) + 0.5, ((k / N) | 0) + 0.5];
  const near = spawnCells.filter(k => { const [x, z] = pos(k); return Math.hypot(x - c, z - c) < N * 0.4; });
  const pool = near.length > 100 ? near : spawnCells;
  const want = Math.min(110, N * 0.38);
  let best = null, score = Infinity;
  for (let n = 0; n < 200; n++) {
    const a = pool[Math.floor(Math.random() * pool.length)], b = pool[Math.floor(Math.random() * pool.length)];
    const [ax, az] = pos(a), [bx, bz] = pos(b), s = Math.abs(Math.hypot(ax - bx, az - bz) - want);
    if (s < score) { score = s; best = [[ax, az], [bx, bz]]; }
  }
  return best;
}

function place(a, base) {
  const w = game.world, taken = game.actors.filter(o => o !== a && o.placed);
  let spot = null;
  for (let r = 4; !spot && r < w.N; r += 4) {
    const list = w.spawnCells.filter(k => Math.hypot((k % w.N) + 0.5 - base[0], ((k / w.N) | 0) + 0.5 - base[1]) < r);
    for (let n = 0; n < 40 && list.length; n++) {
      const k = list[Math.floor(Math.random() * list.length)], x = (k % w.N) + 0.5, z = ((k / w.N) | 0) + 0.5;
      const p = game.player, px = x - p.x, pz = z - p.z, pd = Math.hypot(px, pz);
      const inSight = a !== p && a.team === p.team && p.placed && pd < 10 && (px * Math.sin(p.yaw) + pz * Math.cos(p.yaw)) > pd * 0.6;
      if (!inSight && taken.every(o => Math.hypot(o.x - x, o.z - z) > 1.6)) { spot = [x, z]; break; }
    }
  }
  [a.x, a.z] = spot || base; a.y = 0; a.vy = 0; a.placed = true;
}

function startRound() {
  game.round++; game.phase = 'buy'; game.phaseT = 8; game.roundTime = 120;
  fx.clear();
  for (const g of game.grenades) removeGrenade(g);
  game.grenades = [];
  feel.shake = feel.land = feel.streak = 0; feel.streakT = -9;
  online.beforeRound();
  const bases = pickSpawns(), flip = Math.random() < 0.5 ? 0 : 1;
  for (const a of game.actors) { a.placed = false; a.goal = null; }
  for (const a of game.actors) {
    const own = bases[a.team ^ flip], enemy = bases[1 - (a.team ^ flip)];
    place(a, own);
    a.yaw = Math.atan2(enemy[0] - a.x, enemy[1] - a.z);
    if (a.isPlayer) {
      if (!a.alive) { a.owned = ['knife', 'pistol']; a.armor = 0; a.grenades = 0; fillAmmo(a, 'pistol'); a.cur = 'pistol'; }
      for (const id of a.owned) if (WEAPONS[id].mag && !a.ammo[id]) fillAmmo(a, id);
      a.pitch = 0; a.recoil = 0;
      a.yaw = openYaw(a, a.yaw);
    } else {
      Object.assign(a, { target: null, lastSeen: null, path: [], repath: Math.random() * 2, look: Math.random() * 0.2, react: 0, cool: 1, burst: 3, stuck: 0, strafe: 1, strafeT: 0, lastShot: -9 });
      a.body.visible = true; a.body.position.set(a.x, 0, a.z); a.body.rotation.set(0, a.yaw, 0); a.deadT = undefined; a.aimPitch = 0; a.tintT = 0;
      a.body.userData.legL.rotation.x = a.body.userData.legR.rotation.x = a.body.userData.arms.rotation.x = 0;
    }
    a.hp = 100; a.alive = true; a.roundStart = a.kills;
  }
  const p = game.player;
  equip(p.owned.find(id => WEAPONS[id].slot === 1) || 'pistol');
  p.cool = 0;
  hud.center(`Rodada ${game.round}`, isTouch ? 'Toque na loja para comprar' : 'Compre com as teclas 1 a 6');
  hud.shop(true, p);
  online.roundStarted();
}

// Vira o jogador para a direção mais aberta, preferindo a do inimigo.
function openYaw(a, pref) {
  let best = pref, score = -1;
  for (let i = 0; i < 16; i++) {
    const yaw = pref + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI / 8;
    const d = raycast(game.world, a.x, 1.4, a.z, Math.sin(yaw), 0, Math.cos(yaw), 40);
    const s = d - i * 0.8;
    if (s > score) { score = s; best = yaw; }
  }
  return best;
}

function endRound(team, why) {
  game.phase = 'end'; game.phaseT = 4; game.score[team]++;
  const p = game.player;
  p.money = Math.min(16000, p.money + (team === 0 ? 2500 : 1500));
  const mvp = game.actors.filter(a => a.team === team).sort((a, b) => (b.kills - b.roundStart) - (a.kills - a.roundStart))[0];
  if (mvp && mvp.kills > mvp.roundStart) why += ` · Destaque: ${mvp.name} (${mvp.kills - mvp.roundStart})`;
  sound(team === 0 ? 'win' : 'lose');
  online.roundEnded(team);
  hud.center(team === 0 ? 'Time Azul venceu a rodada' : 'Time Vermelho venceu a rodada', why);
}

function matchOver() {
  game.phase = 'over'; document.exitPointerLock?.();
  ui.over(game.score, game.player);
  ads.matchEnd(lockOver);
}
function lockOver(v) {
  $('again').disabled = $('quit2').disabled = v;
  $('adNote').hidden = !v;
}

function updateRound(dt) {
  if (online.isGuest) { // o convidado só conta o relógio; o resto vem do anfitrião
    if (game.phase === 'buy') game.phaseT -= dt;
    else if (game.phase === 'live') game.roundTime = Math.max(0, game.roundTime - dt);
    return;
  }
  if (game.phase === 'buy') {
    game.phaseT -= dt;
    if (game.phaseT <= 0) { game.phase = 'live'; sound('go'); hud.shop(false); hud.center('Valendo!', '', 1.2); }
  } else if (game.phase === 'live') {
    game.roundTime -= dt;
    const alive = t => game.actors.filter(a => a.alive && a.team === t).length;
    const a = alive(0), b = alive(1);
    if (!b) endRound(0, 'Adversários eliminados');
    else if (!a) endRound(1, 'Seu time foi eliminado');
    else if (game.roundTime <= 0) endRound(a > b ? 0 : 1, 'Tempo esgotado: ' + a + ' x ' + b + ' de pé');
  } else if (game.phase === 'end') {
    game.phaseT -= dt;
    if (game.phaseT <= 0) {
      if (Math.max(...game.score) >= game.options.wins) {
        matchOver(); online.matchOver();
      } else startRound();
    }
  }
}

// ---------- partida ----------
async function start(options) {
  options = online.options(options);
  game.options = options;
  initAudio(options.volume);
  const { city, size } = options;
  let map;
  if (options.training) map = trainingMap(size);
  else {
    try { map = await loadMap(city.lat, city.lon, size, ui.status); }
    catch (e) { return ui.fail('Nenhum servidor de mapas respondeu. Confira a internet e tente de novo. (' + e.message + ')'); }
    if (!map.roads.length) return ui.fail('O OpenStreetMap não tem ruas nesse ponto. Tente outra cidade ou cole as coordenadas de um bairro.');
  }
  ui.status('Montando os blocos…');
  await new Promise(r => setTimeout(r, 30));
  let world;
  try {
    game.mapData = map;
    world = buildWorld(map, size, { seed: Math.abs(Math.round(city.lat * 1e4) ^ Math.round(city.lon * 1e4)), fillHouses: options.fill });
    if (world.spawnCells.length < 300) return ui.fail('Há pouco espaço livre nesse ponto (muita água ou mata). Tente outras coordenadas.');
    setup(world, map.source);
    online.matchStarted();
  } catch (e) { console.error(e); return ui.fail('Erro ao montar o mapa: ' + e.message); }
  enterMatch('Mapa pronto!');
}

function enterMatch(title) {
  ui.play();
  keepAwake(true);
  if (!touch) { game.paused = true; ui.pause(true, title, 'Jogar'); }
}

function setup(world, source) {
  const o = game.options;
  ads.cancel();
  dropBackdrop();
  disposeScene(scene);
  setRatio(Math.min(devicePixelRatio, PIXELS[o.gfx] || 1.5));
  stage = createScene(world, { time: o.time, quality: o.gfx, sign: o.sign, anisotropy: Math.min(8, renderer.capabilities.getMaxAnisotropy()) });
  scene = stage.scene;
  fx = createFx(scene, world);
  game.world = world; game.source = source;
  game.player = newPlayer();
  fillAmmo(game.player, 'pistol');
  game.actors = [game.player];
  const names = [...NAMES].sort(() => Math.random() - 0.5);
  for (let i = 0; i < o.allies + o.enemies; i++) {
    const team = i < o.allies ? 0 : 1;
    const name = names[i % names.length];
    const bot = { name, team, lastShot: -9, x: 0, y: 0, z: 0, vy: 0, yaw: 0, hp: 100, armor: 0, alive: true, kills: 0, deaths: 0, walk: 0, body: makeBody(team, i + ((Math.random() * 30) | 0), name) };
    scene.add(bot.body); game.actors.push(bot);
  }
  game.score = [0, 0]; game.round = 0; game.time = 0; game.grenades = [];
  game.running = true; game.paused = false;
  input.fire = input.aim = false; keys.clear();
  hud.reset(o, source, world);
  makeMapImage(world);
  startRound();
}

// ---------- cidade girando atrás do menu ----------
function makeBackdrop() {
  if (backdrop || game.running) return;
  const size = 120, world = buildWorld(trainingMap(size), size, { seed: 4 });
  world.names.length = 0;
  backdrop = { ...createScene(world, { time: 'tarde', quality: 'media' }), size, t: Math.random() * 6 };
}
function dropBackdrop() { if (backdrop) { disposeScene(backdrop.scene); backdrop = null; } }
function renderBackdrop(dt) {
  const b = backdrop, c = b.size / 2;
  b.t += dt * 0.07;
  camera.position.set(c + Math.cos(b.t) * 46, 19, c + Math.sin(b.t) * 46);
  camera.lookAt(c, 2, c);
  if (camera.fov !== 62) { camera.fov = 62; camera.updateProjectionMatrix(); }
  b.update(dt, camera);
  renderer.info.reset(); renderer.clear(); renderer.render(b.scene, camera);
}

// ---------- controles ----------
const touch = matchMedia('(pointer: coarse)').matches;
function lock() {
  if (touch) return;
  try { canvas.requestPointerLock()?.catch?.(() => {}); } catch { /* sem trava: arraste para olhar */ }
}
function setPaused(v) {
  if (!game.running || game.phase === 'over') return;
  game.paused = v; input.fire = false; keys.clear();
  ui.pause(v);
}
document.addEventListener('pointerlockchange', () => setPaused(document.pointerLockElement !== canvas));
function look(dx, dy) {
  const p = game.player, k = 0.0022 * game.options.sens * (input.aim ? 0.3 : 1);
  p.yaw -= dx * k;
  feel.swayX = Math.max(-0.05, Math.min(0.05, feel.swayX + dx * 0.00025)); feel.swayY = Math.max(-0.05, Math.min(0.05, feel.swayY + dy * 0.00025));
  p.pitch = Math.max(-1.5, Math.min(1.5, p.pitch - dy * k));
}
let dragging = false;
document.addEventListener('mousemove', e => {
  if (!game.running || game.paused) return;
  if (document.pointerLockElement === canvas || dragging) look(e.movementX, e.movementY);
});
canvas.addEventListener('mousedown', e => {
  if (!game.running || game.paused || touch) return;
  if (document.pointerLockElement !== canvas) { dragging = true; lock(); }
  if (e.button === 0) { input.fire = input.firePressed = true; }
  if (e.button === 2) { const w = WEAPONS[game.player.cur]; if (w?.scope && game.player.reloading <= 0) input.aim = !input.aim; }
});
addEventListener('mouseup', e => { if (e.button === 0) input.fire = false; dragging = false; });
addEventListener('contextmenu', e => { if (game.running) e.preventDefault(); });
addEventListener('wheel', e => {
  if (!game.running || game.paused) return;
  const p = game.player, list = [...p.owned].sort((a, b) => WEAPONS[a].slot - WEAPONS[b].slot);
  if (p.grenades) list.push('grenade');
  equip(list[(list.indexOf(p.cur) + (e.deltaY > 0 ? 1 : -1) + list.length) % list.length]);
}, { passive: true });
function action(code) {
  const p = game.player;
  if (game.phase === 'buy' && hud.shopOpen()) {
    const item = BUY.find(b => code === 'Digit' + b[1]);
    if (item) return buy(item[0]);
  }
  if (code === 'KeyB') hud.shop(game.phase === 'buy' && !hud.shopOpen(), p);
  if (code === 'KeyM') hud.map(!hud.mapOpen());
  if (!p.alive) return;
  if (code === 'KeyR') reload();
  if (code === 'Digit1') equip(p.owned.find(id => WEAPONS[id].slot === 1));
  if (code === 'Digit2') equip('pistol');
  if (code === 'Digit3') equip('knife');
  if (code === 'Digit4' || code === 'KeyG') equip('grenade');
  if (code === 'KeyQ') equip(p.last);
}
addEventListener('keydown', e => {
  if (!game.running) return;
  if (['Tab', 'Space', 'ArrowUp', 'ArrowDown'].includes(e.code) || e.ctrlKey) e.preventDefault();
  if (e.code === 'KeyP' || (e.code === 'Escape' && document.pointerLockElement !== canvas)) {
    if (!e.repeat) { const v = !game.paused; setPaused(v); if (v) document.exitPointerLock?.(); else lock(); }
    return;
  }
  if (game.paused) return;
  keys.add(e.code);
  if (e.code === 'Tab') hud.board(true, game);
  if (!e.repeat) action(e.code);
});
addEventListener('keyup', e => { keys.delete(e.code); if (game.running && e.code === 'Tab') hud.board(false); });
addEventListener('blur', () => { keys.clear(); input.fire = false; });
// Ctrl+W fecha a aba: pede confirmação durante a partida.
addEventListener('beforeunload', e => { if (game.running && game.phase !== 'over') { e.preventDefault(); e.returnValue = ''; } });

// ---------- laço principal ----------
function step(dt) {
  game.time += dt;
  game.pathBudget = 1;
  updateRound(dt);
  if (game.phase === 'over') return;
  updatePlayer(dt);
  for (const a of game.actors) if (!a.isPlayer) {
    if (a.alive) { if (game.phase !== 'buy' && !a.remote) thinkBot(a, game, dt); }
    else if (a.deadT !== undefined) fallDown(a, dt);
  }
  updateGrenades(dt);
  online.tick(dt);
  fx.update(dt);
  feel.ambient -= dt;
  if (feel.ambient <= 0) { feel.ambient = 2.5 + Math.random() * 6; sound(game.options.time === 'noite' ? 'cricket' : 'bird'); }
}

// boneco tomba e depois some no chão
function fallDown(a, dt) {
  const t = (a.deadT += dt);
  a.body.rotation.x = -Math.PI / 2 * Math.min(1, t * t * 7);
  a.body.position.y = a.y + Math.min(1, t * t * 7) * 0.16 - Math.max(0, t - 2.2) * 0.5;
  if (t > 3) { a.body.visible = false; a.deadT = undefined; }
}

function render(dt) {
  const p = game.player;
  // morto: a câmera acompanha um aliado
  const mate = !p.alive && game.actors.find(a => a.alive && a.team === 0);
  const v = mate || p, motion = game.options.shake && !mate;
  feel.land = Math.max(0, feel.land - dt * 3.5);
  feel.shake = Math.max(0, feel.shake - dt * 1.4);
  feel.bob += (p.onGround ? p.speedNow : 0) * dt * 1.8;
  const step = motion && p.alive ? Math.min(p.speedNow, 5.5) / 5.5 : 0;
  const sh = feel.shake * feel.shake;
  camera.position.set(v.x + (Math.random() - 0.5) * sh * 0.35,
    v.y + (p.alive && p.crouch ? 1.05 : EYE) + (mate ? 1.2 : 0) + Math.abs(Math.sin(feel.bob)) * 0.045 * step - feel.land * 0.16 + (Math.random() - 0.5) * sh * 0.35,
    v.z + (Math.random() - 0.5) * sh * 0.35);
  camera.rotation.set(mate ? -0.15 : p.pitch + p.recoil, (mate ? mate.yaw : p.yaw) + Math.PI, motion ? feel.roll + (Math.random() - 0.5) * sh * 0.09 : 0, 'YXZ');
  const scoped = input.aim && p.alive;
  const fov = scoped ? 22 : 74;
  if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
  stage.update(dt, camera);
  for (const a of game.actors) if (!a.isPlayer && a.body.visible && (a.tintT = (a.tintT || 0) - dt) <= 0) {
    a.tintT = 0.15; stage.light.tint(a.body.userData.mat.color, a.x, a.y, a.z);
  }
  renderer.info.reset();
  renderer.clear();
  renderer.render(scene, camera);
  for (let i = shells.length - 1; i >= 0; i--) {
    const c = shells[i];
    c.life -= dt; c.vy -= 6 * dt; c.m.position.x += c.vx * dt; c.m.position.y += c.vy * dt; c.m.rotation.x += dt * 20; c.m.rotation.z += dt * 13;
    if (c.life <= 0) { vmScene.remove(c.m); shells.splice(i, 1); }
  }
  if (vm && p.alive && !scoped) {
    const u = vm.userData; u.kick = Math.max(0, (u.kick || 0) - dt * (p.cur === 'knife' ? 3.5 : 9));
    feel.raise = Math.max(0, feel.raise - dt * 4.5);
    feel.swayX *= Math.max(0, 1 - dt * 9); feel.swayY *= Math.max(0, 1 - dt * 9);
    const bob = p.onGround ? Math.sin(feel.bob) * Math.min(p.speedNow, 5) * 0.0032 : 0;
    const w = WEAPONS[p.cur], reloading = p.reloading > 0 && w?.reload;
    const progress = reloading ? 1 - p.reloading / w.reload : 0;
    u.rl = (u.rl || 0) + ((reloading && progress < 0.85 ? 1 : 0) - (u.rl || 0)) * Math.min(1, dt * 10);
    if (u.mag) u.mag.position.y = reloading ? -Math.sin(Math.min(1, Math.max(0, (progress - 0.1) / 0.7)) * Math.PI) * 0.3 : 0;
    const knife = p.cur === 'knife' ? Math.sin(Math.min(1, 1 - u.kick) * Math.PI) * (u.kick > 0 ? 1 : 0) : 0;
    const env = stage.light.time === 'noite' ? [0.62, 0.66, 0.85] : stage.light.time === 'tarde' ? [1.08, 0.9, 0.78] : [1.05, 1.03, 1];
    vm.traverse(o => { if (o.isMesh) o.material.color.setRGB(...env); });
    vm.position.set(VM.x + bob + feel.swayX - knife * 0.22, VM.y + Math.abs(bob) * 0.7 - u.rl * 0.1 - feel.raise * 0.22 - feel.land * 0.05 + feel.swayY + knife * 0.04, VM.z + (p.cur === 'knife' ? -knife * 0.18 : u.kick * 0.07));
    vm.rotation.set((p.cur === 'knife' ? -knife * 0.7 : u.kick * 0.12) - u.rl * 0.35 - feel.raise * 0.7, 0.04 + feel.swayX * 1.5 + knife * 0.8, u.rl * 0.55 + knife * 0.5);
    flashT -= dt; flashGroup.visible = flashT > 0;
    renderer.clearDepth();
    renderer.render(vmScene, vmCamera);
  }
}

// se o computador não der conta, reduz a resolução sozinho
let slow = 0, frames = 0, window_ = 0;
function adapt(real) {
  if (real > 0.25) return;
  frames++; window_ += real;
  if (window_ < 2) return;
  slow = frames / window_ < 32 ? slow + 1 : 0;
  frames = 0; window_ = 0;
  if (slow >= 2 && ratio > 0.7) { setRatio(Math.max(0.7, ratio * 0.8)); slow = 0; }
}

let last = performance.now(), hudT = 0, menuT = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const real = (now - last) / 1000, dt = Math.min(0.05, real);
  last = now;
  if (!game.running) {
    menuT += real;
    if (backdrop && menuT >= 0.033) { renderBackdrop(Math.min(0.1, menuT)); menuT = 0; }
    return;
  }
  // online a partida não para quando um jogador abre a pausa
  if ((!game.paused || online.active) && game.phase !== 'over') { step(dt); adapt(real); }
  render(dt);
  hudT -= dt;
  if (hudT <= 0) { hudT = 0.05; hud.update(game, input); drawRadar(game); if (hud.mapOpen()) drawFullMap(game); }
}
requestAnimationFrame(loop);
setTimeout(makeBackdrop, 60);

function quit() {
  ads.cancel();
  online.leave();
  game.running = false; game.phase = 'menu'; document.exitPointerLock?.();
  stopTicker(); keepAwake(false);
  disposeScene(scene); scene = null; ui.menu(); setTimeout(makeBackdrop, 30);
}
function rematch() {
  setup(game.world, game.source);
  online.matchStarted();
  ui.play(); lock();
}

initUI({
  start: o => { goFullscreen(); start(o); }, resume: () => { goFullscreen(); setPaused(false); lock(); }, quit, rematch,
  touch, input, look: (dx, dy) => look(dx * 2.2, dy * 2.2),
  action, buy, reload, pause: () => setPaused(true),
  next: () => { const p = game.player; const list = ['knife', 'pistol', ...p.owned.filter(i => WEAPONS[i].slot === 1), ...(p.grenades ? ['grenade'] : [])]; equip(list[(list.indexOf(p.cur) + 1) % list.length]); },
  aim: () => { if (WEAPONS[game.player.cur]?.scope) input.aim = !input.aim; },
});
online.init({
  game, hud, setup, startRound, endRound, matchOver, kill, damage, ghostGrenade, quit,
  scene: () => scene, fx: () => fx, enterGuest: () => enterMatch('Partida online pronta!'),
});

// ---------- app minimizado e botão voltar ----------
// O anfitrião escondido continua calculando a partida: o relógio vem de um processo à parte,
// que o navegador não pausa junto com o desenho da tela.
let ticker = null;
function startTicker() {
  if (ticker) return;
  let before = performance.now();
  const url = URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),50)'], { type: 'text/javascript' }));
  ticker = new Worker(url);
  URL.revokeObjectURL(url);
  ticker.onmessage = () => {
    const now = performance.now();
    let left = Math.min(1, (now - before) / 1000);
    before = now;
    while (left > 0.001 && game.running && game.phase !== 'over') { const dt = Math.min(0.05, left); left -= dt; step(dt); }
  };
}
function stopTicker() { ticker?.terminate(); ticker = null; last = performance.now(); }

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    suspendAudio();
    keys.clear(); input.fire = input.jump = false; input.jx = input.jz = 0;
    if (!game.running) return;
    if (online.isHost) startTicker();
    else if (!online.active) setPaused(true);
  } else {
    stopTicker(); resumeAudio();
    if (game.running) keepAwake(true);
  }
});

function back() {
  if (!$('privacy').hidden) { $('privacy').hidden = true; return true; }
  if (game.running) {
    if (game.phase === 'over') { if (!ads.pending) quit(); } // espera o anúncio
    else if (hud.mapOpen()) hud.map(false);
    else if (hud.shopOpen() && !game.paused) hud.shop(false);
    else setPaused(!game.paused);
    return true;
  }
  if (online.active) { online.leave(); return true; }
  return false;
}
const $ = id => document.getElementById(id);
onBack(back);
ads.init({
  suspend: suspendAudio, resume: () => { if (!document.hidden) resumeAudio(); },
  privacy: v => { $('adsOptions').hidden = !v; },
});

// usado pelos testes automatizados
window.__game = { game, input, keys, step, DIFF, buy, equip,
  info: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, ratio, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures }),
  build: (size, options = {}) => { const s = createScene(buildWorld(trainingMap(size), size), options); disposeScene(s.scene); },
  fx: () => fx, online, back };
