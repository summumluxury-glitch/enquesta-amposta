# Sondeig municipal Amposta 2027

App web per al mòbil (en català) per mesurar la intenció de vot a les municipals d'Amposta.
Un vot per dispositiu, sense demanar cap dada personal, i resultats públics.

## Com funciona

1. La persona entra a la web i confirma que té 18 anys o més i està empadronada a Amposta.
2. Respon 6 preguntes (es poden canviar a `questions.json`).
3. Revisa les respostes i envia el vot. Des d'aquell dispositiu ja no es pot tornar a votar.
4. Els resultats es veuen a `/resultats` i s'actualitzen sols.

**Vot únic i privacitat:** el navegador genera un identificador aleatori i el guarda
(localStorage). El servidor només en desa una empremta HMAC a la taula `voters`, separada
de la taula `votes`, sense cap identificador ni hora que els relacioni. Del vot només es
guarda el dia. A més, hi ha un límit de vots per IP i dia (la IP no es guarda).
Limitació: qui canviï de navegador o esborri les dades podria tornar a votar; per això
els resultats s'han de presentar com a sondeig obert.

## Provar-la en local

```
npm install
npm start          # http://localhost:3000
npm test
```

## Variables d'entorn

| Variable | Per a què |
|---|---|
| `HASH_SECRET` | Opcional. Si no hi és, se'n crea una d'aleatòria al fitxer `hash-secret`, al costat de la BD. No la canvieu un cop obert el sondeig. |
| `MAX_VOTES_PER_IP_DAY` | Vots màxims per connexió i dia (per defecte 8). |
| `DB_PATH` | On es guarda la base de dades SQLite (ha de ser un disc persistent). |
| `RESULTS_MIN` | Respostes mínimes per mostrar resultats (per defecte 30). |
| `SURVEY_OPENS`, `SURVEY_CLOSES` | Data i hora d'obertura i tancament, p. ex. `2027-02-01T00:00:00+01:00`. |
| `RESULTS_HIDDEN_FROM`, `RESULTS_HIDDEN_UNTIL` | Amaga els resultats durant la veda electoral (5 dies abans de les eleccions, art. 69.7 LOREG). |
| `PORT` | Port del servidor (per defecte 3000). |

## Posar-la en marxa

1. **Hosting:** qualsevol servei que executi Node 20+ amb disc persistent
   (Railway, Render, Fly.io, un VPS...). Muntar el disc i apuntar-hi `DB_PATH`.
   A Railway: *Deploy from GitHub repo*, afegir un *Volume* muntat a `/data`,
   variable `DB_PATH=/data/enquesta.db` i, a *Settings > Networking*, *Generate Domain*.
2. **Domini** (opcional) i un cartell amb un QR que hi apunti per difondre-la.
3. Abans d'obrir: omplir el responsable i el correu a `public/privacitat.html`.
4. En tancar el sondeig: esborrar les empremtes (`DELETE FROM voters;`).

## Fitxers

- `server.js`: servidor i API (`/api/config`, `/api/status`, `/api/vote`, `/api/results`).
- `questions.json`: preguntes i opcions.
- `public/`: pàgines (enquesta, resultats, privacitat).
- `test.js`: proves.
