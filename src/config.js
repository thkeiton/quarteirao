// Configuração da rede. Só mexa aqui se quiser usar seus próprios servidores.
const cfg = {
  // Servidor que apresenta um jogador ao outro (ligação direta). null = nuvem gratuita do PeerJS.
  peer: null,
  // Servidores STUN/TURN da ligação direta. Se um dia contratar um TURN, acrescente aqui:
  // { urls: 'turn:SEU-SERVIDOR:3478', username: '...', credential: '...' }
  iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }],
  // Rota reserva (sem conta e sem custo): retransmissão por servidores MQTT públicos.
  brokers: ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'],
  directTimeout: 8000, // quanto esperar a ligação direta antes de usar a reserva (ms)
};
// Os testes automatizados trocam os endereços por servidores locais.
export const NET = { ...cfg, ...(globalThis.QUARTEIRAO_NET || {}) };
