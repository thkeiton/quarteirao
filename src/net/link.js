// Junta as duas rotas: ligação direta (WebRTC/PeerJS) e retransmissão (MQTT).
// As duas entregam "ligações" iguais: { send, close, open, onmessage, onclose }.
import { Peer } from 'peerjs';
import { NET } from '../config.js';
import { relayHost, relayJoin } from './relay.js';

const PREFIX = 'quarteirao-';
const options = () => ({ ...(NET.peer || {}), config: { iceServers: NET.iceServers, sdpSemantics: 'unified-plan' } });

function wrap(dc, peer) {
  const conn = {
    kind: 'p2p', open: true, onmessage: null, onclose: null,
    send(o) { if (conn.open && dc.open) dc.send(o); },
    close() { conn.open = false; setTimeout(() => { dc.close(); peer?.destroy(); }, 150); },
  };
  const gone = () => { if (!conn.open) return; conn.open = false; conn.onclose?.(); };
  dc.on('data', m => conn.onmessage?.(m));
  dc.on('close', gone);
  dc.on('error', gone);
  dc.on('iceStateChanged', s => { if (s === 'failed' || s === 'closed') gone(); });
  return conn;
}

function directHost(code, onPeer) {
  return new Promise((resolve, reject) => {
    if (!window.RTCPeerConnection) return reject(new Error('sem WebRTC'));
    const peer = new Peer(PREFIX + code, options());
    const conns = new Set();
    const timer = setTimeout(() => { peer.destroy(); reject(new Error('tempo esgotado')); }, NET.directTimeout);
    peer.on('open', () => {
      clearTimeout(timer);
      resolve({
        broadcast: o => { for (const c of conns) c.send(o); },
        close: () => setTimeout(() => peer.destroy(), 200),
      });
    });
    peer.on('connection', dc => dc.on('open', () => {
      const conn = wrap(dc);
      conns.add(conn);
      onPeer(conn);
      const was = conn.onclose;
      conn.onclose = () => { conns.delete(conn); was?.(); };
    }));
    // perder o servidor de apresentação não derruba quem já está ligado
    peer.on('disconnected', () => { if (!peer.destroyed) setTimeout(() => { if (!peer.destroyed) peer.reconnect(); }, 3000); });
    peer.on('error', e => { clearTimeout(timer); reject(new Error(e.type)); });
  });
}

function directJoin(code, hello) {
  return new Promise((resolve, reject) => {
    if (!window.RTCPeerConnection) return reject(new Error('sem WebRTC'));
    const peer = new Peer(options());
    let done = false;
    const fail = why => { if (done) return; done = true; clearTimeout(timer); peer.destroy(); reject(new Error(why)); };
    const timer = setTimeout(() => fail('tempo esgotado'), NET.directTimeout);
    peer.on('error', e => fail(e.type));
    peer.on('open', () => {
      const dc = peer.connect(PREFIX + code, { reliable: true });
      dc.on('error', () => fail('falha'));
      dc.on('open', () => {
        if (done) return;
        done = true; clearTimeout(timer);
        const conn = wrap(dc, peer), backlog = [];
        conn.onmessage = m => backlog.push(m);
        conn.listen = fn => { conn.onmessage = fn; while (backlog.length) fn(backlog.shift()); };
        conn.send(hello);
        resolve(conn);
      });
    });
  });
}

export async function createRoom(code, onPeer) {
  const routes = (await Promise.allSettled([directHost(code, onPeer), relayHost(code, onPeer)])).filter(r => r.status === 'fulfilled').map(r => r.value);
  if (!routes.length) throw new Error('sem conexão com os servidores');
  return { routes: routes.length, broadcast: o => routes.forEach(r => r.broadcast(o)), close: () => routes.forEach(r => r.close()) };
}

export async function joinRoom(code, hello, progress) {
  try { return await directJoin(code, hello); }
  catch (e) {
    progress?.('Ligação direta não deu certo (' + e.message + '). Tentando a rota reserva…');
    return relayJoin(code, hello);
  }
}
