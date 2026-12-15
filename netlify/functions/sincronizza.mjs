/* Ogni 15 minuti: le righe nuove della scheda ATTI PRESENTATI entrano nel pannello
   e le foto nuove delle notizie vengono preparate nelle misure del sito. */
import { leggiDati, sincronizzaAtti, preparaFoto } from "./_comune/comune.mjs";

export default async () => {
  const d = await leggiDati();
  const n = await sincronizzaAtti(d);
  const f = await preparaFoto(d.notizie).catch(e => { console.log("Foto:", e.message); return 0; });
  console.log(`Atti aggiunti dal Foglio: ${n}. Foto preparate: ${f}`);
};

export const config = { schedule: "*/15 * * * *" };
