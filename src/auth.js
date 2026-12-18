import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { db } from './db.js';

export const authRouter = Router();

const session = (u) => ({
  token: jwt.sign({ id: u.id }, process.env.JWT_SECRET, { expiresIn: '7d' }),
  user: { id: u.id, nomComplet: u.nom_complet, username: u.username },
});

authRouter.post('/register', async (req, res) => {
  const { nomComplet, username, motDePasse } = req.body ?? {};
  if (!nomComplet?.trim() || !username?.trim() || !motDePasse || motDePasse.length < 6) {
    return res.status(400).json({ message: 'Tous les champs sont requis (mot de passe : 6 caractères minimum)' });
  }
  const hash = await bcrypt.hash(motDePasse, 10);
  const { rows } = await db.query(
    `INSERT INTO users (nom_complet, username, mot_de_passe) VALUES ($1, $2, $3)
     ON CONFLICT (username) DO NOTHING RETURNING *`,
    [nomComplet.trim(), username.trim().toLowerCase(), hash]
  );
  if (!rows[0]) return res.status(409).json({ message: "Ce nom d'utilisateur est déjà pris" });
  res.status(201).json(session(rows[0]));
});

authRouter.post('/login', async (req, res) => {
  const { username, motDePasse } = req.body ?? {};
  const { rows } = await db.query('SELECT * FROM users WHERE username = $1', [
    String(username ?? '').trim().toLowerCase(),
  ]);
  const ok = rows[0] && motDePasse && (await bcrypt.compare(motDePasse, rows[0].mot_de_passe));
  if (!ok) return res.status(401).json({ message: 'Identifiants incorrects' });
  res.json(session(rows[0]));
});

// Middleware pour protéger les routes
export function requireAuth(req, res, next) {
  try {
    const token = req.headers.authorization?.replace('Bearer ', '');
    req.userId = jwt.verify(token, process.env.JWT_SECRET).id;
    next();
  } catch {
    res.status(401).json({ message: 'Non authentifié' });
  }
}
