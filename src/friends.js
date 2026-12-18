import { Router } from 'express';
import { db } from './db.js';
import { requireAuth } from './auth.js';

export const usersRouter = Router();
export const friendsRouter = Router();
usersRouter.use(requireAuth);
friendsRouter.use(requireAuth);

const formatUser = (u) => ({ id: u.id, nomComplet: u.nom_complet, username: u.username });

// Rechercher des utilisateurs par nom d'utilisateur : GET /api/users/search?q=aw
usersRouter.get('/search', async (req, res) => {
  const q = String(req.query.q ?? '').trim().toLowerCase();
  if (q.length < 2) return res.json([]);
  const motif = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
  const { rows } = await db.query(
    `SELECT u.id, u.nom_complet, u.username,
            EXISTS (SELECT 1 FROM friendships f WHERE f.user_id = $1 AND f.friend_id = u.id) AS est_ami
     FROM users u
     WHERE u.id != $1 AND u.username LIKE $2
     ORDER BY u.username LIMIT 10`,
    [req.userId, motif]
  );
  res.json(rows.map((u) => ({ ...formatUser(u), estAmi: u.est_ami })));
});

// Ma liste d'amis
friendsRouter.get('/', async (req, res) => {
  const { rows } = await db.query(
    `SELECT u.id, u.nom_complet, u.username
     FROM friendships f JOIN users u ON u.id = f.friend_id
     WHERE f.user_id = $1 ORDER BY u.username`,
    [req.userId]
  );
  res.json(rows.map(formatUser));
});

// Ajouter un ami : l'amitié est enregistrée dans les deux sens
friendsRouter.post('/', async (req, res) => {
  const userId = Number(req.body?.userId);
  if (!Number.isInteger(userId)) return res.status(400).json({ message: 'Utilisateur invalide' });
  if (userId === req.userId) return res.status(400).json({ message: "Tu ne peux pas t'ajouter toi-même" });
  const { rows } = await db.query('SELECT id, nom_complet, username FROM users WHERE id = $1', [userId]);
  if (!rows[0]) return res.status(404).json({ message: 'Utilisateur introuvable' });

  await db.query(
    'INSERT INTO friendships (user_id, friend_id) VALUES ($1, $2), ($2, $1) ON CONFLICT DO NOTHING',
    [req.userId, userId]
  );
  res.status(201).json(formatUser(rows[0]));
});

// Retirer un ami (dans les deux sens)
friendsRouter.delete('/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (Number.isInteger(id)) {
    await db.query(
      'DELETE FROM friendships WHERE (user_id = $1 AND friend_id = $2) OR (user_id = $2 AND friend_id = $1)',
      [req.userId, id]
    );
  }
  res.status(204).end();
});
