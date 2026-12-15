/* Ogni 15 minuti:
   1. gli eventi delle statistiche vengono sommati nel riepilogo del giorno;
   2. le righe nuove della scheda ATTI PRESENTATI entrano nel pannello;
   3. le foto nuove delle notizie vengono preparate nelle misure del sito (un po' per volta). */
import { leggiDati, sincronizzaAtti, preparaFoto, compattaStatistiche } from "./_comune/comune.mjs";

export default async () => {
  const s = await compattaStatistiche().catch(e => { console.log("Statistiche:", e.message); return 0; });
  const d = await leggiDati();
  const n = await sincronizzaAtti(d).catch(e => { console.log("Atti:", e.message); return 0; });
  const f = await Promise.race([preparaFoto(d.notizie, 12).catch(e => { console.log("Foto:", e.message); return 0; }), new Promise(r => setTimeout(() => r("in corso"), 15000))]);
  console.log(`Eventi statistiche sommati: ${s}. Atti aggiunti dal Foglio: ${n}. Foto preparate: ${f}`);
};

export const config = { schedule: "*/15 * * * *" };
