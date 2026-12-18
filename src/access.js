import { db, idValide } from './db.js';

// Un utilisateur peut voir un article s'il en est l'auteur,
// ou si l'article est public et que l'auteur est son ami.
export async function peutVoirArticle(articleId, userId) {
  if (!idValide(articleId)) return false;
  const { rowCount } = await db.query(
    `SELECT 1 FROM articles a
     WHERE a.id = $1
       AND (a.auteur_id = $2
            OR (a.est_public = TRUE AND a.auteur_id IN (
                 SELECT friend_id FROM friendships WHERE user_id = $2
                 UNION
                 SELECT user_id FROM friendships WHERE friend_id = $2)))`,
    [articleId, userId]
  );
  return rowCount > 0;
}
