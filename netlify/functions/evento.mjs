/* Riceve gli eventi delle statistiche dal sito: visita, notizia letta, condivisione, modulo inviato.
   Niente cookie; l'indirizzo IP serve solo a calcolare un codice del giorno e non viene salvato. */
import crypto from "node:crypto";
import { archivio, giornoRoma } from "./_comune/comune.mjs";

const ROBOT = /bot|crawl|spider|slurp|facebookexternalhit|whatsapp|telegrambot|preview|headless|lighthouse|monitor|python|curl|wget/i;
const CANALI = ["wa", "fb", "tg", "x", "copia", "nativo"];
const MODULI = ["newsletter", "messaggio"];
function provenienza(da, ref) {
  const mappa = { wa: "WhatsApp", fb: "Facebook", tg: "Telegram", x: "X", copia: "Link condiviso", link: "Link condiviso", nativo: "Link condiviso" };
  if (da && mappa[da]) return mappa[da];
  const h = String(ref || "").toLowerCase();
  if (!h) return "Diretto";
  if (/(^|\.)olegbartolini\.it$/.test(h)) return null;
  if (/facebook|fb\.me|fb\.com/.test(h)) return "Facebook";
  if (/instagram/.test(h)) return "Instagram";
  if (/whatsapp|wa\.me/.test(h)) return "WhatsApp";
  if (/(^|\.)t\.me$|telegram/.test(h)) return "Telegram";
  if (/(^|\.)t\.co$|twitter|(^|\.)x\.com$/.test(h)) return "X";
  if (/tiktok/.test(h)) return "TikTok";
  if (/google\.|bing\.|duckduckgo|yahoo|ecosia/.test(h)) return "Motori di ricerca";
  return "Altri siti";
}

export default async (req, context) => {
  if (req.method !== "POST") return new Response(null, { status: 405 });
  const ua = req.headers.get("user-agent") || "";
  if (!ua || ROBOT.test(ua)) return new Response(null, { status: 204 });
  let e; try { const t = await req.text(); if (t.length > 800) throw 0; e = JSON.parse(t); } catch { return new Response(null, { status: 400 }); }
  const st = archivio("statistiche"), g = giornoRoma();
  let sale = await st.get("sale-" + g, { type: "text" });
  if (!sale) { sale = crypto.randomBytes(16).toString("hex"); await st.set("sale-" + g, sale); }
  const ip = (context && context.ip) || req.headers.get("x-nf-client-connection-ip") || req.headers.get("x-forwarded-for") || "";
  const ev = { t: "", v: crypto.createHash("sha256").update(ip + "|" + ua + "|" + g + "|" + sale).digest("hex").slice(0, 16) };
  const id = typeof e.id === "string" && /^[\w-]{1,120}$/.test(e.id) ? e.id : "";
  if (e.t === "visita") {
    ev.t = "visita"; ev.prov = provenienza(String(e.da || ""), String(e.r || "").slice(0, 120));
    if (ev.prov === null) return new Response(null, { status: 204 });
    ev.disp = e.m ? "Telefono" : "Computer";
  } else if (e.t === "notizia" && id) { ev.t = "notizia"; ev.id = id; }
  else if (e.t === "condivisione" && CANALI.includes(e.c)) { ev.t = "condivisione"; ev.c = e.c; ev.id = id; }
  else if (e.t === "modulo" && MODULI.includes(e.c)) { ev.t = "modulo"; ev.c = e.c; }
  else return new Response(null, { status: 400 });
  await st.setJSON(`e/${g}/${Date.now()}-${crypto.randomBytes(4).toString("hex")}`, ev);
  return new Response(null, { status: 204 });
};

/* massimo 60 eventi al minuto dallo stesso indirizzo: chi prova a gonfiare i numeri o a intasare viene fermato */
export const config = { path: "/api/evento", rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ["ip", "domain"] } };
