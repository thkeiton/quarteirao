// Servidores locais para testar o multiplayer sem internet: apresentação (PeerJS) e retransmissão (MQTT).
import { PeerServer } from 'peer';
import { createServer } from 'node:http';
import { WebSocketServer, createWebSocketStream } from 'ws';
import { Aedes } from 'aedes';
PeerServer({ port: 9000, host: '127.0.0.1', path: '/' });
const broker = await Aedes.createBroker();
const http = createServer();
new WebSocketServer({ server: http }).on('connection', ws => broker.handle(createWebSocketStream(ws)));
http.listen(9001, '127.0.0.1', () => console.log('pronto'));
