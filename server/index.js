import express from 'express';
const messages = [];
let nextId = 1;

const app = express();
app.use(express.json());

app.get('/api/health', (req, res) => {
  res.json({ ok: true });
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
res.status(201).json(message);
});