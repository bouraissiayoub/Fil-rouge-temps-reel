import express from 'express';

const app = express();

app.get('/api/health', (req, res) => {
  res.json({ ok: true });
});

app.listen(3000, () => {
  console.log('Serveur sur http://localhost:3000');
});