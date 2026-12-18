import { Router } from 'express';
import { db, idValide } from './db.js';
import { requireAuth } from './auth.js';
import { peutVoirArticle } from './access.js';

export const commentsRouter = Router();

const SELECT = `SELECT c.*, u.nom_complet, u.username
                FROM comments c JOIN users u ON u.id = c.auteur_id`;

const format = (c) => ({
  id: c.id,
  articleId: c.article_id,
  auteurId: c.auteur_id,
  auteurNom: c.nom_complet,
  auteurUsername: c.username,
  contenu: c.contenu,
  creeLe: c.cree_le,
});

// Commentaires d'un article (seulement si on a le droit de voir l'article)
commentsRouter.get('/articles/:id/comments', requireAuth, async (req, res) => {
  if (!(await peutVoirArticle(req.params.id, req.userId))) {
    return res.status(404).json({ message: 'Article introuvable' });
  }
  const { rows } = await db.query(`${SELECT} WHERE c.article_id = $1 ORDER BY c.id`, [req.params.id]);
  res.json(rows.map(format));
});

commentsRouter.post('/articles/:id/comments', requireAuth, async (req, res) => {
  const contenu = String(req.body?.contenu ?? '').trim();
  if (!contenu) return res.status(400).json({ message: 'Le commentaire ne peut pas être vide' });
  if (contenu.length > 1000) return res.status(400).json({ message: 'Commentaire trop long (1000 caractères max)' });
  if (!(await peutVoirArticle(req.params.id, req.userId))) {
    return res.status(404).json({ message: 'Article introuvable' });
  }
  const { rows } = await db.query(
    'INSERT INTO comments (article_id, auteur_id, contenu) VALUES ($1, $2, $3) RETURNING id',
    [req.params.id, req.userId, contenu]
  );
  const complet = await db.query(`${SELECT} WHERE c.id = $1`, [rows[0].id]);
  res.status(201).json(format(complet.rows[0]));
});

// On ne peut supprimer que ses propres commentaires
commentsRouter.delete('/comments/:id', requireAuth, async (req, res) => {
  if (!idValide(req.params.id)) return res.status(404).json({ message: 'Commentaire introuvable' });
  const { rowCount } = await db.query('DELETE FROM comments WHERE id = $1 AND auteur_id = $2', [
    req.params.id,
    req.userId,
  ]);
  if (rowCount === 0) return res.status(404).json({ message: 'Commentaire introuvable' });
  res.status(204).end();
});
