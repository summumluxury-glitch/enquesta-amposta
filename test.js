'use strict';
// Proves bàsiques amb una BD temporal.
const os = require('os'), path = require('path'), fs = require('fs'), assert = require('assert');
process.env.DB_PATH = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'enq-')), 't.db');
process.env.RESULTS_MIN = '2';
process.env.MAX_VOTES_PER_IP_DAY = '3';
const { app } = require('./server');
const S = require('./questions.json');
(async () => {
  const srv = app.listen(0); const base = `http://127.0.0.1:${srv.address().port}`;
  const post = (u, b) => fetch(base + u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).then(async (r) => [r.status, await r.json()]);
  const answers = Object.fromEntries(S.questions.map((q) => [q.id, q.options[0]]));
  const d1 = 'a'.repeat(32), d2 = 'b'.repeat(32), d3 = 'c'.repeat(32), d4 = 'd'.repeat(32);
  let [s, b] = await post('/api/vote', { device: 'curt', answers }); assert.equal(s, 400);
  [s] = await post('/api/vote', { device: d1, answers: { ...answers, vot: 'X' } }); assert.equal(s, 400);
  [, b] = await post('/api/status', { device: d1 }); assert.equal(b.voted, false);
  [s, b] = await post('/api/vote', { device: d1, answers }); assert.equal(s, 200, JSON.stringify(b));
  [, b] = await post('/api/status', { device: d1 }); assert.equal(b.voted, true);
  [s] = await post('/api/vote', { device: d1, answers }); assert.equal(s, 409);
  let r = await fetch(base + '/api/results').then((r) => r.json()); assert.equal(r.hidden, 'pocs');
  [s] = await post('/api/vote', { device: d2, answers }); assert.equal(s, 200);
  r = await fetch(base + '/api/results').then((r) => r.json()); assert.equal(r.total, 2); assert.equal(r.results.vot[0].n, 2);
  [s] = await post('/api/vote', { device: d3, answers }); assert.equal(s, 200);
  [s] = await post('/api/vote', { device: d4, answers }); assert.equal(s, 429); // límit per IP
  for (const p of ['/', '/resultats', '/privacitat', '/app.js']) assert.equal((await fetch(base + p)).status, 200, p);
  console.log('OK: totes les proves passen'); srv.close(); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
