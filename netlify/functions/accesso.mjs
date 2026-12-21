/* Entrata nel pannello: POST /api/accesso
   Due protezioni contro chi prova a indovinare le password:
   - lo stesso indirizzo internet non può fare più di 10 tentativi al minuto (lo blocca Netlify);
   - dopo 8 tentativi sbagliati sullo stesso nome utente, quel nome è bloccato per 15 minuti. */
import { json, errore, archivio, leggiUtenti, passwordGiusta, cookieSessione, pubblico, norm, dalPannello, aspetta } from "./_comune/comune.mjs";

const FINESTRA = 15 * 60 * 1000, MAX = 8;

export default async (req) => {
  if (req.method !== "POST" || !dalPannello(req)) return errore("Richiesta non valida", 403);
  let corpo = {}; try { corpo = await req.json(); } catch {}
  const nomeUt = norm(corpo.utente).slice(0, 60), st = archivio("accessi"), ora = Date.now();
  const leggi = async () => (await st.get("tentativi", { type: "json" })) || {};
  const tent = await leggi();
  for (const k of Object.keys(tent)) if (ora - tent[k].dal >= FINESTRA) delete tent[k];
  const mio = tent[nomeUt] || { n: 0, dal: ora };
  if (mio.n >= MAX) { await aspetta(900); return errore("Troppi tentativi sbagliati: riprova tra 15 minuti", 429); }
  /* il tentativo si conta PRIMA di controllare la password: tanti tentativi insieme non scavalcano il limite */
  mio.n++; tent[nomeUt] = mio; await st.setJSON("tentativi", tent);
  const u = (await leggiUtenti()).find(x => x.utente === nomeUt);
  if (!u || !(await passwordGiusta(u, String(corpo.password || "")))) { await aspetta(900); return errore("Utente o password sbagliati", 401); }
  const dopo = await leggi(); delete dopo[nomeUt]; await st.setJSON("tentativi", dopo);
  return json({ utente: pubblico(u) }, 200, { "set-cookie": await cookieSessione(u) });
};

export const config = {
  path: "/api/accesso",
  rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ["ip", "domain"] }
};
