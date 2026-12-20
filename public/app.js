'use strict';
(async function () {
  const $ = (id) => document.getElementById(id);
  const show = (id) => {
    document.querySelectorAll('.step').forEach((s) => (s.hidden = s.id !== id));
    window.scrollTo(0, 0);
  };
  const ERR = {
    ja_votat: 'Des d’aquest dispositiu ja s’ha votat. Gràcies per participar!',
    massa_intents: 'S’han rebut massa vots des d’aquesta connexió avui. Prova-ho demà o amb les dades mòbils.',
    dispositiu: 'El navegador no permet guardar dades. Desactiva el mode privat i torna-ho a provar.',
    respostes: 'Falta alguna resposta. Revisa-les.',
    tancada: 'El sondeig no està obert ara mateix.',
  };
  const errText = (e) => ERR[e] || 'Hi ha hagut un error. Torna-ho a provar.';

  async function post(url, body) {
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      return await r.json();
    } catch { return { error: 'xarxa' }; }
  }

  const cfg = await fetch('/api/config').then((r) => r.json());
  const Q = cfg.survey.questions;
  const answers = {};
  let idx = 0;

  // Identificador aleatori del dispositiu (no conté cap dada personal).
  const KEY = 'enquesta-amposta-dispositiu';
  let device = null;
  try {
    device = localStorage.getItem(KEY);
    if (!device) {
      const b = crypto.getRandomValues(new Uint8Array(24));
      device = btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      localStorage.setItem(KEY, device);
    }
  } catch { device = null; }

  const st = device ? await post('/api/status', { device }) : {};
  if (st.voted) {
    $('closed-msg').textContent = 'Des d’aquest dispositiu ja s’ha votat. Gràcies per participar!';
    return show('s-closed');
  }
  if (cfg.state !== 'open') {
    $('closed-msg').textContent = cfg.state === 'closed' ? 'El sondeig ja s’ha tancat.' : 'El sondeig encara no s’ha obert.';
    return show('s-closed');
  }

  $('elegible').addEventListener('change', (e) => ($('b-start').disabled = !e.target.checked));
  $('b-start').onclick = () => { idx = 0; renderQ(); show('s-q'); };

  function renderQ() {
    const q = Q[idx];
    $('qcount').textContent = `Pregunta ${idx + 1} de ${Q.length}`;
    $('bar').style.width = `${(idx / Q.length) * 100}%`;
    $('qtext').textContent = q.text;
    const box = $('opts');
    box.replaceChildren();
    q.options.forEach((o) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'opt' + (answers[q.id] === o ? ' sel' : '');
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', answers[q.id] === o);
      b.textContent = o;
      b.onclick = () => {
        answers[q.id] = o;
        if (idx < Q.length - 1) { idx++; renderQ(); window.scrollTo(0, 0); }
        else showConfirm();
      };
      box.appendChild(b);
    });
    $('b-back').textContent = idx === 0 ? 'Tornar a l’inici' : 'Enrere';
  }
  $('b-back').onclick = () => { if (idx === 0) show('s-intro'); else { idx--; renderQ(); } };
  function showConfirm() {
    const ul = $('summary');
    ul.replaceChildren();
    for (const q of Q) {
      const li = document.createElement('li');
      const t = document.createElement('span');
      t.textContent = q.text;
      const v = document.createElement('strong');
      v.textContent = answers[q.id];
      li.append(t, v);
      ul.appendChild(li);
    }
    $('e-vote').textContent = '';
    show('s-confirm');
  }
  $('b-back2').onclick = () => { idx = 0; renderQ(); show('s-q'); };

  $('b-vote').onclick = async () => {
    $('e-vote').textContent = '';
    if (!device) return ($('e-vote').textContent = errText('dispositiu'));
    $('b-vote').disabled = true;
    const r = await post('/api/vote', { device, answers });
    $('b-vote').disabled = false;
    if (r.error) return ($('e-vote').textContent = errText(r.error));
    show('s-done');
  };

  $('b-share').onclick = async () => {
    const data = { title: 'Sondeig municipal Amposta 2027', text: 'Participa al sondeig sobre les municipals d’Amposta:', url: location.origin };
    if (navigator.share) { try { await navigator.share(data); } catch {} }
    else {
      await navigator.clipboard.writeText(data.url).catch(() => {});
      $('b-share').textContent = 'Enllaç copiat';
    }
  };
})();
