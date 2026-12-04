// API REST de TaskFlow
const express = require('express');
const os = require('os');
const { pool, initDb } = require('./db');

const app = express();
app.use(express.json());

const PORT = Number(process.env.PORT || 3000);
const APP_VERSION = process.env.APP_VERSION || 'v1';
const PRIORITIES = ['basse', 'moyenne', 'haute'];
const STATUSES = ['a_faire', 'en_cours', 'terminee'];

// Journalisation simple de chaque requête (visible avec docker logs / kubectl logs)
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    if (!req.path.startsWith('/api/health')) {
      console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - start}ms`);
    }
  });
  next();
});

// ---------- Santé (utilisé par les probes Kubernetes) ----------
// liveness : le processus Node répond
app.get('/api/health/live', (req, res) => res.json({ status: 'ok' }));

// readiness : l'API peut vraiment servir (la base répond)
app.get('/api/health/ready', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ready' });
  } catch {
    res.status(503).json({ status: 'db_unavailable' });
  }
});

// ---------- Infos sur le Pod qui répond ----------
// Sert à montrer la répartition de charge et le rolling update
app.get('/api/info', (req, res) => {
  res.json({
    hostname: os.hostname(),
    version: APP_VERSION,
    environment: process.env.APP_ENV || 'dev',
    uptimeSeconds: Math.round(process.uptime()),
  });
});

// ---------- Validation ----------
function validateTask(body, partial = false) {
  const errors = [];
  if (!partial || body.title !== undefined) {
    if (typeof body.title !== 'string' || body.title.trim().length === 0) {
      errors.push('Le titre est obligatoire');
    } else if (body.title.length > 120) {
      errors.push('Le titre doit faire 120 caractères maximum');
    }
  }
  if (body.priority !== undefined && !PRIORITIES.includes(body.priority)) {
    errors.push(`Priorité invalide (valeurs : ${PRIORITIES.join(', ')})`);
  }
  if (body.status !== undefined && !STATUSES.includes(body.status)) {
    errors.push(`Statut invalide (valeurs : ${STATUSES.join(', ')})`);
  }
  if (body.due_date !== undefined && body.due_date !== null && body.due_date !== ''
      && Number.isNaN(Date.parse(body.due_date))) {
    errors.push('Date d\'échéance invalide');
  }
  return errors;
}

// ---------- CRUD des tâches ----------

// Lister (filtres optionnels : ?status=...&priority=...&q=texte)
app.get('/api/tasks', async (req, res, next) => {
  try {
    const where = [];
    const params = [];
    if (req.query.status) { params.push(req.query.status); where.push(`status = $${params.length}`); }
    if (req.query.priority) { params.push(req.query.priority); where.push(`priority = $${params.length}`); }
    if (req.query.q) {
      params.push(`%${req.query.q}%`);
      where.push(`(title ILIKE $${params.length} OR description ILIKE $${params.length})`);
    }
    const sql = `
      SELECT * FROM tasks
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY
        CASE status WHEN 'en_cours' THEN 0 WHEN 'a_faire' THEN 1 ELSE 2 END,
        CASE priority WHEN 'haute' THEN 0 WHEN 'moyenne' THEN 1 ELSE 2 END,
        due_date NULLS LAST, id DESC`;
    const { rows } = await pool.query(sql, params);
    res.json(rows);
  } catch (err) { next(err); }
});

// Statistiques pour le tableau de bord
app.get('/api/tasks/stats', async (req, res, next) => {
  try {
    const { rows } = await pool.query(`
      SELECT
        COUNT(*)::int                                          AS total,
        COUNT(*) FILTER (WHERE status = 'a_faire')::int        AS a_faire,
        COUNT(*) FILTER (WHERE status = 'en_cours')::int       AS en_cours,
        COUNT(*) FILTER (WHERE status = 'terminee')::int       AS terminee,
        COUNT(*) FILTER (WHERE status <> 'terminee'
                         AND due_date < CURRENT_DATE)::int     AS en_retard
      FROM tasks`);
    res.json(rows[0]);
  } catch (err) { next(err); }
});

// Lire une tâche
app.get('/api/tasks/:id', async (req, res, next) => {
  try {
    const { rows } = await pool.query('SELECT * FROM tasks WHERE id = $1', [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Tâche introuvable' });
    res.json(rows[0]);
  } catch (err) { next(err); }
});

// Créer
app.post('/api/tasks', async (req, res, next) => {
  const errors = validateTask(req.body);
  if (errors.length) return res.status(400).json({ errors });
  try {
    const { title, description = '', priority = 'moyenne', status = 'a_faire', due_date = null } = req.body;
    const { rows } = await pool.query(
      `INSERT INTO tasks (title, description, priority, status, due_date)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [title.trim(), description, priority, status, due_date || null]
    );
    res.status(201).json(rows[0]);
  } catch (err) { next(err); }
});

// Modifier (partiellement)
app.put('/api/tasks/:id', async (req, res, next) => {
  const errors = validateTask(req.body, true);
  if (errors.length) return res.status(400).json({ errors });
  try {
    const fields = ['title', 'description', 'priority', 'status', 'due_date'];
    const sets = [];
    const params = [];
    for (const f of fields) {
      if (req.body[f] !== undefined) {
        let v = req.body[f];
        if (f === 'title') v = v.trim();
        if (f === 'due_date' && v === '') v = null;
        params.push(v);
        sets.push(`${f} = $${params.length}`);
      }
    }
    if (!sets.length) return res.status(400).json({ errors: ['Aucun champ à modifier'] });
    params.push(req.params.id);
    const { rows } = await pool.query(
      `UPDATE tasks SET ${sets.join(', ')}, updated_at = NOW()
       WHERE id = $${params.length} RETURNING *`,
      params
    );
    if (!rows.length) return res.status(404).json({ error: 'Tâche introuvable' });
    res.json(rows[0]);
  } catch (err) { next(err); }
});

// Supprimer
app.delete('/api/tasks/:id', async (req, res, next) => {
  try {
    const { rowCount } = await pool.query('DELETE FROM tasks WHERE id = $1', [req.params.id]);
    if (!rowCount) return res.status(404).json({ error: 'Tâche introuvable' });
    res.status(204).end();
  } catch (err) { next(err); }
});

// Route inconnue
app.use('/api', (req, res) => res.status(404).json({ error: 'Route inconnue' }));

// Gestion centralisée des erreurs
app.use((err, req, res, next) => {
  if (err.code === '22P02') return res.status(400).json({ error: 'Identifiant invalide' });
  console.error(err);
  res.status(500).json({ error: 'Erreur interne du serveur' });
});

// ---------- Démarrage ----------
const server = app.listen(PORT, () => {
  console.log(`TaskFlow API ${APP_VERSION} sur le port ${PORT} (pod/conteneur : ${os.hostname()})`);
});

initDb()
  .catch((err) => { console.error(err.message); process.exit(1); });

// Arrêt propre : Kubernetes envoie SIGTERM avant de supprimer un Pod
process.on('SIGTERM', () => {
  console.log('SIGTERM reçu, arrêt propre...');
  server.close(() => pool.end().then(() => process.exit(0)));
});
