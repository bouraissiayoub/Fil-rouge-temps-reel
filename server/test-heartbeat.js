import { WebSocket } from 'ws';

const ws = new WebSocket('ws://localhost:3000/ws', { autoPong: false });
const start = Date.now();
ws.on('open', () => console.log('connecté, je ne réponds pas aux pings'));
ws.on('close', (code) => console.log('coupé après', Math.round((Date.now() - start) / 1000), 's, code', code));