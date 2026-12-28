// Partida online: o anfitrião comanda rodadas, bots e dano; cada convidado comanda o próprio boneco.
// Times de 2x2 a 4x4; as vagas sem gente ficam com bots.
import { buildWorld } from './world.js';
import { raycast } from './physics.js';
import { makeBody } from './actors.js';
import { WEAPONS } from './weapons.js';
import { sound, initAudio } from './audio.js';
import { createRoom, joinRoom } from './net/link.js';
import { isNative, goFullscreen } from './native.js';
import { saveOptions } from './ui.js';

const VERSION = 3;
const $ = id => document.getElementById(id);
const clean = s => String(s || '').replace(/[<>&"']/g, '').trim().slice(0, 14) || 'Jogador';
const round = v => Math.round(v * 100) / 100;
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => [...crypto.getRandomValues(new Uint8Array(5))].map(b => ALPHABET[b % ALPHABET.length]).join('');
const botState = () => ({ remote: null, goal: null, target: null, lastSeen: null, path: [], repath: 0, look: 0, react: 0, cool: 1, burst: 3, stuck: 0, strafe: 1, strafeT: 0 });

let api = null, room = null, host = false, link = null, code = '', name = '';
let conns = [], size = 2, mode = 'vs', flip = 0, netT = 0, armorSeen = 0, heard = 0, beat = null, ticket = 0;

const info = text => { $('mpInfo').textContent = text; if (text) $('mpInfo').scrollIntoView({ block: 'nearest' }); };
const idOf = a => api.game.actors.indexOf(a);
const toHost = m => link?.send(m);
const toAll = (m, skip) => {
  if (!room) return;
  if (!skip) return room.broadcast(m);
  for (const c of conns) if (c !== skip && c.actor != null) c.send(m);
};

export const online = {
  get active() { return !!(room || link); },
  get isHost() { return host && !!room; },
  get isGuest() { return !!link; },
  get code() { return code; },
  get players() { return conns.length + 1; },

  init(a) {
    api = a;
    const wanted = new URLSearchParams(location.search).get('sala');
    if (wanted) { $('mpCode').value = wanted.toUpperCase(); $('mpBox').open = true; }
    $('mpHost').onclick = createClick;
    $('mpJoin').onclick = joinClick;
    $('mpGo').onclick = () => {
      size = +$('mpSize').value; mode = $('mpMode').value;
      if (conns.length >= size * 2) return info('Jogadores demais para esse tamanho de time.');
      $('play').click();
    };
    // no celular o bloco abre lá embaixo: traz os botões para a tela
    $('mpBox').addEventListener('toggle', () => $('mpBox').open && matchMedia('(max-height: 600px)').matches && $('mpBox').scrollIntoView({ block: 'start' }));
    $('mpBox').addEventListener('keydown', e => e.key === 'Enter' && e.preventDefault());
    // quem entrou como convidado e aperta JOGAR sai da sala
    $('play').addEventListener('click', () => link && online.leave());
  },

  leave(message) {
    ticket++;
    if (room) { toAll({ t: 'bye' }); room.close(); }
    link?.close();
    room = link = null; host = false; conns = []; code = '';
    clearInterval(beat); beat = null;
    $('mpGo').hidden = true; $('mpHost').disabled = $('mpJoin').disabled = false;
    $('again').hidden = false; $('netwait').hidden = true;
    info(message || '');
  },

  // --- ganchos chamados pelo jogo ---
  options(o) { return online.isHost ? { ...o, allies: size - 1, enemies: size } : o; },
  matchStarted() {
    if (!online.isHost) return;
    for (const c of conns) { c.actor = null; c.seen = performance.now(); }
    for (const c of conns) give(c);
    for (const c of conns) if (c.actor != null) c.send(startMessage(c));
  },
  beforeRound() { if (online.isHost) for (const a of api.game.actors) if (a.remote && !a.alive) a.armor = 0; },
  roundStarted() { if (online.isHost && api.game.running) toAll({ t: 'round', w: snapshot() }); },
  roundEnded(team) { if (online.isHost) toAll({ t: 'end', w: team, time: api.game.roundTime <= 0 }); },
  matchOver() { if (online.isHost) toAll({ t: 'over', sc: api.game.score }); },
  killed(victim, killer, head, weapon) { if (online.isHost) toAll({ t: 'kill', v: idOf(victim), k: idOf(killer), head, wpn: weapon }); },
  hurt(victim, from) { if (online.isHost && victim.remote && from && from !== victim) victim.remote.send({ t: 'hurt', x: round(from.x), z: round(from.z) }); },
  claimHit(victim, dmg, head, weapon) {
    if (!online.isGuest) return false;
    if (!victim.alive) return true;
    toHost({ t: 'hit', v: idOf(victim), dmg, head, wpn: weapon });
    if (!victim.isPlayer) victim.hp = Math.max(1, victim.hp - Math.round(dmg)); // quem decide a queda é o anfitrião
    return true;
  },
  shot(shooter, e, d, w) {
    if (!online.active) return;
    const m = { t: 'shot', i: idOf(shooter), e, d, k: Object.keys(WEAPONS).find(k => WEAPONS[k] === w) || 'smg' };
    if (link) toHost(m); else toAll(m, shooter.remote);
  },
  grenade(g) {
    if (!online.active) return;
    const m = { t: 'nade', i: idOf(api.game.player), x: g.x, y: g.y, z: g.z, vx: g.vx, vy: g.vy, vz: g.vz };
    if (link) toHost(m); else toAll(m);
  },

  // movimento dos outros jogadores e envio do próprio estado
  tick(dt) {
    if (!online.active) return;
    const { game } = api, p = game.player;
    for (const a of game.actors) {
      const g = a.goal;
      if (!g || a.isPlayer) continue;
      const k = Math.min(1, dt * 15), dy = Math.atan2(Math.sin(g[3] - a.yaw), Math.cos(g[3] - a.yaw));
      pose(a, a.x + (g[0] - a.x) * k, a.y + (g[1] - a.y) * k, a.z + (g[2] - a.z) * k, a.yaw + dy * k, dt);
    }
    const slow = link ? link.kind === 'relay' : conns.length && conns.every(c => c.kind === 'relay');
    if ((netT += dt) < (slow ? 0.085 : 0.05)) return;
    netT = 0;
    if (link) toHost({ t: 's', r: game.round, x: round(p.x), y: round(p.y), z: round(p.z), yaw: round(p.yaw), c: p.crouch });
    else if (conns.length) room.broadcast(snapshot());
  },
};

// ---------- sala ----------
function busy(v) { $('mpHost').disabled = $('mpJoin').disabled = v; }
function lobbyText() {
  const invite = isNative ? `Passe o código ${code} para os amigos.` : `Link: ${location.href.split(/[?#]/)[0]}?sala=${code}`;
  info(`Sala ${code} · ${conns.length + 1} jogador(es): ${['você', ...conns.map(c => c.pn)].join(', ')}. ${invite}`);
}
function heartbeat() {
  clearInterval(beat);
  heard = performance.now();
  beat = setInterval(() => {
    const now = performance.now();
    if (link) {
      toHost({ t: 'ping' });
      const quiet = now - heard;
      $('netwait').hidden = !(api.game.running && quiet > 4000);
      // na tela final a folga é maior: o outro aparelho pode estar mostrando um anúncio
      if (quiet > (api.game.phase === 'over' ? 180000 : 45000)) lost('A conexão com o anfitrião caiu.');
    } else if (room) {
      room.broadcast({ t: 'ping' });
      for (const c of [...conns]) if (now - c.seen > (api.game.phase === 'over' ? 180000 : 30000)) { c.close(); removeGuest(c); }
    }
  }, 2000);
}

async function createClick() {
  goFullscreen(); saveOptions();
  online.leave();
  const mine = ticket;
  busy(true); info('Criando a sala…');
  name = clean($('mpName').value); size = +$('mpSize').value;
  const wanted = newCode();
  try {
    const created = await createRoom(wanted, conn => { if (mine === ticket) welcome(conn); else conn.close(); });
    if (mine !== ticket) return created.close();
    room = created; host = true; code = wanted;
    $('mpGo').hidden = false;
    heartbeat(); lobbyText();
  } catch (e) {
    if (mine === ticket) online.leave('Falha na conexão (' + e.message + '). Confira a internet e tente de novo.');
  }
}

function welcome(conn) {
  conn.seen = performance.now();
  conn.onmessage = m => {
    if (!m || typeof m !== 'object') return;
    conn.seen = performance.now();
    if (m.t === 'hi') {
      if (conns.includes(conn)) return;
      const limit = (api.game.running ? size : +$('mpSize').value) * 2 - 1;
      if (m.v !== VERSION) { conn.send({ t: 'old' }); return void setTimeout(() => conn.close(), 500); }
      if (conns.length >= limit) { conn.send({ t: 'full' }); return void setTimeout(() => conn.close(), 500); }
      conn.pn = clean(m.name); conn.actor = null;
      conns.push(conn);
      if (!api.game.running) return lobbyText();
      give(conn);
      if (conn.actor == null) { conn.send({ t: 'full' }); return removeGuest(conn); }
      conn.send(startMessage(conn));
      sendRoster();
    } else if (m.t === 'bye') { conn.close(); removeGuest(conn); }
    else if (conns.includes(conn)) fromGuest(conn, m);
  };
  conn.onclose = () => removeGuest(conn);
}

function removeGuest(c) {
  if (!conns.includes(c)) return;
  conns = conns.filter(x => x !== c);
  const { game } = api, a = game.actors[c.actor];
  if (game.running && a && a.remote === c) {
    Object.assign(a, botState(), { name: a.name + ' (bot)' });
    rebody(a, c.actor);
    sendRoster();
  }
  if (!game.running) lobbyText();
}

function give(c) {
  const actors = api.game.actors, free = t => actors.find(a => !a.isPlayer && !a.remote && a.team === t);
  const want = mode === 'coop' ? 0 : conns.indexOf(c) % 2 ? 0 : 1, a = free(want) || free(1 - want);
  if (!a) return;
  a.remote = c; a.name = c.pn; c.actor = idOf(a);
  rebody(a, c.actor);
}

function rebody(a, i) {
  const scene = api.scene();
  if (a.body) scene.remove(a.body);
  a.body = makeBody(a.team, i, a.name);
  a.body.position.set(a.x, a.y, a.z); a.body.rotation.set(0, a.yaw, 0); a.body.visible = a.alive; a.deadT = undefined;
  scene.add(a.body);
}

const roster = () => api.game.actors.map((a, i) => ({ name: i ? a.name : name, team: a.team }));
const sendRoster = () => toAll({ t: 'roster', list: roster() });
const startMessage = c => ({ t: 'start', data: api.game.mapData, o: api.game.options, src: api.game.source, you: c.actor, list: roster(), w: snapshot() });
const snapshot = () => {
  const g = api.game;
  return { t: 'w', ph: g.phase, pt: g.phaseT, rt: g.roundTime, r: g.round, sc: g.score,
    a: g.actors.map(a => [round(a.x), round(a.y), round(a.z), round(a.yaw), a.hp, a.armor, a.alive, a.kills, a.deaths, !!a.crouch]) };
};

function fromGuest(c, m) {
  const { game } = api, a = game.actors[c.actor];
  if (!game.running || !a || a.remote !== c) return;
  if (m.t === 's') {
    if (m.r === game.round && a.alive && [m.x, m.y, m.z, m.yaw].every(Number.isFinite)) { a.goal = [m.x, m.y, m.z, m.yaw]; a.crouch = !!m.c; }
  } else if (m.t === 'hit') {
    const v = game.actors[m.v];
    if (v && game.phase !== 'buy' && (v === a || v.team !== a.team) && m.dmg > 0) api.damage(v, Math.min(m.dmg, 400), a, m.head, m.wpn);
  } else if (m.t === 'vest') a.armor = 100;
  else if (m.t === 'shot') { m.i = c.actor; remoteShot(m); toAll(m, c); }
  else if (m.t === 'nade' && [m.x, m.y, m.z, m.vx, m.vy, m.vz].every(Number.isFinite)) { m.i = c.actor; api.ghostGrenade(m); toAll(m, c); }
}

// ---------- convidado ----------
function lost(message) {
  const playing = api.game.running;
  if (playing) api.quit(); else online.leave();
  info(message);
}

async function joinClick() {
  const wanted = $('mpCode').value.trim().toUpperCase();
  if (!wanted) return info('Digite o código da sala.');
  goFullscreen(); saveOptions();
  online.leave();
  const mine = ticket;
  busy(true); info('Conectando…');
  name = clean($('mpName').value); code = wanted;
  initAudio(+$('volume').value); // o toque no botão libera o som no celular
  try {
    const conn = await joinRoom(wanted, { t: 'hi', name, v: VERSION }, info);
    if (mine !== ticket) return conn.close();
    link = conn;
    conn.onclose = () => lost('O anfitrião saiu.');
    info('Conectado! Aguarde o anfitrião começar.' + (conn.kind === 'relay' ? ' (rota reserva)' : ''));
    heartbeat();
    conn.listen(m => { if (link === conn) fromHost(m); });
  } catch (e) {
    if (mine === ticket) online.leave('Não encontrei a sala ' + wanted + ' (' + e.message + '). Confira o código e a internet.');
  }
}

function build(m) {
  const { game } = api;
  const o = { ...m.o, sens: +$('sens').value, volume: +$('volume').value, gfx: $('gfx').value, shake: $('shake').value === 'sim', allies: 0, enemies: 0 };
  initAudio(o.volume);
  game.options = o; game.mapData = m.data;
  const world = buildWorld(m.data, o.size, { seed: Math.abs(Math.round(o.city.lat * 1e4) ^ Math.round(o.city.lon * 1e4)), fillHouses: o.fill });
  api.setup(world, m.src);
  flip = m.list[m.you].team; armorSeen = 0;
  const me = game.player;
  game.actors = m.list.map((s, i) => {
    if (i === m.you) return Object.assign(me, { team: 0 });
    const a = { name: s.name, team: s.team ^ flip, remote: 1, x: 0, y: 0, z: 0, yaw: 0, hp: 100, armor: 0, alive: true, kills: 0, deaths: 0, lastShot: -9 };
    rebody(a, i);
    return a;
  });
  apply(m.w, true);
  $('again').hidden = true;
  api.enterGuest();
}

function apply(m, first) {
  const { game, hud } = api;
  if (game.phase === 'buy' && m.ph === 'live') { hud.shop(false); sound('go'); hud.center('Valendo!', '', 1.2); }
  game.phase = m.ph; game.phaseT = m.pt; game.roundTime = m.rt; game.round = m.r;
  game.score = flip ? [m.sc[1], m.sc[0]] : [...m.sc];
  m.a.forEach(([x, y, z, yaw, hp, armor, alive, kills, deaths, crouch], i) => {
    const a = game.actors[i];
    if (!a) return;
    if (a.isPlayer) {
      if (first) Object.assign(a, { x, y, z, yaw, vy: 0 });
      if (hp < a.hp && !first) { sound('hurt'); hud.pain(); }
      if (!first && a.armor > armorSeen) toHost({ t: 'vest' }); else a.armor = armor;
      armorSeen = armor;
    } else {
      a.armor = armor; a.crouch = crouch; a.goal = [x, y, z, yaw];
      if (first || (!a.alive && alive)) {
        Object.assign(a, { x, y, z, yaw, deadT: undefined });
        a.body.position.set(x, y, z); a.body.rotation.set(0, yaw, 0); a.body.visible = alive;
        a.body.userData.legL.rotation.x = a.body.userData.legR.rotation.x = 0;
      } else if (!alive && a.deadT === undefined && a.body.visible) a.body.visible = false;
    }
    Object.assign(a, { hp, alive, kills, deaths });
  });
}

function fromHost(m) {
  if (!m || typeof m !== 'object') return;
  heard = performance.now();
  $('netwait').hidden = true;
  if (m.t === 'start') return build(m);
  if (m.t === 'bye') return lost('O anfitrião saiu da sala.');
  if (m.t === 'full') return lost('A sala está cheia.');
  if (m.t === 'old') return lost('A sala usa outra versão do jogo. Atualizem os dois.');
  const { game, hud } = api;
  if (!game.running) return;
  if (m.t === 'w') apply(m);
  else if (m.t === 'round') { api.startRound(); apply(m.w, true); }
  else if (m.t === 'roster') m.list.forEach((s, i) => { const a = game.actors[i]; if (a && !a.isPlayer && a.name !== s.name) { a.name = s.name; rebody(a, i); } });
  else if (m.t === 'shot') { if (game.actors[m.i] !== game.player) remoteShot(m); }
  else if (m.t === 'nade') { if (game.actors[m.i] !== game.player) api.ghostGrenade(m); }
  else if (m.t === 'kill') { const v = game.actors[m.v]; if (v && v.alive) api.kill(v, game.actors[m.k], m.head, m.wpn); }
  else if (m.t === 'hurt') { const p = game.player; hud.damageFrom(Math.atan2(m.x - p.x, m.z - p.z) - p.yaw); }
  else if (m.t === 'end') { const w = m.w ^ flip; api.endRound(w, m.time ? 'Tempo esgotado' : w ? 'Seu time foi eliminado' : 'Adversários eliminados'); }
  else if (m.t === 'over') { game.score = flip ? [m.sc[1], m.sc[0]] : m.sc; api.matchOver(); }
}

// ---------- comum ----------
function remoteShot(m) {
  const { game } = api, a = game.actors[m.i], w = WEAPONS[m.k];
  if (!a || !w || a.isPlayer || !m.e || !m.d) return;
  const { e, d } = m, len = raycast(game.world, e.x, e.y, e.z, d.x, d.y, d.z, w.range);
  if (w.range > 5) api.fx().tracer(e, { x: e.x + d.x * len, y: e.y + d.y * len, z: e.z + d.z * len });
  if (w.snd) game.playAt(w.snd, a);
  a.lastShot = game.time; // aparece no radar de quem é adversário
  game.muzzle(a);
}

function pose(a, x, y, z, yaw, dt) {
  const moved = Math.hypot(x - a.x, z - a.z);
  a.x = x; a.y = y; a.z = z; a.yaw = yaw; a.speedNow = moved / Math.max(dt, 0.001);
  if (!a.body || !a.alive) return;
  a.walk = (a.walk || 0) + moved * 4;
  const u = a.body.userData, swing = moved > 0.002 ? Math.sin(a.walk) * 0.6 : 0;
  u.legL.rotation.x = swing; u.legR.rotation.x = -swing;
  a.body.position.set(x, y, z); a.body.rotation.y = yaw;
}
