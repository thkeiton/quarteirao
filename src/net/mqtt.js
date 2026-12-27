// Cliente MQTT 3.1.1 mínimo (só o que o jogo usa: conectar, assinar, publicar sem confirmação).
const enc = new TextEncoder(), dec = new TextDecoder();
const str = s => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
function packet(type, head, body = new Uint8Array(0)) {
  let n = head.length + body.length;
  const len = [];
  do { let d = n % 128; n = Math.floor(n / 128); if (n) d |= 128; len.push(d); } while (n);
  const out = new Uint8Array(1 + len.length + head.length + body.length);
  out[0] = type; out.set(len, 1); out.set(head, 1 + len.length); out.set(body, 1 + len.length + head.length);
  return out;
}

export function mqttConnect(url, { topics = [], will, onMessage, onClose, timeout = 8000 } = {}) {
  return new Promise((resolve, reject) => {
    let ws, buf = new Uint8Array(0), ready = false, closed = false, ping = null, lastIn = Date.now();
    try { ws = new WebSocket(url, 'mqtt'); } catch (e) { return reject(e); }
    ws.binaryType = 'arraybuffer';
    const timer = setTimeout(() => { end(); reject(new Error('tempo esgotado')); }, timeout);
    const api = {
      publish(topic, payload) { if (ready && ws.readyState === 1) ws.send(packet(0x30, str(topic), payload)); },
      get open() { return ready && ws.readyState === 1; },
      get backlog() { return ws.bufferedAmount; },
      close() { if (ws.readyState === 1) ws.send(new Uint8Array([0xe0, 0])); end(); },
    };
    function end() {
      if (closed) return;
      closed = true; clearTimeout(timer); clearInterval(ping);
      const was = ready; ready = false;
      try { ws.close(); } catch { /* já fechado */ }
      if (was) onClose?.(); else reject(new Error('sem conexão'));
    }
    ws.onopen = () => {
      const id = 'q' + Math.random().toString(36).slice(2, 14);
      const flags = 0x02 | (will ? 0x04 : 0);
      const head = [...str('MQTT'), 4, flags, 0, 30, ...str(id)];
      if (will) head.push(...str(will.topic), will.payload.length >> 8, will.payload.length & 255, ...will.payload);
      ws.send(packet(0x10, head));
    };
    ws.onerror = end; ws.onclose = end;
    ws.onmessage = e => {
      lastIn = Date.now();
      const chunk = new Uint8Array(e.data), joined = new Uint8Array(buf.length + chunk.length);
      joined.set(buf); joined.set(chunk, buf.length); buf = joined;
      for (;;) {
        let n = 0, mul = 1, i = 1, d = 128;
        while (d & 128) { if (i >= buf.length) return; d = buf[i++]; n += (d & 127) * mul; mul *= 128; if (i > 5) return end(); }
        if (buf.length < i + n) return;
        const type = buf[0] >> 4, body = buf.subarray(i, i + n);
        buf = buf.slice(i + n);
        if (type === 2) { // CONNACK
          if (body[1] !== 0) return end();
          ws.send(packet(0x82, [0, 1, ...topics.flatMap(t => [...str(t), 0])]));
        } else if (type === 9) { // SUBACK
          ready = true; clearTimeout(timer);
          ping = setInterval(() => { if (Date.now() - lastIn > 45000) return end(); if (ws.readyState === 1) ws.send(new Uint8Array([0xc0, 0])); }, 15000);
          resolve(api);
        } else if (type === 3) { // PUBLISH
          const tl = (body[0] << 8) | body[1];
          onMessage?.(dec.decode(body.subarray(2, 2 + tl)), body.slice(2 + tl));
        }
      }
    };
  });
}
