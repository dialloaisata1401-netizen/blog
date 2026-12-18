import { Router } from 'express';
import { db, idValide } from './db.js';
import { requireAuth } from './auth.js';

export const articlesRouter = Router();
articlesRouter.use(requireAuth);

const format = (a) => ({
  id: a.id,
  auteurId: a.auteur_id,
  auteurNom: a.nom_complet,
  auteurUsername: a.username,
  titre: a.titre,
  contenu: a.contenu,
  estPublic: a.est_public,
  creeLe: a.cree_le,
  nbCommentaires: a.nb_commentaires,
});

const SELECT = `SELECT a.*, u.nom_complet, u.username,
                       (SELECT COUNT(*)::int FROM comments c WHERE c.article_id = a.id) AS nb_commentaires
                FROM articles a JOIN users u ON u.id = a.auteur_id`;

function validate(body) {
  const { titre, contenu, estPublic } = body ?? {};
  if (!titre?.trim() || !contenu?.trim()) return { error: 'Le titre et le contenu sont requis' };
  return { titre: titre.trim(), contenu: contenu.trim(), estPublic: Boolean(estPublic) };
}

// Mes articles + les articles PUBLICS de mes amis
articlesRouter.get('/', async (req, res) => {
  const { rows } = await db.query(
    `${SELECT}
     WHERE a.auteur_id = $1
        OR (a.est_public = TRUE AND a.auteur_id IN (
             SELECT friend_id FROM friendships WHERE user_id = $1
             UNION
             SELECT user_id FROM friendships WHERE friend_id = $1))
     ORDER BY a.cree_le DESC, a.id DESC`,
    [req.userId]
  );
  res.json(rows.map(format));
});

// Un article (réservé à son auteur : sert au formulaire de modification)
articlesRouter.get('/:id', async (req, res) => {
  if (!idValide(req.params.id)) return res.status(404).json({ message: 'Article introuvable' });
  const { rows } = await db.query(`${SELECT} WHERE a.id = $1 AND a.auteur_id = $2`, [req.params.id, req.userId]);
  if (!rows[0]) return res.status(404).json({ message: 'Article introuvable' });
  res.json(format(rows[0]));
});

articlesRouter.post('/', async (req, res) => {
  const data = validate(req.body);
  if (data.error) return res.status(400).json({ message: data.error });
  const { rows } = await db.query(
    'INSERT INTO articles (auteur_id, titre, contenu, est_public) VALUES ($1, $2, $3, $4) RETURNING id',
    [req.userId, data.titre, data.contenu, data.estPublic]
  );
  const complet = await db.query(`${SELECT} WHERE a.id = $1`, [rows[0].id]);
  res.status(201).json(format(complet.rows[0]));
});

articlesRouter.put('/:id', async (req, res) => {
  if (!idValide(req.params.id)) return res.status(404).json({ message: 'Article introuvable' });
  const data = validate(req.body);
  if (data.error) return res.status(400).json({ message: data.error });
  const { rowCount } = await db.query(
    'UPDATE articles SET titre = $1, contenu = $2, est_public = $3 WHERE id = $4 AND auteur_id = $5',
    [data.titre, data.contenu, data.estPublic, req.params.id, req.userId]
  );
  if (rowCount === 0) return res.status(404).json({ message: 'Article introuvable' });
  const complet = await db.query(`${SELECT} WHERE a.id = $1`, [req.params.id]);
  res.json(format(complet.rows[0]));
});

articlesRouter.delete('/:id', async (req, res) => {
  if (!idValide(req.params.id)) return res.status(404).json({ message: 'Article introuvable' });
  const { rowCount } = await db.query('DELETE FROM articles WHERE id = $1 AND auteur_id = $2', [
    req.params.id,
    req.userId,
  ]);
  if (rowCount === 0) return res.status(404).json({ message: 'Article introuvable' });
  res.status(204).end();
});
