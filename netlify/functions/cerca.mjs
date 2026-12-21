/* Ricerca nel testo completo delle notizie: /api/cerca?q=parole -> elenco di id */
import { leggiDati, json, ETICHETTA_CONTENUTI } from "./_comune/comune.mjs";

const semplice = t => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

export default async (req) => {
  const q = semplice(new URL(req.url).searchParams.get("q")).trim().slice(0, 100);
  const parole = q.split(/\s+/).filter(w => w.length > 1).slice(0, 8);
  if (!parole.length) return json({ id: [] });
  const id = (await leggiDati()).notizie
    .filter(n => { const t = semplice([n.titolo, n.sommario, n.testo, n.tema].join(" ")); return parole.every(w => t.includes(w)); })
    .map(n => n.id);
  return json({ id }, 200, {
    "cache-control": "public, max-age=60",
    "netlify-cdn-cache-control": "public, durable, s-maxage=86400",
    "netlify-cache-tag": ETICHETTA_CONTENUTI
  });
};

export const config = { path: "/api/cerca", rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ["ip", "domain"] } };
