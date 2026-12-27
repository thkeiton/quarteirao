// Sala por retransmissão (rota reserva). As mensagens vão cifradas com o código da sala:
// quem só observa o servidor público não lê nomes nem posições.
import { mqttConnect } from './mqtt.js';
import { NET } from '../config.js';

const enc = new TextEncoder(), dec = new TextDecoder();
const CHUNK = 48000, HEAD = 15;
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
const randomId = () => Math.random().toString(36).slice(2, 10).padEnd(8, '0');

async function roomKeys(code) {
  const base = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: enc.encode('quarteirao-v3'), iterations: 60000, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 128 }, false, ['encrypt', 'decrypt']);
  const topic = 'q3/' + hex(await crypto.subtle.digest('SHA-256', enc.encode('sala:' + code))).slice(0, 24);
  return { key, topic };
}

const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

// Transforma objetos em quadros cifrados e de volta.
function codec(key, me) {
  let msgId = 0;
  const parts = new Map();
  return {
    async encode(obj) {
      let data = enc.encode(JSON.stringify(obj)), zip = 0;
      if (data.length > 900 && typeof CompressionStream === 'function') { data = await pipe(data, new CompressionStream('gzip')); zip = 1; }
      const total = Math.max(1, Math.ceil(data.length / CHUNK)), id = ++msgId, frames = [];
      for (let i = 0; i < total; i++) {
        const slice = data.subarray(i * CHUNK, (i + 1) * CHUNK), plain = new Uint8Array(HEAD + slice.length), v = new DataView(plain.buffer);
        plain.set(enc.encode(me), 0); plain[8] = zip; v.setUint16(9, id & 65535); v.setUint16(11, i); v.setUint16(13, total);
        plain.set(slice, HEAD);
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain));
        const out = new Uint8Array(12 + sealed.length); out.set(iv); out.set(sealed, 12); frames.push(out);
      }
      return frames;
    },
    async decode(payload) {
      let plain;
      try { plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: payload.subarray(0, 12) }, key, payload.subarray(12))); }
      catch { return null; } // não é da nossa sala
      const v = new DataView(plain.buffer), from = dec.decode(plain.subarray(0, 8));
      const zip = plain[8], id = v.getUint16(9), i = v.getUint16(11), total = v.getUint16(13);
      if (total > 400) return null;
      let data = plain.subarray(HEAD);
      if (total > 1) {
        const k = from + ':' + id, p = parts.get(k) || { got: new Array(total), n: 0 };
        parts.set(k, p);
        if (!p.got[i]) { p.got[i] = data.slice(); p.n++; }
        if (p.n < total) return null;
        parts.delete(k);
        data = new Uint8Array(p.got.reduce((s, c) => s + c.length, 0));
        let at = 0; for (const c of p.got) { data.set(c, at); at += c.length; }
      }
      if (zip) data = await pipe(data, new DecompressionStream('gzip'));
      try { return { from, msg: JSON.parse(dec.decode(data)) }; } catch { return null; }
    },
  };
}

const queue = () => { let last = Promise.resolve(); return fn => (last = last.then(fn).catch(e => console.warn('rede', e))); };

// Anfitrião: fica em todos os servidores; cada convidado vira uma "ligação" igual à direta.
export async function relayHost(code, onPeer) {
  const { key, topic } = await roomKeys(code);
  const links = [];
  const results = await Promise.allSettled(NET.brokers.map(async url => {
    const me = randomId(), c = codec(key, me), inbox = queue(), outbox = queue(), guests = new Map();
    let client;
    const send = (to, obj) => outbox(async () => { for (const f of await c.encode(obj)) client.publish(to, f); });
    const drop = id => { const g = guests.get(id); if (!g) return; guests.delete(id); g.open = false; g.onclose?.(); };
    client = await mqttConnect(url, {
      topics: [topic + '/h'],
      onMessage: (_t, payload) => inbox(async () => {
        const r = await c.decode(payload);
        if (!r) return;
        let g = guests.get(r.from);
        if (r.msg.t === 'bye') return drop(r.from);
        if (!g) {
          if (r.msg.t !== 'hi') return;
          g = { kind: 'relay', open: true, send: o => send(topic + '/g/' + r.from, o), close: () => { send(topic + '/g/' + r.from, { t: 'bye' }); drop(r.from); } };
          guests.set(r.from, g); send(topic + '/g/' + r.from, { t: 'ok' }); onPeer(g);
        }
        g.onmessage?.(r.msg);
      }),
      onClose: () => { for (const id of [...guests.keys()]) drop(id); },
    });
    links.push({
      broadcast: o => { if (guests.size && client.backlog < 200000) send(topic + '/all', o); },
      close: () => { send(topic + '/all', { t: 'bye' }); outbox(async () => client.close()); },
    });
  }));
  if (!links.length) throw new Error(results[0]?.reason?.message || 'sem servidor');
  return { broadcast: o => links.forEach(l => l.broadcast(o)), close: () => links.forEach(l => l.close()) };
}

// Convidado: tenta os servidores em ordem até o anfitrião responder.
export async function relayJoin(code, hello) {
  const { key, topic } = await roomKeys(code);
  for (const url of NET.brokers) {
    const me = randomId(), c = codec(key, me), inbox = queue(), outbox = queue(), backlog = [];
    let client, answered;
    const conn = {
      kind: 'relay', open: false, onmessage: null, onclose: null,
      send: o => outbox(async () => { for (const f of await c.encode(o)) client.publish(topic + '/h', f); }),
      close: () => { if (!conn.open) return; conn.open = false; conn.send({ t: 'bye' }); outbox(async () => client.close()); },
    };
    const heard = new Promise(r => { answered = r; });
    const drop = () => { if (!conn.open) return; conn.open = false; client.close(); conn.onclose?.(); };
    try {
      const will = (await c.encode({ t: 'bye' }))[0];
      client = await mqttConnect(url, {
        topics: [topic + '/g/' + me, topic + '/all'], will: { topic: topic + '/h', payload: will }, onClose: drop,
        onMessage: (t, payload) => inbox(async () => {
          const r = await c.decode(payload);
          if (!r) return;
          if (t === topic + '/g/' + me) answered(true);
          if (r.msg.t === 'bye') return drop();
          if (conn.onmessage) conn.onmessage(r.msg); else backlog.push(r.msg);
        }),
      });
    } catch { continue; }
    conn.open = true; conn.send(hello);
    if (await Promise.race([heard, new Promise(r => setTimeout(r, 4000, false))])) {
      conn.listen = fn => { conn.onmessage = fn; while (backlog.length) fn(backlog.shift()); };
      return conn;
    }
    conn.open = false; client.close();
  }
  throw new Error('sala não encontrada');
}
