/* Contenuti del sito per i visitatori (notizie, atti, testi, valori).
   Le notizie arrivano senza il testo completo (lo prende /api/notizia/... quando si apre):
   così l'elenco resta leggero anche con centinaia di notizie.
   Netlify ne tiene una copia pronta, rinnovata appena si pubblica dal pannello. */
import { leggiDati, json, attiFoglioSalvati, attiNuoviDalFoglio, notiziaLeggera, ETICHETTA_CONTENUTI } from "./_comune/comune.mjs";

export default async () => {
  const [d, foglio] = await Promise.all([leggiDati(), attiFoglioSalvati()]);
  const fuori = {
    migrato: !!d.migrato, aggiornato: d.aggiornato,
    notizie: d.notizie.map(notiziaLeggera),
    /* le righe nuove del Foglio compaiono subito; entrano nel pannello alla prossima sincronizzazione */
    atti: [...d.atti, ...attiNuoviDalFoglio(d, foglio)].map(({ origine, ...a }) => a),
    impostazioni: d.impostazioni, valori: d.valori
  };
  return json(fuori, 200, {
    "cache-control": "public, max-age=0, must-revalidate",
    "netlify-cdn-cache-control": "public, durable, s-maxage=600, stale-while-revalidate=86400",
    "netlify-cache-tag": ETICHETTA_CONTENUTI
  });
};

export const config = { path: "/api/pubblico" };
