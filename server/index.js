import express from 'express';
const messages = [];
let nextId = 1;

const app = express();
app.use(express.json());

app.get('/api/health', (req, res) => {
  res.json({ ok: true });
});

const clients = new Set();

function toFrame(message) {
  return `id: ${message.id}\nevent: message\ndata: ${JSON.stringify(message)}\n\n`;
}

function broadcast(message) {
  const frame = toFrame(message);
  for (const res of clients) {
    res.write(frame);
  }
}

app.get('/api/stream', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
  });

  res.write('retry: 3000\n\n');
  const lastId = Number(req.headers['last-event-id'] ?? req.query.lastEventId ?? 0);
for (const message of messages) {
  if (message.id > lastId) {
    res.write(toFrame(message));
  }
}

  clients.add(res);
  console.log('client connected, total:', clients.size);

  res.on('close', () => {
    clients.delete(res);
    console.log('client disconnected, total:', clients.size);
  });
});

app.listen(3000, () => {
  console.log('Serveur sur http://localhost:3000'); 
});
app.post('/api/messages', (req, res) => {
     const { author, text } = req.body;
    
     if (!author || !text || !author.trim() || !text.trim()) {
    return res.status(400).json({ error: 'author and text are required' });
  }
const message = {
        id: nextId,
         author,
        text,
        at: new Date().toISOString(),
    };
  nextId++;
  messages.push(message);
broadcast(message);
res.status(201).json(message);
});
