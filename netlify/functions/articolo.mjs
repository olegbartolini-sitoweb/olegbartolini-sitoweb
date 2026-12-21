/* Il testo completo di una notizia: /api/notizia/<id> */
import { leggiDati, json, errore, ETICHETTA_CONTENUTI } from "./_comune/comune.mjs";

export default async (req) => {
  let id; try { id = decodeURIComponent(new URL(req.url).pathname.replace(/^\/api\/notizia\//, "").replace(/\/$/, "")); } catch { return errore("Notizia non trovata", 404); }
  const n = (await leggiDati()).notizie.find(x => x.id === id);
  if (!n) return errore("Notizia non trovata", 404);
  const { autore, creato, ...pubblica } = n;
  return json(pubblica, 200, {
    "cache-control": "public, max-age=60",
    "netlify-cdn-cache-control": "public, durable, s-maxage=86400, stale-while-revalidate=604800",
    "netlify-cache-tag": ETICHETTA_CONTENUTI
  });
};

export const config = { path: "/api/notizia/*" };
