import { WEAPONS } from './weapons.js';
import CITIES from 'virtual:cities';
import { ads } from './ads.js';

const $ = id => document.getElementById(id);
const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const UFS = [...new Set(CITIES.map(c => c[1]))].sort();
const list = CITIES.map(([name, uf, lat, lon, cap]) => ({ name, uf, lat, lon, cap, key: norm(name) })).sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
let selected = null, api = null;

export const ui = {
  status: m => { $('status').textContent = m; $('status').className = ''; },
  fail: m => { ui.menu(); $('status').textContent = m; $('status').className = 'bad'; $('fallback').hidden = false; },
  menu() { show('menu'); $('play').disabled = false; $('status').textContent = ''; },
  play() { show('hud'); $('play').disabled = false; },
  pause(v, title = 'Pausado', button = 'Continuar') { $('pause').hidden = !v; $('pauseTitle').textContent = title; $('resume').textContent = button; },
  over(score, p) {
    $('overTitle').textContent = score[0] > score[1] ? 'Vitória!' : 'Derrota';
    $('overText').textContent = `Placar ${score[0]} x ${score[1]} · você fez ${p.kills} abates e caiu ${p.deaths} vezes`;
    $('over').hidden = false;
  },
};
function show(id) {
  document.body.classList.toggle('playing', id === 'hud');
  for (const s of ['menu', 'hud']) $(s).hidden = s !== id;
  $('pause').hidden = $('over').hidden = true;
}

function select(c) {
  selected = c;
  $('city').value = c.name; $('uf').value = c.uf; $('matches').innerHTML = '';
  $('chosen').textContent = `${c.name} – ${c.uf} (${c.lat.toFixed(4)}, ${c.lon.toFixed(4)})`;
}
function search() {
  const q = norm($('city').value), uf = $('uf').value;
  selected = null; $('chosen').textContent = 'Nenhuma cidade escolhida';
  const found = list.filter(c => (!uf || c.uf === uf) && c.key.includes(q))
    .sort((a, b) => (b.key === q) - (a.key === q) || b.key.startsWith(q) - a.key.startsWith(q) || b.cap - a.cap).slice(0, 8);
  const box = $('matches'); box.innerHTML = '';
  if (!q) return;
  for (const c of found) {
    const b = document.createElement('button'); b.type = 'button';
    b.textContent = `${c.name} – ${c.uf}`; b.onclick = () => { $('coords').value = ''; select(c); }; box.appendChild(b);
  }
  if (!found.length) box.textContent = 'Nenhuma cidade encontrada';
  if (found[0] && found[0].key === q && (found.length === 1 || found[1].key !== q)) { selected = found[0]; $('chosen').textContent = `${found[0].name} – ${found[0].uf}`; }
}

// aceita "-7.11509, -34.86410" (formato copiado do Google Maps)
export function parseCoords(s) {
  const m = s.trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*[,; ]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (!m) return null;
  const lat = +m[1], lon = +m[2];
  return lat >= -34 && lat <= 6 && lon >= -74 && lon <= -28 ? { lat, lon } : null;
}

const STORE = 'quarteirao.opcoes';
const FIELDS = ['uf', 'city', 'coords', 'size', 'enemies', 'allies', 'difficulty', 'time', 'wins', 'sens', 'volume', 'gfx', 'shake', 'sign', 'mpName', 'mpSize', 'mpMode'];

export function saveOptions() {
  try { localStorage.setItem(STORE, JSON.stringify(Object.fromEntries(FIELDS.map(f => [f, $(f).value])))); } catch { /* sem armazenamento */ }
}

function begin(training) {
  let city = selected;
  const coords = $('coords').value.trim();
  if (coords) {
    const p = parseCoords(coords);
    if (!p) return void (ui.status('Coordenadas inválidas. Use o formato -7.11509, -34.86410 (dentro do Brasil).'), $('status').className = 'bad');
    city = { name: `Coordenadas ${p.lat.toFixed(4)}, ${p.lon.toFixed(4)}`, uf: '', ...p };
  }
  if (training) city = city || { name: 'Treino', uf: '', lat: 1, lon: 1 };
  if (!city) return void (ui.status('Escolha uma cidade na lista (ou cole coordenadas).'), $('status').className = 'bad');
  saveOptions();
  $('play').disabled = true; $('fallback').hidden = true;
  api.start({ city, training, size: +$('size').value, enemies: +$('enemies').value, allies: +$('allies').value,
    difficulty: $('difficulty').value, time: $('time').value, wins: +$('wins').value, sens: +$('sens').value,
    volume: +$('volume').value, fill: $('fill').checked,
    gfx: $('gfx').value, shake: $('shake').value === 'sim', sign: $('sign').value.trim().slice(0, 16) });
}

export function initUI(a) {
  api = a;
  for (const uf of UFS) $('uf').add(new Option(uf, uf));
  $('city').oninput = () => { $('coords').value = ''; search(); };
  $('uf').onchange = () => { $('city').value = ''; search(); $('city').focus(); };
  $('random').onclick = () => {
    const uf = $('uf').value, pool = list.filter(c => !uf || c.uf === uf);
    $('coords').value = '';
    select(pool[Math.floor(Math.random() * pool.length)]);
  };
  $('form').onsubmit = e => { e.preventDefault(); begin(false); };
  $('fallback').onclick = () => begin(true);
  $('resume').onclick = api.resume;
  $('quit').onclick = $('quit2').onclick = api.quit;
  $('again').onclick = api.rematch;
  $('privacyOpen').onclick = () => { $('privacy').hidden = false; };
  $('adsOptions').onclick = () => ads.privacyForm();
  $('privacyClose').onclick = () => { $('privacy').hidden = true; };
  // em telas baixas as opções começam fechadas, para o botão JOGAR aparecer sem rolar
  if (matchMedia('(max-height: 600px)').matches) $('optMore').open = $('mpBox').open = false; // celular deitado: menu cabe na tela
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || '{}');
    for (const f of FIELDS) if (saved[f] !== undefined) $(f).value = saved[f];
    const c = list.find(x => x.name === saved.city && x.uf === saved.uf);
    if (c) select(c);
  } catch { /* ignora */ }
  if (api.touch) initTouch();
}

function initTouch() {
  document.body.classList.add('touch');
  const inp = api.input;
  let stick = null, aim = null;
  $('pad').addEventListener('pointerdown', e => {
    e.preventDefault();
    if (e.clientX < innerWidth * 0.42 && !stick) stick = { id: e.pointerId, x: e.clientX, y: e.clientY };
    else if (!aim) aim = { id: e.pointerId, x: e.clientX, y: e.clientY };
  });
  addEventListener('pointermove', e => {
    if (stick?.id === e.pointerId) {
      inp.jx = Math.max(-1, Math.min(1, (e.clientX - stick.x) / 50));
      inp.jz = Math.max(-1, Math.min(1, (e.clientY - stick.y) / 50));
    } else if (aim?.id === e.pointerId) { api.look(e.clientX - aim.x, e.clientY - aim.y); aim.x = e.clientX; aim.y = e.clientY; }
  });
  const up = e => {
    if (stick?.id === e.pointerId) { stick = null; inp.jx = inp.jz = 0; }
    if (aim?.id === e.pointerId) aim = null;
  };
  addEventListener('pointerup', up); addEventListener('pointercancel', up);
  const hold = (id, down, release = () => {}) => {
    $(id).addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); down(); });
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) $(id).addEventListener(ev, release);
  };
  hold('tFire', () => { inp.fire = inp.firePressed = true; }, () => { inp.fire = false; });
  hold('tJump', () => { inp.jump = true; }, () => { inp.jump = false; });
  hold('tReload', () => api.reload());
  hold('tNext', () => api.next());
  hold('tAim', () => api.aim());
  hold('tPause', () => api.pause());
  hold('tMap', () => api.action('KeyM'));
}

// ---------- HUD ----------
const timers = {};
const later = (key, ms, fn) => { clearTimeout(timers[key]); timers[key] = setTimeout(fn, ms); };
let info = null;

export const hud = {
  reset(o, source, world) {
    info = { o, source, world };
    $('numbers').innerHTML = ''; $('announce').hidden = true; $('pain').hidden = true; $('low').hidden = true;
    $('feed').innerHTML = ''; $('center').hidden = true; $('board').hidden = true; $('bigmap').hidden = true; $('shop').hidden = true;
    $('where').textContent = o.training ? 'Cidade de treino (fictícia)' : `${o.city.name}${o.city.uf ? ' – ' + o.city.uf : ''}`;
    const { mapped, generated } = world.stats;
    hud.toast(o.training ? 'Modo treino: este mapa não é real.' :
      `Mapa: ${source} · ${mapped} construções do mapa, ${generated} geradas pelo jogo`, 7000);
  },
  update(game, input) {
    const p = game.player, w = WEAPONS[p.cur], a = p.ammo[p.cur];
    $('hp').textContent = Math.max(0, p.hp); $('hpBar').style.width = Math.max(0, Math.min(100, p.hp)) + '%';
    $('low').hidden = !(p.alive && p.hp < 35);
    $('armor').textContent = Math.ceil(p.armor); $('money').textContent = '$ ' + p.money;
    $('weapon').textContent = p.cur === 'grenade' ? 'Granada' : w.name;
    $('ammo').textContent = p.cur === 'grenade' ? p.grenades : !w.mag ? '—' : p.reloading > 0 ? 'recarregando…' : `${a.mag} / ${a.res}`;
    const t = Math.max(0, Math.ceil(game.phase === 'buy' ? game.phaseT : game.roundTime));
    $('clock').textContent = `${(t / 60) | 0}:${String(t % 60).padStart(2, '0')}`;
    $('clock').classList.toggle('buy', game.phase === 'buy');
    const alive = team => game.actors.filter(x => x.alive && x.team === team).length;
    $('blue').textContent = game.score[0]; $('red').textContent = game.score[1];
    $('blueAlive').textContent = '▮'.repeat(alive(0)); $('redAlive').textContent = '▮'.repeat(alive(1));
    const gap = 4 + (w ? w.spread * 260 : 10) + p.recoil * 120 + Math.min(p.speedNow, 6) * 1.5 + (p.onGround ? 0 : 8);
    $('cross').style.setProperty('--gap', gap + 'px');
    $('cross').hidden = !p.alive || (w?.scope && !input.aim);
    $('scope').hidden = !(input.aim && p.alive);
    $('dead').hidden = p.alive;
    $('street').textContent = streetAt(game.world, p.x, p.z);
  },
  toast(m, ms = 2000) { $('toast').textContent = m; $('toast').hidden = false; later('toast', ms, () => { $('toast').hidden = true; }); },
  center(title, sub = '', secs = 2.5) {
    $('centerTitle').textContent = title; $('centerSub').textContent = sub; $('center').hidden = false;
    later('center', secs * 1000, () => { $('center').hidden = true; });
  },
  shop(open, p) {
    $('shop').hidden = !open;
    if (!open || !p) return;
    const items = [['smg', 'Submetralhadora', 1200], ['rifle', 'Fuzil', 2700], ['sniper', 'Rifle de precisão', 3800], ['vest', 'Colete', 650], ['grenade', 'Granada', 300], ['ammo', 'Munição', 200]];
    const box = $('shopItems'); box.innerHTML = '';
    items.forEach(([id, label, price], i) => {
      const b = document.createElement('button'); b.type = 'button';
      b.textContent = `${i + 1} · ${label} — $${price}`; b.disabled = p.money < price;
      b.onclick = () => api.buy(id); box.appendChild(b);
    });
  },
  shopOpen: () => !$('shop').hidden,
  map(open) { $('bigmap').hidden = !open; },
  mapOpen: () => !$('bigmap').hidden,
  hitmarker(head) { const e = $('hit'); e.className = head ? 'head' : ''; e.hidden = false; later('hit', 110, () => { e.hidden = true; }); },
  damageFrom(angle) {
    const e = $('hurt'); e.hidden = false; e.style.transform = `rotate(${-angle}rad)`; later('hurt', 600, () => { e.hidden = true; });
  },
  announce(title, sub = '', small = false) {
    const e = $('announce'); e.hidden = false; e.className = small ? 'small' : '';
    $('announceTitle').textContent = title; $('announceSub').textContent = sub;
    e.style.animation = 'none'; void e.offsetWidth; e.style.animation = '';
    later('announce', small ? 900 : 1600, () => { e.hidden = true; });
  },
  number(x, y, value, head) {
    const d = document.createElement('b'); d.textContent = Math.round(value); d.className = head ? 'head' : '';
    d.style.left = x + (Math.random() * 30 - 15) + 'px'; d.style.top = y + 'px';
    $('numbers').appendChild(d); setTimeout(() => d.remove(), 700);
  },
  pain() { const e = $('pain'); e.hidden = false; e.style.animation = 'none'; void e.offsetWidth; e.style.animation = ''; later('pain', 450, () => { e.hidden = true; }); },
  feed(from, to, head, weapon) {
    const d = document.createElement('div');
    const tag = a => { const s = document.createElement('b'); s.textContent = a.name; s.className = 't' + a.team; return s; };
    if (from) { const w = document.createElement('i'); w.textContent = ` ${weapon || ''}${head ? ' ◎' : ''} ▸ `; d.append(tag(from), w); }
    d.append(tag(to));
    $('feed').prepend(d);
    setTimeout(() => d.remove(), 5000);
  },
  board(open, game) {
    $('board').hidden = !open;
    if (!open) return;
    const t = $('boardRows'); t.innerHTML = '';
    for (const a of [...game.actors].sort((x, y) => x.team - y.team || y.kills - x.kills)) {
      const tr = t.insertRow(); tr.className = 't' + a.team + (a.alive ? '' : ' out');
      for (const v of [a.name, a.team ? 'Vermelho' : 'Azul', a.kills, a.deaths]) tr.insertCell().textContent = v;
    }
  },
};

function streetAt(w, x, z) {
  const i = Math.floor(x), j = Math.floor(z);
  for (let r = 0; r <= 8; r++)
    for (let dj = -r; dj <= r; dj++)
      for (let di = -r; di <= r; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
        const a = i + di, b = j + dj;
        if (a >= 0 && b >= 0 && a < w.N && b < w.N && w.nameId[b * w.N + a] >= 0) return w.names[w.nameId[b * w.N + a]].name;
      }
  return '';
}

// ---------- radar e mapa ----------
let mapImg = null;
export function makeMapImage(w) {
  const { N } = w;
  mapImg = document.createElement('canvas'); mapImg.width = mapImg.height = N;
  const g = mapImg.getContext('2d'), img = g.createImageData(N, N);
  const ground = [[92, 96, 104], [150, 148, 140], [70, 118, 62], [44, 92, 150], [190, 172, 120], [118, 96, 72], [120, 116, 90], [176, 178, 180]];
  for (let k = 0; k < N * N; k++) {
    let c = ground[w.ground[k]];
    if (w.H[k] > 0) c = w.kind[k] === 4 ? [44, 90, 40] : w.kind[k] >= 3 && w.kind[k] !== 6 ? [180, 140, 90] : [208, 196, 172];
    img.data.set([c[0], c[1], c[2], 255], k * 4);
  }
  g.putImageData(img, 0, 0);
}
const dot = (g, x, z, r, color) => { g.fillStyle = color; g.beginPath(); g.arc(x, z, r, 0, 7); g.fill(); };
const visibleToRadar = (game, a) => a.team === 0 || game.time - a.lastShot < 1.5 ||
  game.actors.some(m => m.team === 0 && m.alive && m.target === a);

export function drawRadar(game) {
  const cv = $('radar'), g = cv.getContext('2d'), p = game.player, s = cv.width, zoom = s / 80;
  g.clearRect(0, 0, s, s); g.save();
  g.beginPath(); g.arc(s / 2, s / 2, s / 2, 0, 7); g.clip();
  g.fillStyle = '#111'; g.fillRect(0, 0, s, s);
  g.translate(s / 2, s / 2); g.rotate(p.yaw + Math.PI); g.scale(zoom, zoom); g.translate(-p.x, -p.z);
  g.imageSmoothingEnabled = false; g.drawImage(mapImg, 0, 0);
  for (const a of game.actors) if (a !== p && a.alive && visibleToRadar(game, a)) dot(g, a.x, a.z, 3.5 / zoom, a.team ? '#ff4d3a' : '#46a0ff');
  g.restore();
  g.fillStyle = '#fff'; g.beginPath(); g.moveTo(s / 2, s / 2 - 8); g.lineTo(s / 2 + 5, s / 2 + 6); g.lineTo(s / 2 - 5, s / 2 + 6); g.fill();
}

export function drawFullMap(game) {
  const cv = $('mapCanvas'), g = cv.getContext('2d'), w = game.world, s = cv.width, k = s / w.N, p = game.player;
  g.imageSmoothingEnabled = false; g.drawImage(mapImg, 0, 0, s, s);
  g.font = 'bold 13px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 3;
  const used = [];
  for (const n of [...w.names].sort((a, b) => b.cells.length - a.cells.length)) {
    if (n.cells.length < 60) continue;
    const m = n.cells[n.cells.length >> 1], x = ((m % w.N) + 0.5) * k, y = (((m / w.N) | 0) + 0.5) * k;
    const half = g.measureText(n.name).width / 2;
    const tx = Math.max(half + 2, Math.min(s - half - 2, x));
    if (used.some(u => Math.abs(u[0] - tx) < u[2] + half && Math.abs(u[1] - y) < 15)) continue;
    used.push([tx, y, half]);
    g.strokeStyle = '#000'; g.strokeText(n.name, tx, y); g.fillStyle = '#fff'; g.fillText(n.name, tx, y);
  }
  for (const a of game.actors) if (a !== p && a.alive && visibleToRadar(game, a)) dot(g, a.x * k, a.z * k, 5, a.team ? '#ff4d3a' : '#46a0ff');
  dot(g, p.x * k, p.z * k, 7, '#fff'); dot(g, p.x * k + Math.sin(p.yaw) * 11, p.z * k + Math.cos(p.yaw) * 11, 3, '#fff');
}
