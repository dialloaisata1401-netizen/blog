import { Router } from 'express';
import { db, idValide } from './db.js';
import { requireAuth } from './auth.js';

export const usersRouter = Router();
export const friendsRouter = Router();
usersRouter.use(requireAuth);
friendsRouter.use(requireAuth);

const formatUser = (u) => ({ id: u.id, nomComplet: u.nom_complet, username: u.username });
const formatDemande = (r) => ({
  id: r.id,
  creeLe: r.cree_le,
  user: { id: r.user_id, nomComplet: r.nom_complet, username: r.username },
});

// Rechercher des utilisateurs : GET /api/users/search?q=aw
// "relation" indique où en est la relation avec chaque résultat : ami, envoyee, recue ou aucune
usersRouter.get('/search', async (req, res) => {
  const q = String(req.query.q ?? '').trim().toLowerCase();
  if (q.length < 2) return res.json([]);
  const motif = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
  const { rows } = await db.query(
    `SELECT u.id, u.nom_complet, u.username,
            CASE
              WHEN EXISTS (SELECT 1 FROM friendships f WHERE f.user_id = $1 AND f.friend_id = u.id) THEN 'ami'
              WHEN EXISTS (SELECT 1 FROM friend_requests r WHERE r.sender_id = $1 AND r.receiver_id = u.id) THEN 'envoyee'
              WHEN EXISTS (SELECT 1 FROM friend_requests r WHERE r.sender_id = u.id AND r.receiver_id = $1) THEN 'recue'
              ELSE 'aucune'
            END AS relation
     FROM users u
     WHERE u.id != $1 AND u.username LIKE $2
     ORDER BY u.username LIMIT 10`,
    [req.userId, motif]
  );
  res.json(rows.map((u) => ({ ...formatUser(u), relation: u.relation })));
});

// Ma liste d'amis (amitiés acceptées)
friendsRouter.get('/', async (req, res) => {
  const { rows } = await db.query(
    `SELECT u.id, u.nom_complet, u.username
     FROM friendships f JOIN users u ON u.id = f.friend_id
     WHERE f.user_id = $1 ORDER BY u.username`,
    [req.userId]
  );
  res.json(rows.map(formatUser));
});

// Mes demandes : reçues (à accepter ou refuser) et envoyées (en attente)
friendsRouter.get('/requests', async (req, res) => {
  const recues = await db.query(
    `SELECT r.id, r.cree_le, u.id AS user_id, u.nom_complet, u.username
     FROM friend_requests r JOIN users u ON u.id = r.sender_id
     WHERE r.receiver_id = $1 ORDER BY r.id DESC`,
    [req.userId]
  );
  const envoyees = await db.query(
    `SELECT r.id, r.cree_le, u.id AS user_id, u.nom_complet, u.username
     FROM friend_requests r JOIN users u ON u.id = r.receiver_id
     WHERE r.sender_id = $1 ORDER BY r.id DESC`,
    [req.userId]
  );
  res.json({ recues: recues.rows.map(formatDemande), envoyees: envoyees.rows.map(formatDemande) });
});

// Envoyer une demande d'ami : on ne devient ami qu'une fois la demande acceptée
friendsRouter.post('/requests', async (req, res) => {
  const userId = Number(req.body?.userId);
  if (!Number.isInteger(userId)) return res.status(400).json({ message: 'Utilisateur invalide' });
  if (userId === req.userId) return res.status(400).json({ message: "Tu ne peux pas t'ajouter toi-même" });

  const cible = await db.query('SELECT id, nom_complet, username FROM users WHERE id = $1', [userId]);
  if (!cible.rows[0]) return res.status(404).json({ message: 'Utilisateur introuvable' });

  const dejaAmis = await db.query('SELECT 1 FROM friendships WHERE user_id = $1 AND friend_id = $2', [req.userId, userId]);
  if (dejaAmis.rowCount > 0) return res.status(409).json({ message: 'Vous êtes déjà amis' });

  const existante = await db.query(
    `SELECT sender_id FROM friend_requests
     WHERE (sender_id = $1 AND receiver_id = $2) OR (sender_id = $2 AND receiver_id = $1)`,
    [req.userId, userId]
  );
  if (existante.rows[0]) {
    return res.status(409).json({
      message:
        existante.rows[0].sender_id === req.userId
          ? 'Demande déjà envoyée, en attente de réponse'
          : "Cette personne t'a déjà envoyé une demande : accepte-la dans « Mes amis »",
    });
  }

  const { rows } = await db.query(
    'INSERT INTO friend_requests (sender_id, receiver_id) VALUES ($1, $2) RETURNING id, cree_le',
    [req.userId, userId]
  );
  res.status(201).json(
    formatDemande({ ...rows[0], user_id: userId, nom_complet: cible.rows[0].nom_complet, username: cible.rows[0].username })
  );
});

// Accepter une demande reçue : seul le destinataire peut le faire
friendsRouter.post('/requests/:id/accept', async (req, res) => {
  if (!idValide(req.params.id)) return res.status(404).json({ message: 'Demande introuvable' });
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const demande = await client.query(
      'DELETE FROM friend_requests WHERE id = $1 AND receiver_id = $2 RETURNING sender_id',
      [req.params.id, req.userId]
    );
    if (!demande.rows[0]) {
      await client.query('ROLLBACK');
      return res.status(404).json({ message: 'Demande introuvable' });
    }
    const expediteur = demande.rows[0].sender_id;
    await client.query('INSERT INTO friendships (user_id, friend_id) VALUES ($1, $2), ($2, $1) ON CONFLICT DO NOTHING', [
      req.userId,
      expediteur,
    ]);
    await client.query('COMMIT');
    const ami = await db.query('SELECT id, nom_complet, username FROM users WHERE id = $1', [expediteur]);
    res.json(formatUser(ami.rows[0]));
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
});

// Refuser (destinataire) ou annuler (expéditeur) une demande
friendsRouter.delete('/requests/:id', async (req, res) => {
  if (!idValide(req.params.id)) return res.status(404).json({ message: 'Demande introuvable' });
  const { rowCount } = await db.query(
    'DELETE FROM friend_requests WHERE id = $1 AND (sender_id = $2 OR receiver_id = $2)',
    [req.params.id, req.userId]
  );
  if (rowCount === 0) return res.status(404).json({ message: 'Demande introuvable' });
  res.status(204).end();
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
