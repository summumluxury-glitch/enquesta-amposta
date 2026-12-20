'use strict';
// Sondeig municipal Amposta: servidor.
// Un vot per dispositiu: el navegador guarda un identificador aleatori i
// el servidor només en desa una empremta (HMAC), separada del vot.
// A més, es limita el nombre de vots per connexió (IP) i dia.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const Database = require('better-sqlite3');
const SURVEY = require('./questions.json');

const env = process.env;
const PORT = Number(env.PORT || 3000);
// Vots màxims per connexió (IP) i dia: una casa o un bar comparteixen IP.
const MAX_PER_IP = Number(env.MAX_VOTES_PER_IP_DAY ?? 8);
// Nombre mínim de respostes abans de mostrar resultats.
const RESULTS_MIN = Number(env.RESULTS_MIN ?? 30);
// Període en què no es poden publicar resultats (veda electoral, art. 69.7 LOREG).
const BLACKOUT_FROM = env.RESULTS_HIDDEN_FROM ? new Date(env.RESULTS_HIDDEN_FROM) : null;
const BLACKOUT_UNTIL = env.RESULTS_HIDDEN_UNTIL ? new Date(env.RESULTS_HIDDEN_UNTIL) : null;
const OPENS = env.SURVEY_OPENS ? new Date(env.SURVEY_OPENS) : null;
const CLOSES = env.SURVEY_CLOSES ? new Date(env.SURVEY_CLOSES) : null;

// ---------- Base de dades ----------
const DB_PATH = env.DB_PATH || path.join(__dirname, 'enquesta.db');
const db = new Database(DB_PATH);
// Clau per a les empremtes. Si no es dona HASH_SECRET, se'n crea una d'aleatòria
// al costat de la base de dades i es reutilitza (no l'esborreu ni la canvieu).
const HASH_SECRET = env.HASH_SECRET || (() => {
  const f = path.join(path.dirname(DB_PATH), 'hash-secret');
  try { return fs.readFileSync(f, 'utf8').trim(); } catch {}
  const s = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(f, s, { mode: 0o600 });
  return s;
})();
db.pragma('journal_mode = WAL');
const qIds = SURVEY.questions.map((q) => q.id);
db.exec(`
  CREATE TABLE IF NOT EXISTS voters (device_hash TEXT PRIMARY KEY) WITHOUT ROWID;
  CREATE TABLE IF NOT EXISTS votes (
    id INTEGER PRIMARY KEY,
    day TEXT NOT NULL,
    ${qIds.map((id) => `"${id}" TEXT NOT NULL`).join(',\n    ')}
  );
`);
const hasVoted = db.prepare('SELECT 1 FROM voters WHERE device_hash = ?');
const addVoter = db.prepare('INSERT INTO voters (device_hash) VALUES (?)');
const addVote = db.prepare(
  `INSERT INTO votes (day, ${qIds.map((i) => `"${i}"`).join(', ')}) VALUES (?, ${qIds.map(() => '?').join(', ')})`
);
const castVote = db.transaction((hash, answers) => {
  addVoter.run(hash); // falla si el dispositiu ja ha votat (PRIMARY KEY)
  addVote.run(new Date().toISOString().slice(0, 10), ...qIds.map((id) => answers[id]));
});

// ---------- Utilitats ----------
const hmac = (v) => crypto.createHmac('sha256', HASH_SECRET).update(v).digest('hex');
const validDevice = (d) => typeof d === 'string' && /^[A-Za-z0-9_-]{22,64}$/.test(d);

function validAnswers(a) {
  if (!a || typeof a !== 'object') return false;
  return SURVEY.questions.every((q) => q.options.includes(a[q.id]));
}

function surveyState(now = new Date()) {
  if (OPENS && now < OPENS) return 'not_open';
  if (CLOSES && now >= CLOSES) return 'closed';
  return 'open';
}

// Límit simple en memòria: com a màxim `max` intents per clau i finestra.
const buckets = new Map();
function limited(key, max, windowMs) {
  const now = Date.now();
  const list = (buckets.get(key) || []).filter((t) => now - t < windowMs);
  if (list.length >= max) { buckets.set(key, list); return true; }
  list.push(now);
  buckets.set(key, list);
  return false;
}
setInterval(() => {
  const now = Date.now();
  for (const [k, l] of buckets) if (l.every((t) => now - t > 24 * 3600e3)) buckets.delete(k);
}, 600e3).unref();

// ---------- API ----------
const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '4kb' }));
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Referrer-Policy', 'no-referrer');
  next();
});

app.get('/api/config', (req, res) => {
  res.json({ survey: SURVEY, state: surveyState() });
});

app.post('/api/status', (req, res) => {
  const d = req.body.device;
  res.json({ voted: validDevice(d) && !!hasVoted.get(hmac(d)) });
});

app.post('/api/vote', (req, res) => {
  if (surveyState() !== 'open') return res.status(403).json({ error: 'tancada' });
  const { device, answers } = req.body;
  if (!validDevice(device)) return res.status(400).json({ error: 'dispositiu' });
  if (!validAnswers(answers)) return res.status(400).json({ error: 'respostes' });
  const hash = hmac(device);
  if (hasVoted.get(hash)) return res.status(409).json({ error: 'ja_votat' });
  if (limited('ip:' + hmac(req.ip || ''), MAX_PER_IP, 24 * 3600e3)) return res.status(429).json({ error: 'massa_intents' });
  try {
    castVote(hash, answers);
  } catch (e) {
    if (String(e.code).startsWith('SQLITE_CONSTRAINT')) return res.status(409).json({ error: 'ja_votat' });
    throw e;
  }
  res.json({ ok: true });
});

function resultsVisible(now = new Date()) {
  if (BLACKOUT_FROM && now >= BLACKOUT_FROM && (!BLACKOUT_UNTIL || now < BLACKOUT_UNTIL)) return 'veda';
  return null;
}

app.get('/api/results', (req, res) => {
  res.set('Cache-Control', 'public, max-age=30');
  const total = db.prepare('SELECT COUNT(*) AS n FROM votes').get().n;
  if (resultsVisible()) return res.json({ hidden: 'veda', total: null });
  if (total < RESULTS_MIN) return res.json({ hidden: 'pocs', total, min: RESULTS_MIN });
  const out = {};
  for (const q of SURVEY.questions) {
    const rows = db.prepare(`SELECT "${q.id}" AS o, COUNT(*) AS n FROM votes GROUP BY "${q.id}"`).all();
    const counts = Object.fromEntries(rows.map((r) => [r.o, r.n]));
    out[q.id] = q.options.map((o) => ({ option: o, n: counts[o] || 0 }));
  }
  res.json({ total, results: out, updated: new Date().toISOString() });
});

app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Enquesta a http://localhost:${PORT}`);
  });
}
module.exports = { app };
