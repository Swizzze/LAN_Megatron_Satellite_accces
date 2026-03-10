// ════════════════════════════════════════
//  MEGATRON CHAT — WebSocket Server
//  Node.js + ws  |  Deploy ke Railway
// ════════════════════════════════════════

const http      = require('http');
const fs        = require('fs');
const path      = require('path');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;

// ── MIME types untuk static files ──
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js':   'application/javascript',
  '.css':  'text/css',
  '.png':  'image/png',
  '.jpg':  'image/jpeg',
  '.ico':  'image/x-icon',
  '.svg':  'image/svg+xml',
};

// ── HTTP server — serve index.html (megatron-final.html) ──
const httpServer = http.createServer((req, res) => {
  let filePath = req.url === '/' ? '/index.html' : req.url;
  filePath = path.join(__dirname, filePath);

  const ext  = path.extname(filePath);
  const mime = MIME[ext] || 'application/octet-stream';

  fs.readFile(filePath, (err, data) => {
    if (err) {
      // Fallback: selalu serve index.html untuk SPA
      fs.readFile(path.join(__dirname, 'index.html'), (e2, d2) => {
        if (e2) { res.writeHead(404); res.end('Not found'); return; }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(d2);
      });
      return;
    }
    res.writeHead(200, { 'Content-Type': mime });
    res.end(data);
  });
});

// ── WebSocket server ──
const wss = new WebSocketServer({ server: httpServer });

// Simpan semua client: Map<id, { ws, name, avatar }>
const clients = new Map();
let nextId = 1;

function broadcast(data, excludeId = null) {
  const msg = JSON.stringify(data);
  clients.forEach((client, id) => {
    if (id !== excludeId && client.ws.readyState === 1) {
      client.ws.send(msg);
    }
  });
}

function broadcastUserList() {
  const list = [];
  clients.forEach((c, id) => list.push({ id, name: c.name, avatar: c.avatar }));
  const msg = JSON.stringify({ type: 'user-list', users: list });
  clients.forEach(c => {
    if (c.ws.readyState === 1) c.ws.send(msg);
  });
}

wss.on('connection', (ws) => {
  const id = nextId++;
  clients.set(id, { ws, name: 'User', avatar: '😊' });

  // Kirim ID ke client yang baru konek
  ws.send(JSON.stringify({ type: 'welcome', id }));

  console.log(`[+] Client ${id} connected  | Total: ${clients.size}`);

  ws.on('message', (raw) => {
    let data;
    try { data = JSON.parse(raw); } catch { return; }

    const sender = clients.get(id);
    if (!sender) return;

    switch (data.type) {

      // ── Client set nama & avatar ──
      case 'set-profile':
        sender.name   = data.name   || sender.name;
        sender.avatar = data.avatar || sender.avatar;
        broadcastUserList();
        // Beritahu semua ada user baru
        broadcast({ type: 'sys', text: `${sender.name} bergabung 👋` }, id);
        console.log(`  User ${id} set profile: ${sender.name} ${sender.avatar}`);
        break;

      // ── Pesan teks biasa ──
      case 'msg':
        broadcast({
          type:   'msg',
          from:   id,
          name:   sender.name,
          avatar: sender.avatar,
          text:   data.text,
          time:   new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
        });
        break;

      // ── Kirim file (base64) ──
      case 'file':
        broadcast({
          type:     'file',
          from:     id,
          name:     sender.name,
          avatar:   sender.avatar,
          fileName: data.fileName,
          fileSize: data.fileSize,
          fileType: data.fileType,
          fileData: data.fileData,   // base64
          time:     new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
        });
        break;

      // ── WebRTC signaling (point-to-point, hanya relay) ──
      case 'call-request':
      case 'call-accept':
      case 'call-reject':
      case 'call-end':
      case 'offer':
      case 'answer':
      case 'ice-candidate': {
        const target = clients.get(data.to);
        if (target && target.ws.readyState === 1) {
          target.ws.send(JSON.stringify({ ...data, from: id, fromName: sender.name, fromAvatar: sender.avatar }));
        }
        break;
      }

      default:
        console.warn(`  Unknown message type: ${data.type}`);
    }
  });

  ws.on('close', () => {
    const leaving = clients.get(id);
    if (leaving) {
      broadcast({ type: 'sys', text: `${leaving.name} keluar` });
      clients.delete(id);
      broadcastUserList();
      console.log(`[-] Client ${id} (${leaving.name}) disconnected | Total: ${clients.size}`);
    }
  });

  ws.on('error', (err) => {
    console.error(`  WS error client ${id}:`, err.message);
  });
});

// ── Start ──
httpServer.listen(PORT, () => {
  console.log(`
╔══════════════════════════════════════╗
║   MEGATRON CHAT SERVER  —  RUNNING   ║
╠══════════════════════════════════════╣
║  HTTP  →  http://localhost:${PORT}      ║
║  WS    →  ws://localhost:${PORT}        ║
╚══════════════════════════════════════╝
  `);
});
