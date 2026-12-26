import express from 'express';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { Server } from 'socket.io';
import { RoomManager } from './salas.js';
import gracioso from './juego.js';

const PORT = Number(process.env.PORT) || 3300;
const root = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(root, '../dist');

const app = express();
const http = createServer(app);
const io = new Server(http, {
  // los móviles bloqueados cortan la conexión: damos margen y dejamos que el cliente reconecte
  pingInterval: 10000,
  pingTimeout: 20000,
  connectionStateRecovery: { maxDisconnectionDuration: 2 * 60 * 1000 },
});
const manager = new RoomManager(io, { gracioso });

// IPs de red local, para que el QR funcione aunque el host abra la web en localhost.
// Primero las de wifi/ethernet de casa (192.168.x), al final las de máquinas virtuales.
const VIRTUAL = /vethernet|virtualbox|vmware|wsl|hyper-v|docker|vbox|loopback|tailscale|zerotier|hamachi/i;
const lanScore = (name, ip) => (VIRTUAL.test(name) ? 100 : 0) + (ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : 2);
const lanAddresses = () =>
  Object.entries(networkInterfaces())
    .flatMap(([name, list]) => (list ?? []).filter((i) => i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.')).map((i) => ({ name, ip: i.address })))
    .sort((a, b) => lanScore(a.name, a.ip) - lanScore(b.name, b.ip))
    .map((i) => i.ip);

app.get('/api/info', (_req, res) => {
  res.json({
    publicUrl: process.env.PUBLIC_URL || null,
    lan: lanAddresses(),
  });
});
app.get('/healthz', (_req, res) => res.send('ok'));

if (existsSync(dist)) {
  app.use(express.static(dist, { index: false, maxAge: '1h' }));
  app.get('/{*splat}', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

http.listen(PORT, () => {
  console.log(`\n🎤 El más gracioso, en http://localhost:${PORT}/host`);
  for (const ip of lanAddresses()) console.log(`   en la red local: http://${ip}:${PORT}`);
  if (!existsSync(dist)) console.log('   (modo desarrollo: abre la web de Vite en el puerto 5173)');
});
