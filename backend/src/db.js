// Connexion à PostgreSQL + création de la table au démarrage
const { Pool, types } = require('pg');

// Renvoyer les colonnes DATE telles quelles ("2026-12-05") sans conversion de fuseau horaire
types.setTypeParser(1082, (v) => v);

// Toutes les valeurs viennent des variables d'environnement
// (docker-compose : fichier .env / Kubernetes : ConfigMap + Secret)
const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 5432),
  database: process.env.DB_NAME || 'taskflow',
  user: process.env.DB_USER || 'taskflow',
  password: process.env.DB_PASSWORD || 'taskflow',
});

// Si la base redémarre, une connexion inactive peut être coupée :
// on l'écrit dans les logs au lieu de faire planter l'API (le pool se reconnecte tout seul).
pool.on('error', (err) => console.error('Connexion PostgreSQL perdue :', err.message));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// La base peut démarrer après l'API : on réessaie plusieurs fois
async function waitForDb(retries = 20) {
  for (let i = 1; i <= retries; i++) {
    try {
      await pool.query('SELECT 1');
      console.log('Connecté à PostgreSQL');
      return;
    } catch (err) {
      console.log(`PostgreSQL pas encore prêt (essai ${i}/${retries}) : ${err.message}`);
      await sleep(3000);
    }
  }
  throw new Error('Impossible de se connecter à PostgreSQL');
}

async function initDb() {
  await waitForDb();
  await pool.query(`
    CREATE TABLE IF NOT EXISTS tasks (
      id          SERIAL PRIMARY KEY,
      title       VARCHAR(120) NOT NULL,
      description TEXT DEFAULT '',
      priority    VARCHAR(10) NOT NULL DEFAULT 'moyenne'
                  CHECK (priority IN ('basse', 'moyenne', 'haute')),
      status      VARCHAR(12) NOT NULL DEFAULT 'a_faire'
                  CHECK (status IN ('a_faire', 'en_cours', 'terminee')),
      due_date    DATE,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  // Quelques tâches d'exemple si la table est vide
  const { rows } = await pool.query('SELECT COUNT(*)::int AS n FROM tasks');
  if (rows[0].n === 0) {
    await pool.query(`
      INSERT INTO tasks (title, description, priority, status, due_date) VALUES
      ('Écrire les Dockerfiles', 'Un Dockerfile pour le frontend et un pour l''API', 'haute', 'terminee', CURRENT_DATE - 2),
      ('Déployer sur Kubernetes', 'Deployments, Services, ConfigMap, Secret, PVC', 'haute', 'en_cours', CURRENT_DATE + 1),
      ('Tester le scaling', 'kubectl scale + HPA', 'moyenne', 'a_faire', CURRENT_DATE + 3),
      ('Préparer la démo pour la prof', 'Captures d''écran + vidéo', 'basse', 'a_faire', CURRENT_DATE + 5)
    `);
    console.log('Données d\'exemple insérées');
  }
}

module.exports = { pool, initDb };
