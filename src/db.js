import pg from 'pg';

if (!process.env.DATABASE_URL || process.env.DATABASE_URL.startsWith('COLLE_ICI')) {
  throw new Error("DATABASE_URL manquant : colle l'URL de ta base Neon dans le fichier .env");
}

export const db = new pg.Pool({ connectionString: process.env.DATABASE_URL });

// Crée les tables si elles n'existent pas encore (appelé au démarrage)
export async function initDb() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      nom_complet VARCHAR(100) NOT NULL,
      username VARCHAR(30) UNIQUE NOT NULL,
      mot_de_passe TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS articles (
      id SERIAL PRIMARY KEY,
      auteur_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      titre VARCHAR(200) NOT NULL,
      contenu TEXT NOT NULL,
      est_public BOOLEAN NOT NULL DEFAULT FALSE,
      cree_le TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS friendships (
      user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      friend_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      PRIMARY KEY (user_id, friend_id)
    );
    CREATE TABLE IF NOT EXISTS friend_requests (
      id SERIAL PRIMARY KEY,
      sender_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      receiver_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      cree_le TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (sender_id, receiver_id)
    );
    CREATE TABLE IF NOT EXISTS comments (
      id SERIAL PRIMARY KEY,
      article_id INT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
      auteur_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      contenu TEXT NOT NULL,
      cree_le TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
}

// Les identifiants dans l'URL doivent être des entiers
export const idValide = (valeur) => Number.isInteger(Number(valeur)) && Number(valeur) > 0;
