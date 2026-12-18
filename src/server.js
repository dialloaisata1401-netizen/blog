import express from 'express';
import cors from 'cors';
import { initDb } from './db.js';
import { authRouter } from './auth.js';
import { articlesRouter } from './articles.js';
import { usersRouter, friendsRouter } from './friends.js';
import { commentsRouter } from './comments.js';

await initDb();

const app = express();

// CLIENT_URL peut contenir plusieurs adresses séparées par des virgules
const origins = (process.env.CLIENT_URL || 'http://localhost:5173').split(',').map((o) => o.trim());
app.use(cors({ origin: origins, methods: ['GET', 'POST', 'PUT', 'DELETE'] }));
app.use(express.json());

app.get('/api/health', (req, res) => res.json({ ok: true }));
app.use('/api/auth', authRouter);
app.use('/api/articles', articlesRouter);
app.use('/api/users', usersRouter);
app.use('/api/friends', friendsRouter);
app.use('/api', commentsRouter);

// Erreur inattendue : on répond en JSON au lieu d'une page d'erreur
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ message: 'Erreur du serveur' });
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`API sur http://localhost:${port}`));
