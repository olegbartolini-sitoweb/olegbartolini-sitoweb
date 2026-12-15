/* Mappa del sito per Google: la home e una pagina per ogni notizia, aggiornata da sola. */
const SITO = "https://olegbartolini.it";

export default async (request) => {
  const url = new URL(request.url);
  let notizie = [];
  try {
    const d = await fetch(new URL("/api/pubblico", url)).then(r => r.ok ? r.json() : null);
    if (d && Array.isArray(d.notizie)) notizie = d.notizie;
  } catch (e) { /* senza notizie la mappa contiene almeno la home */ }
  const ultimo = notizie.map(n => (n.modificato || n.data || "").slice(0, 10)).sort().pop();
  const voce = (loc, lastmod, prio) => `  <url><loc>${loc}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ""}<priority>${prio}</priority></url>`;
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${voce(SITO + "/", ultimo, "1.0")}
${notizie.filter(n => /^[\w-]+$/.test(n.id || "")).map(n => voce(`${SITO}/notizia/${n.id}`, (n.modificato || n.data || "").slice(0, 10), "0.8")).join("\n")}
</urlset>
`;
  return new Response(xml, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" } });
};

export const config = { path: "/sitemap.xml" };
