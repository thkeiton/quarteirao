// Bonecos em blocos e a inteligência dos bots.
import * as THREE from 'three';
import { merged, actorMaterial } from './boxes.js';
import { findPath, lineOfSight, moveEntity } from './physics.js';

export const EYE = 1.55;
export const DIFF = {
  facil:   { react: 0.9, err: 0.085, dmg: 0.5, speed: 2.6, pause: 0.55 },
  normal:  { react: 0.55, err: 0.05, dmg: 0.7, speed: 3.2, pause: 0.35 },
  dificil: { react: 0.3, err: 0.028, dmg: 0.95, speed: 3.8, pause: 0.22 },
};

const SKIN = [0xf0c29a, 0xd9a066, 0xc68a5e, 0xa66a43, 0x7a4a2d, 0x5a3620];
const HAIR = [0x1c1512, 0x3a2416, 0x6b4423, 0xc9a24b, 0x8a8a8a];

export function makeBody(team, seed = 0, name = '') {
  const g = new THREE.Group(), mat = actorMaterial();
  const shirt = team === 0 ? 0x2f6fe0 : 0xd8432f, vest = team === 0 ? 0x1c3f7a : 0x7d241a;
  const skin = SKIN[(seed * 7 + 3) % SKIN.length], hair = HAIR[(seed * 3 + 1) % HAIR.length];
  const group = (parts, x = 0, y = 0, z = 0) => { const m = merged(parts, mat); m.position.set(x, y, z); g.add(m); return m; };
  const leg = [[0.22, 0.62, 0.25, 0, -0.31, 0, 0x2d3440], [0.24, 0.15, 0.33, 0, -0.675, 0.035, 0x15161a], [0.23, 0.11, 0.27, 0, -0.34, 0.01, 0x454e5e], [0.07, 0.2, 0.18, 0.1, -0.14, 0, 0x454e5e]];
  const legL = group(leg, -0.13, 0.75), legR = group(leg.map(p => [...p.slice(0, 3), -p[3], ...p.slice(4)]), 0.13, 0.75);
  group([
    [0.5, 0.64, 0.27, 0, 1.08, 0, shirt], [0.53, 0.42, 0.32, 0, 1.12, 0, vest], [0.12, 0.14, 0.07, -0.14, 1.0, 0.18, 0x2a2d33], [0.12, 0.14, 0.07, 0.02, 1.0, 0.18, 0x2a2d33],
    [0.52, 0.08, 0.3, 0, 0.78, 0, 0x17181c], [0.09, 0.07, 0.02, 0, 0.78, 0.16, 0xe8c35a], [0.36, 0.38, 0.16, 0, 1.13, -0.23, 0x4a4f36], [0.3, 0.09, 0.18, 0, 1.33, -0.23, 0x363a27],
    [0.18, 0.08, 0.18, 0, 1.43, 0, skin],
  ]);
  const head = [
    [0.4, 0.38, 0.4, 0, 0.19, 0, skin], [0.42, 0.14, 0.1, 0, 0.27, -0.18, hair], [0.42, 0.06, 0.3, 0, 0.36, -0.06, hair],
    [0.09, 0.07, 0.02, -0.1, 0.21, 0.205, 0xffffff], [0.09, 0.07, 0.02, 0.1, 0.21, 0.205, 0xffffff], [0.045, 0.06, 0.02, -0.085, 0.21, 0.212, 0x221710], [0.045, 0.06, 0.02, 0.085, 0.21, 0.212, 0x221710],
    [0.11, 0.025, 0.02, -0.1, 0.27, 0.208, hair], [0.11, 0.025, 0.02, 0.1, 0.27, 0.208, hair], [0.13, 0.035, 0.02, 0, 0.07, 0.206, 0x6e2f28], [0.06, 0.07, 0.04, 0, 0.14, 0.215, skin],
  ];
  if (seed % 3 === 0) head.push([0.45, 0.15, 0.45, 0, 0.42, 0, shirt], [0.3, 0.04, 0.18, 0, 0.37, 0.29, vest]); // boné
  else if (seed % 3 === 1) head.push([0.47, 0.2, 0.47, 0, 0.4, -0.01, 0x3f4a33], [0.5, 0.05, 0.5, 0, 0.31, -0.01, shirt]); // capacete
  else head.push([0.43, 0.07, 0.43, 0, 0.34, 0, shirt], [0.36, 0.1, 0.36, 0, 0.43, 0, hair]); // faixa
  group(head, 0, 1.42, 0);
  const arms = group([
    [0.15, 0.22, 0.17, -0.33, -0.05, 0.02, shirt], [0.15, 0.22, 0.17, 0.33, -0.05, 0.02, shirt],
    [0.12, 0.12, 0.4, -0.2, -0.13, 0.28, skin, 0, 0.55], [0.12, 0.12, 0.3, 0.27, -0.14, 0.16, skin, 0, -0.3],
    [0.11, 0.11, 0.11, 0.0, -0.13, 0.5, 0x23252a], [0.11, 0.11, 0.11, 0.17, -0.15, 0.27, 0x23252a],
    [0.1, 0.13, 0.5, 0.11, -0.07, 0.38, 0x2b2d33], [0.05, 0.05, 0.34, 0.11, -0.05, 0.8, 0x17181c], [0.07, 0.2, 0.1, 0.11, -0.21, 0.46, 0x17181c], [0.08, 0.11, 0.2, 0.11, -0.09, 0.06, 0x6b4423],
  ], 0, 1.3, 0);
  if (team === 0 && name) g.add(nameTag(name));
  g.rotation.order = 'YXZ';
  g.userData = { legL, legR, arms, mat };
  return g;
}

function nameTag(name) {
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 40;
  const c = cv.getContext('2d');
  c.font = 'bold 26px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.lineWidth = 5; c.strokeStyle = '#000c'; c.strokeText(name, 64, 20); c.fillStyle = '#8fd0ff'; c.fillText(name, 64, 20);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex }));
  s.position.y = 2.22; s.scale.set(0.9, 0.28, 1);
  return s;
}

const eye = a => ({ x: a.x, y: a.y + (a.crouch ? 1.05 : EYE), z: a.z });

export function thinkBot(bot, game, dt) {
  const { world } = game, d = DIFF[game.options.difficulty];
  bot.cool -= dt; bot.look -= dt; bot.repath -= dt;

  // Procura o inimigo visível mais próximo algumas vezes por segundo.
  if (bot.look <= 0) {
    bot.look = 0.18 + Math.random() * 0.08;
    let best = null, bd = 90;
    for (const o of game.actors) {
      if (o.team === bot.team || !o.alive) continue;
      const dist = Math.hypot(o.x - bot.x, o.z - bot.z);
      if (dist >= bd) continue;
      let ang = Math.atan2(o.x - bot.x, o.z - bot.z) - bot.yaw;
      ang = Math.atan2(Math.sin(ang), Math.cos(ang));
      const heard = dist < 7 || game.time - o.lastShot < 1 && dist < 35 || bot.target === o;
      if (Math.abs(ang) > 1.3 && !heard) continue;
      if (lineOfSight(world, eye(bot), eye(o))) { best = o; bd = dist; }
    }
    if (best && best !== bot.target) bot.react = d.react * (0.7 + Math.random() * 0.6);
    bot.target = best;
    if (best) { bot.lastSeen = { x: best.x, z: best.z }; bot.path = []; }
  }

  let mx = 0, mz = 0;
  const t = bot.target;
  if (t && t.alive) {
    const dx = t.x - bot.x, dz = t.z - bot.z, dist = Math.hypot(dx, dz);
    bot.yaw = Math.atan2(dx, dz);
    bot.aimPitch = Math.atan2(t.y - bot.y, dist || 1);
    bot.react -= dt;
    bot.strafeT -= dt;
    if (bot.strafeT <= 0) { bot.strafeT = 0.5 + Math.random(); bot.strafe = [-1, 0, 1][Math.floor(Math.random() * 3)]; }
    const fx = dx / (dist || 1), fz = dz / (dist || 1);
    mx = fz * bot.strafe * 0.6 + (dist > 30 ? fx * 0.7 : 0);
    mz = -fx * bot.strafe * 0.6 + (dist > 30 ? fz * 0.7 : 0);
    if (bot.react <= 0 && bot.cool <= 0 && game.phase === 'live') {
      bot.burst = bot.burst > 0 ? bot.burst - 1 : 3;
      bot.cool = bot.burst === 0 ? d.pause + Math.random() * 0.3 : 0.13;
      botShoot(bot, t, game, d);
    }
  } else if (game.phase === 'live') {
    bot.aimPitch = 0;
    if (!bot.path.length && bot.repath <= 0 && game.pathBudget > 0) {
      game.pathBudget--;
      bot.repath = 1 + Math.random();
      const foes = game.actors.filter(o => o.alive && o.team !== bot.team);
      let goal = bot.lastSeen;
      // após um tempo, os bots convergem para os adversários para a rodada não travar
      if (!goal && foes.length && (game.roundTime < 90 || Math.random() < 0.35)) goal = foes[Math.floor(Math.random() * foes.length)];
      let cell;
      if (goal) cell = Math.floor(goal.z) * world.N + Math.floor(goal.x);
      else cell = game.randomCellNear(bot, 35);
      bot.lastSeen = null;
      bot.path = findPath(world, Math.floor(bot.z) * world.N + Math.floor(bot.x), cell);
    }
    if (bot.path.length) {
      const k = bot.path[0], tx = (k % world.N) + 0.5, tz = ((k / world.N) | 0) + 0.5;
      const dx = tx - bot.x, dz = tz - bot.z, l = Math.hypot(dx, dz);
      if (l < 0.3) bot.path.shift();
      else { mx = dx / l; mz = dz / l; bot.yaw = Math.atan2(mx, mz); }
    }
  }

  const ox = bot.x, oz = bot.z, sp = d.speed * dt;
  moveEntity(world, bot, mx * sp, mz * sp, dt);
  const moved = Math.hypot(bot.x - ox, bot.z - oz);
  if ((mx || mz) && moved < sp * 0.2) { bot.stuck += dt; if (bot.stuck > 0.6) { bot.path = []; bot.repath = 0; bot.stuck = 0; bot.strafe *= -1; } }
  else bot.stuck = 0;
  bot.walk += moved * 3.2;
  const s = moved > 0.001 ? Math.sin(bot.walk) * 0.7 : 0;
  const u = bot.body.userData;
  u.legL.rotation.x = s; u.legR.rotation.x = -s;
  u.arms.rotation.x = -(bot.aimPitch || 0); u.arms.position.y = 1.3 + (moved > 0.001 ? Math.abs(Math.cos(bot.walk)) * 0.03 : 0);
  bot.body.position.set(bot.x, bot.y, bot.z);
  bot.body.rotation.y = bot.yaw;
}

function botShoot(bot, target, game, d) {
  const o = eye(bot), aim = eye(target);
  aim.y -= 0.35;
  let dx = aim.x - o.x, dy = aim.y - o.y, dz = aim.z - o.z;
  const l = Math.hypot(dx, dy, dz);
  const moving = target.speedNow > 2 ? 1.6 : 1;
  const e = () => (Math.random() - 0.5) * 2 * d.err * moving;
  dx = dx / l + e(); dy = dy / l + e() * 0.6; dz = dz / l + e();
  const n = Math.hypot(dx, dy, dz);
  bot.lastShot = game.time;
  game.fire(bot, o, { x: dx / n, y: dy / n, z: dz / n }, { dmg: 26 * d.dmg, range: 200, name: 'Fuzil' });
  game.muzzle(bot);
  game.playAt('smg', bot);
}
