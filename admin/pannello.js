"use strict";
/* ================= utilità ================= */
const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const oggi = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const dataBella = iso => { if (!iso) return ""; const [y, m, d] = iso.split("-"); return `${+d} ${["gen","feb","mar","apr","mag","giu","lug","ago","set","ott","nov","dic"][+m - 1]} ${y}`; };
const ricco = t => esc(t)
  .replace(/\*\*(?=\S)([\s\S]+?)\*\*/g, "<strong>$1</strong>")
  .replace(/(^|[^*\w])\*(?=\S)([^*\n]+?)\*(?![*\w])/g, "$1<em>$2</em>")
  .replace(/(^|[^\w/])_(?=\S)([^_\n]+?)_(?![\w])/g, "$1<em>$2</em>");
const testoHTML = t => String(t || "").split(/\n\s*\n/).filter(p => p.trim()).map(p => {
  p = p.trim();
  if (/^## /.test(p)) return `<h2>${ricco(p.slice(3))}</h2>`;
  if (p.split("\n").every(r => /^- /.test(r.trim()))) return `<ul>${p.split("\n").map(r => `<li>${ricco(r.trim().slice(2))}</li>`).join("")}</ul>`;
  return `<p>${ricco(p).replace(/\n/g, "<br>")}</p>`;
}).join("");
/* stessa trasformazione dei link di Drive usata dal sito */
const anteprimaFoto = u => { const d = (u || "").match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?(?:export=\w+&)?id=)([\w-]+)/); return d ? "https://lh3.googleusercontent.com/d/" + d[1] + "=w400" : /^\/foto\//.test(u || "") ? u.replace(/\.(\w+)$/, "-p.$1") : u; };

let tt;
function avviso(m, err) { const t = $("#toast"); t.textContent = m; t.className = "toast" + (err ? " err" : ""); t.hidden = false; clearTimeout(tt); tt = setTimeout(() => t.hidden = true, err ? 5000 : 2800); }

async function api(via, dati) {
  const r = await fetch(via === "entra" ? "/api/accesso" : "/api/admin/" + via, dati === undefined ? { headers: { "x-pannello": "1" } } :
    { method: "POST", headers: { "content-type": "application/json", "x-pannello": "1" }, body: JSON.stringify(dati) });
  let j = {}; try { j = await r.json(); } catch {}
  if (r.status === 401 && via !== "entra" && via !== "password") { mostraLogin(); throw new Error(j.errore || "Accesso scaduto"); }
  if (r.status === 429 && !j.errore) throw new Error("Troppe richieste in poco tempo: aspetta un minuto e riprova.");
  if (!r.ok) throw new Error(j.errore || "Errore " + r.status);
  return j;
}
async function conAttesa(btn, fn) {
  const testoBtn = btn.innerHTML; btn.disabled = true; btn.innerHTML = `<span class="carica"></span> ${testoBtn}`;
  try { return await fn(); } catch (e) { avviso(e.message, true); } finally { btn.disabled = false; btn.innerHTML = testoBtn; }
}

/* ================= foto: ridimensionate sul telefono prima di caricarle ================= */
async function ridimensiona(file, lato) {
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: "from-image" }); }
  catch { bmp = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = URL.createObjectURL(file); }); }
  const w0 = bmp.width, h0 = bmp.height, s = Math.min(1, lato / Math.max(w0, h0));
  const c = document.createElement("canvas"); c.width = Math.round(w0 * s); c.height = Math.round(h0 * s);
  const x = c.getContext("2d"); x.fillStyle = "#ffffff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise(ok => c.toBlob(ok, "image/jpeg", 0.84));
}
async function caricaFoto(file) {
  if (!/^image\//.test(file.type)) throw new Error("«" + file.name + "» non è una foto");
  const [grande, piccola] = await Promise.all([ridimensiona(file, 1800), ridimensiona(file, 700)]);
  const m = new FormData(); m.append("grande", grande, "grande.jpg"); m.append("piccola", piccola, "piccola.jpg");
  const r = await fetch("/api/foto", { method: "POST", headers: { "x-pannello": "1" }, body: m });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.errore || "Caricamento non riuscito");
  return j.url;
}
function sceltaFile(multipli, tipi) {
  return new Promise(ok => { const i = document.createElement("input"); i.type = "file"; i.accept = tipi || "image/*"; i.multiple = !!multipli; i.onchange = () => ok([...i.files]); i.click(); });
}

/* ================= Google Drive (file degli atti) ================= */
const SCRIPT_DRIVE = "/* Riceve i file degli atti dal pannello di olegbartolini.it e li salva su questo Google Drive.\n   Il file viene condiviso \"chiunque abbia il link pu\u00f2 visualizzare\" e il link torna al pannello. */\nconst SEGRETO = \"@@SEGRETO@@\";\nconst CARTELLA = \"\"; /* facoltativo: l'ID di una cartella del tuo Drive. Vuoto = cartella \"Atti consiliari - sito\" */\n\nfunction doPost(e) {\n  try {\n    const d = JSON.parse(e.postData.contents);\n    verifica(d.biglietto);\n    if (d.prova) return risposta({ ok: true, account: Session.getEffectiveUser().getEmail() });\n    if (!d.dati) throw new Error(\"Nessun file ricevuto\");\n    const nome = String(d.nome || \"atto.pdf\").replace(/[\\\\/:*?\"<>|]+/g, \" \").slice(0, 150);\n    const file = cartella().createFile(Utilities.newBlob(Utilities.base64Decode(d.dati), d.tipo || \"application/pdf\", nome));\n    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);\n    return risposta({ ok: true, url: file.getUrl(), id: file.getId() });\n  } catch (err) {\n    return risposta({ ok: false, errore: String(err && err.message || err) });\n  }\n}\n\nfunction verifica(biglietto) {\n  const parti = String(biglietto || \"\").split(\".\");\n  const corpo = parti[0], firma = parti[1];\n  const atteso = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(corpo || \"\", SEGRETO, Utilities.Charset.UTF_8)).replace(/=+$/, \"\");\n  if (!corpo || firma !== atteso) throw new Error(\"Collegamento non valido: ricopia il codice dal pannello\");\n  const info = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(corpo + \"===\".slice((corpo.length + 3) % 4))).getDataAsString());\n  if (!info.scad || info.scad < Date.now()) throw new Error(\"Tempo scaduto: riprova a caricare il file\");\n}\n\nfunction cartella() {\n  if (CARTELLA) return DriveApp.getFolderById(CARTELLA);\n  const trovate = DriveApp.getFoldersByName(\"Atti consiliari - sito\");\n  return trovate.hasNext() ? trovate.next() : DriveApp.createFolder(\"Atti consiliari - sito\");\n}\n\nfunction risposta(o) {\n  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);\n}\n";
function base64(file) {
  return new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1]); r.onerror = () => ko(new Error("File non leggibile")); r.readAsDataURL(file); });
}
async function mandaAlloScript(dati) {
  const { url, biglietto } = await api("drive/biglietto", {});
  const r = await fetch(url, { method: "POST", headers: { "content-type": "text/plain;charset=utf-8" }, body: JSON.stringify({ biglietto, ...dati }) });
  let j; try { j = await r.json(); } catch { throw new Error("Google Drive non ha risposto come previsto: controlla che l'app web sia pubblicata per «Chiunque»"); }
  if (!j.ok) throw new Error(j.errore || "Caricamento non riuscito");
  return j;
}
async function caricaSuDrive(file, nome) {
  return (await mandaAlloScript({ nome, tipo: file.type || "application/pdf", dati: await base64(file) })).url;
}

/* ================= stato ================= */
let IO = null, DATI = null, scheda = "notizie";
const C = () => $("#contenuto");

function mostraLogin() { $("#app").hidden = true; $("#schermo-login").hidden = false; setTimeout(() => $("#form-login [name=utente]").focus(), 50); }
async function avvia() {
  try { IO = (await api("io")).utente; } catch { mostraLogin(); return; }
  /* chi usa il pannello da questo dispositivo non viene contato nelle statistiche del sito */
  try { localStorage.setItem("ob-non-contare", "1"); } catch (e) {}
  $("#schermo-login").hidden = true; $("#app").hidden = false;
  $("#chi").textContent = IO.nome + (IO.ruolo === "admin" ? " · amministratore" : " · collaboratore");
  document.querySelectorAll("[data-admin]").forEach(b => b.hidden = IO.ruolo !== "admin");
  await ricarica();
  vai(location.hash.slice(1) || "notizie");
}
async function ricarica() { DATI = await api("dati"); if (DATI.attiDalFoglio) avviso(`Entrati ${DATI.attiDalFoglio} atti nuovi dal Foglio Google`); }

$("#form-login").addEventListener("submit", async e => {
  e.preventDefault(); const f = e.target, b = f.querySelector("button");
  $("#login-errore").textContent = "";
  await conAttesa(b, async () => {
    try { await api("entra", { utente: f.utente.value, password: f.password.value }); f.password.value = ""; $("#toast").hidden = true; avvia(); }
    catch (err) { $("#login-errore").textContent = err.message; throw err; }
  });
});

document.querySelectorAll(".tab").forEach(t => t.addEventListener("click", () => vai(t.dataset.vai)));
window.addEventListener("hashchange", () => { const h = location.hash.slice(1); if (h && h !== scheda) vai(h); });
function vai(nome) {
  if (!SEZIONI[nome] || (nome === "utenti" && IO.ruolo !== "admin")) nome = "notizie";
  scheda = nome; if (location.hash.slice(1) !== nome) history.replaceState(null, "", "#" + nome);
  document.querySelectorAll(".tab").forEach(t => t.setAttribute("aria-selected", t.dataset.vai === nome));
  window.scrollTo(0, 0);
  SEZIONI[nome]();
}
function bannerImporta() {
  if (DATI.migrato) return "";
  return `<div class="avviso"><p><b>I contenuti sono ancora nel Foglio Google.</b> ${IO.ruolo === "admin" ? "Importali qui una volta sola: da quel momento il sito userà il pannello." : "L'amministratore deve importarli prima che tu possa pubblicare."}</p>${IO.ruolo === "admin" ? `<button class="btn main" id="importa">Importa dal Foglio</button>` : ""}</div>`;
}
function collegaImporta() {
  const b = $("#importa"); if (!b) return;
  b.onclick = () => conAttesa(b, async () => {
    const r = await api("importa", {});
    await ricarica(); avviso(`Importate ${r.notizie} notizie, ${r.atti} atti e ${r.valori} valori`); vai(scheda);
  });
}

/* ================= NOTIZIE ================= */
const SEZIONI = {};
let filtroNotizie = "";
SEZIONI.notizie = () => {
  const lista = [...DATI.notizie].sort((a, b) => b.data.localeCompare(a.data));
  C().innerHTML = `${bannerImporta()}
    <div class="testata"><h2>Notizie</h2><button class="btn main" id="nuova">+ Nuova notizia</button></div>
    <input class="cerca" type="search" id="cerca" placeholder="Cerca tra ${lista.length} notizie…" value="${esc(filtroNotizie)}">
    <div class="elenco" id="elenco"></div>`;
  collegaImporta();
  const disegnaElenco = () => {
    const q = filtroNotizie.toLowerCase();
    const v = lista.filter(n => !q || (n.titolo + " " + n.tema).toLowerCase().includes(q));
    $("#elenco").innerHTML = v.length ? v.map(n => `<button class="voce" data-id="${esc(n.id)}">${n.foto ? `<img src="${esc(anteprimaFoto(n.foto))}" alt="" loading="lazy">` : `<span class="vuota"></span>`}<span class="t"><b>${esc(n.titolo)}</b><small>${dataBella(n.data)} · ${esc(n.tema)}${n.autore ? " · " + esc(n.autore) : ""}</small></span></button>`).join("")
      : `<p class="vuoto">${DATI.migrato ? "Nessuna notizia." : "Le notizie compariranno qui dopo l'importazione."}</p>`;
  };
  disegnaElenco();
  $("#cerca").oninput = e => { filtroNotizie = e.target.value; disegnaElenco(); };
  $("#elenco").onclick = e => { const b = e.target.closest(".voce"); if (b) editorNotizia(DATI.notizie.find(n => n.id === b.dataset.id)); };
  $("#nuova").onclick = () => editorNotizia(null);
  if (!DATI.migrato) $("#nuova").disabled = true;
};

function editorNotizia(n) {
  const nuova = !n;
  n = n ? JSON.parse(JSON.stringify(n)) : { data: oggi(), tema: "", titolo: "", sommario: "", testo: "", foto: "", galleria: [], link: [] };
  while (n.link.length < 3) n.link.push({ url: "", txt: "" });
  const temi = [...new Set(DATI.notizie.map(x => x.tema).filter(Boolean))].sort();
  C().innerHTML = `
    <div class="testata"><button class="btn piccolo" id="indietro">← Notizie</button><h2>${nuova ? "Nuova notizia" : "Modifica notizia"}</h2></div>
    <form class="editor" id="ed" autocomplete="off">
      <div class="scheda gruppo">
        <div class="riga">
          <label class="campo">Data<input type="date" name="data" value="${esc(n.data)}" required></label>
          <label class="campo">Argomento<input type="text" name="tema" list="temi" value="${esc(n.tema)}" placeholder="Es. Viabilità" required><small>Scegli tra quelli esistenti per non creare doppioni.</small></label>
        </div>
        <datalist id="temi">${temi.map(t => `<option value="${esc(t)}">`).join("")}</datalist>
        <label class="campo">Titolo<input type="text" name="titolo" value="${esc(n.titolo)}" required></label>
        <label class="campo">Sommario <small>Una o due frasi: compaiono nell'anteprima quando la notizia viene condivisa.</small><textarea name="sommario" rows="2">${esc(n.sommario)}</textarea></label>
      </div>
      <div class="scheda gruppo">
        <h3>Testo</h3>
        <div class="strumenti" role="toolbar" aria-label="Formattazione">
          <button type="button" data-f="b" title="Grassetto"><b>G</b> grassetto</button>
          <button type="button" data-f="i" title="Corsivo"><i>C</i> corsivo</button>
          <button type="button" data-f="h">Titoletto</button>
          <button type="button" data-f="l">• Elenco</button>
          <button type="button" data-f="v" id="vedi">Anteprima</button>
        </div>
        <textarea class="lungo" name="testo" placeholder="Scrivi qui. Lascia una riga vuota tra un paragrafo e l'altro.">${esc(n.testo)}</textarea>
        <div class="anteprima" id="ant" hidden></div>
      </div>
      <div class="scheda gruppo">
        <h3>Foto di copertina</h3>
        <div class="copertina" id="cop"></div>
        <div class="strumenti"><button type="button" class="btn piccolo" id="cop-carica">Carica foto</button><button type="button" class="btn piccolo" id="cop-link">Incolla un link</button><button type="button" class="btn piccolo" id="cop-togli">Togli</button></div>
      </div>
      <div class="scheda gruppo">
        <h3>Altre foto <small style="font-weight:500;color:var(--muted)">(in fondo all'articolo)</small></h3>
        <div class="griglia-foto" id="gal"></div>
        <div class="strumenti"><button type="button" class="btn piccolo" id="gal-carica">Aggiungi foto</button><button type="button" class="btn piccolo" id="gal-link">Incolla un link</button></div>
      </div>
      <div class="scheda gruppo">
        <h3>Pulsanti in fondo all'articolo</h3>
        ${n.link.map((l, i) => `<div class="pulsante-link"><input type="url" name="url${i}" value="${esc(l.url)}" placeholder="Link ${i + 1} (https://…)"><input type="text" name="txt${i}" value="${esc(l.txt)}" placeholder="Scritta, es. Firma qui"></div>`).join("")}
        <small style="color:var(--muted)">Se lasci vuota la scritta, il sito ne sceglie una adatta al link.</small>
      </div>
      <div class="azioni">
        <button class="btn main" type="submit">${nuova ? "Pubblica" : "Salva e pubblica"}</button>
        ${nuova ? "" : `<a class="btn" href="/#${esc(n.id)}" target="_blank" rel="noopener">Vedi sul sito ↗</a>`}
        <span class="spazio"></span>
        ${nuova ? "" : `<button class="btn danger" type="button" id="elimina">Elimina</button>`}
      </div>
    </form>`;
  const f = $("#ed");
  let cambiato = false; f.addEventListener("input", () => cambiato = true);
  $("#indietro").onclick = () => { if (!cambiato || confirm("Uscire senza salvare le modifiche?")) vai("notizie"); };

  /* formattazione del testo */
  const ta = f.testo;
  f.querySelector(".strumenti").onclick = e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.f === "v") { const a = $("#ant"); a.hidden = !a.hidden; ta.hidden = !a.hidden; a.innerHTML = testoHTML(ta.value) || "<p>Niente da mostrare.</p>"; b.textContent = a.hidden ? "Anteprima" : "Torna a scrivere"; return; }
    const s = ta.selectionStart, e2 = ta.selectionEnd, sel = ta.value.slice(s, e2);
    let prima = "", dopo = "", nuovo = sel;
    if (b.dataset.f === "b") { prima = "**"; dopo = "**"; nuovo = sel || "testo in grassetto"; }
    if (b.dataset.f === "i") { prima = "*"; dopo = "*"; nuovo = sel || "testo in corsivo"; }
    if (b.dataset.f === "h") { prima = (s && ta.value[s - 1] !== "\n" ? "\n\n" : "") + "## "; dopo = "\n\n"; nuovo = sel || "Titoletto"; }
    if (b.dataset.f === "l") { prima = s && ta.value[s - 1] !== "\n" ? "\n\n" : ""; nuovo = (sel || "primo punto\nsecondo punto").split("\n").map(r => "- " + r.replace(/^- /, "")).join("\n"); dopo = "\n\n"; }
    ta.setRangeText(prima + nuovo + dopo, s, e2, "end");
    ta.setSelectionRange(s + prima.length, s + prima.length + nuovo.length); ta.focus(); cambiato = true;
  };

  /* copertina */
  const disegnaCop = () => { $("#cop").innerHTML = n.foto ? `<img src="${esc(anteprimaFoto(n.foto))}" alt="Copertina">` : `<span style="color:var(--muted)">Nessuna foto.</span>`; $("#cop-togli").hidden = !n.foto; };
  disegnaCop();
  $("#cop-carica").onclick = async () => { const [file] = await sceltaFile(false); if (!file) return; await conAttesa($("#cop-carica"), async () => { n.foto = await caricaFoto(file); cambiato = true; disegnaCop(); }); };
  $("#cop-link").onclick = () => { const u = prompt("Incolla il link della foto (ImgBB, Postimages, Google Drive):", n.foto && !/^\/foto\//.test(n.foto) ? n.foto : ""); if (u === null) return; if (u && !/^https:\/\//.test(u.trim())) return avviso("Il link deve iniziare con https://", true); n.foto = u.trim(); cambiato = true; disegnaCop(); };
  $("#cop-togli").onclick = () => { n.foto = ""; cambiato = true; disegnaCop(); };

  /* altre foto */
  const disegnaGal = () => { $("#gal").innerHTML = n.galleria.map((u, i) => `<div class="f"><img src="${esc(anteprimaFoto(u))}" alt=""><button type="button" data-i="${i}" aria-label="Togli la foto">×</button></div>`).join(""); };
  disegnaGal();
  $("#gal").onclick = e => { const b = e.target.closest("button[data-i]"); if (b) { n.galleria.splice(+b.dataset.i, 1); cambiato = true; disegnaGal(); } };
  $("#gal-carica").onclick = async () => {
    const files = await sceltaFile(true); if (!files.length) return;
    await conAttesa($("#gal-carica"), async () => { for (const file of files) { n.galleria.push(await caricaFoto(file)); disegnaGal(); } cambiato = true; });
  };
  $("#gal-link").onclick = () => { const u = prompt("Incolla il link della foto:"); if (!u) return; if (!/^https:\/\//.test(u.trim())) return avviso("Il link deve iniziare con https://", true); n.galleria.push(u.trim()); cambiato = true; disegnaGal(); };

  /* salvataggio */
  f.onsubmit = e => {
    e.preventDefault();
    const b = f.querySelector("button[type=submit]");
    const dati = { ...n, data: f.data.value, tema: f.tema.value, titolo: f.titolo.value, sommario: f.sommario.value, testo: f.testo.value,
      link: [0, 1, 2].map(i => ({ url: f["url" + i].value.trim(), txt: f["txt" + i].value.trim() })).filter(l => l.url) };
    if (dati.link.some(l => !/^https:\/\//.test(l.url))) return avviso("I link dei pulsanti devono iniziare con https://", true);
    conAttesa(b, async () => {
      const r = await api("notizia", { notizia: dati });
      await ricarica(); cambiato = false;
      avviso(nuova ? "Notizia pubblicata" : "Modifiche pubblicate");
      editorNotizia(DATI.notizie.find(x => x.id === r.notizia.id));
    });
  };
  const el = $("#elimina");
  if (el) el.onclick = () => { if (!confirm("Eliminare questa notizia dal sito? Non si può annullare.")) return; conAttesa(el, async () => { await api("notizia/elimina", { id: n.id }); await ricarica(); avviso("Notizia eliminata"); vai("notizie"); }); };
}

/* ================= ATTI ================= */
SEZIONI.atti = () => {
  const lista = [...DATI.atti].sort((a, b) => b.data.localeCompare(a.data));
  C().innerHTML = `${bannerImporta()}
    <div class="testata"><h2>Atti</h2><button class="btn main" id="nuovo">+ Nuovo atto</button></div>
    <div class="avviso" style="background:var(--soft);color:var(--ink)"><p>Se devi inserirne tanti, scrivili nella scheda <b>ATTI PRESENTATI</b> del Foglio Google: entrano qui da soli (subito quando apri il pannello, comunque entro 15 minuti) e da quel momento li modifichi qui come tutti gli altri.</p></div>
    <input class="cerca" type="search" id="cerca-atti" placeholder="Cerca tra ${lista.length} atti…">
    <div class="elenco" id="elenco-atti"></div>`;
  collegaImporta();
  const disegnaElenco = q => {
    q = (q || "").toLowerCase();
    const v = lista.filter(a => !q || (a.titolo + " " + a.tipo + " " + a.esito).toLowerCase().includes(q));
    $("#elenco-atti").innerHTML = v.length ? v.map(a => `<button class="voce" data-id="${esc(a.id)}"><span class="t"><b>${esc(a.titolo)}</b><small>${dataBella(a.data)} · ${esc(a.tipo)}${a.esito ? " · " + esc(a.esito) : ""}</small></span></button>`).join("") : `<p class="vuoto">Nessun atto.</p>`;
  };
  disegnaElenco();
  $("#cerca-atti").oninput = e => disegnaElenco(e.target.value);
  $("#elenco-atti").onclick = e => { const b = e.target.closest(".voce"); if (b) editorAtto(DATI.atti.find(a => a.id === b.dataset.id)); };
  $("#nuovo").onclick = () => editorAtto(null);
  if (!DATI.migrato) $("#nuovo").disabled = true;
};
function editorAtto(a) {
  const nuovo = !a;
  a = a ? { ...a } : { data: oggi(), tipo: "", titolo: "", descrizione: "", esito: "", pdf: "" };
  C().innerHTML = `
    <div class="testata"><button class="btn piccolo" id="indietro">← Atti</button><h2>${nuovo ? "Nuovo atto" : "Modifica atto"}</h2></div>
    <form class="editor" id="ed" autocomplete="off"><div class="scheda gruppo">
      <div class="riga">
        <label class="campo">Data di presentazione<input type="date" name="data" value="${esc(a.data)}" required></label>
        <label class="campo">Tipo<input type="text" name="tipo" list="tipi" value="${esc(a.tipo)}" required><small>Interrogazioni, mozioni e ordini del giorno si contano da soli; tutto il resto va negli atti ispettivi.</small></label>
      </div>
      <datalist id="tipi"><option value="Mozione"><option value="Interrogazione"><option value="Interrogazione a risposta scritta"><option value="Ordine del giorno"><option value="Accesso agli atti"></datalist>
      <label class="campo">Titolo<input type="text" name="titolo" value="${esc(a.titolo)}" required></label>
      <label class="campo">Descrizione <small>Una riga che spiega cosa chiede.</small><textarea name="descrizione" rows="3">${esc(a.descrizione)}</textarea></label>
      <div class="riga">
        <label class="campo">Esito<input type="text" name="esito" list="esiti" value="${esc(a.esito)}"><small>Vuoto se in attesa.</small></label>
        <div class="campo-pdf"><label class="campo">File dell'atto <small>Caricalo qui: va sul Google Drive collegato e il link si inserisce da solo.</small><input type="url" name="pdf" value="${esc(a.pdf)}" placeholder="https://drive.google.com/…"></label>
          <div class="strumenti"><button type="button" class="btn piccolo" id="pdf-carica">Carica il file</button>${a.pdf ? `<a class="btn piccolo" href="${esc(a.pdf)}" target="_blank" rel="noopener" id="pdf-vedi">Apri ↗</a>` : ""}</div></div>
      </div>
      <datalist id="esiti"><option value="Approvato"><option value="Respinto"><option value="Risposta ricevuta"><option value="Ritirato"></datalist>
    </div>
    <div class="azioni"><button class="btn main" type="submit">${nuovo ? "Aggiungi" : "Salva"}</button><span class="spazio"></span>${nuovo ? "" : `<button class="btn danger" type="button" id="elimina">Elimina</button>`}</div>
    </form>`;
  const f = $("#ed");
  $("#indietro").onclick = () => vai("atti");
  $("#pdf-carica").onclick = async () => {
    const [file] = await sceltaFile(false, ".pdf,.doc,.docx,.odt,image/*"); if (!file) return;
    if (file.size > 25 * 1024 * 1024) return avviso("Il file è troppo grande (massimo 25 MB)", true);
    await conAttesa($("#pdf-carica"), async () => {
      const data = f.data.value || oggi(), tipo = f.tipo.value.trim() || "Atto", titolo = f.titolo.value.trim() || file.name.replace(/\.[^.]+$/, "");
      const est = (file.name.match(/\.[^.]+$/) || [".pdf"])[0].toLowerCase();
      f.pdf.value = await caricaSuDrive(file, `${data} ${tipo} - ${titolo}`.slice(0, 140) + est);
      avviso("File caricato su Google Drive");
    });
  };
  f.onsubmit = e => {
    e.preventDefault();
    if (f.pdf.value.trim() && !/^https:\/\//.test(f.pdf.value.trim())) return avviso("Il link deve iniziare con https://", true);
    conAttesa(f.querySelector("button[type=submit]"), async () => {
      await api("atto", { atto: { id: a.id, data: f.data.value, tipo: f.tipo.value, titolo: f.titolo.value, descrizione: f.descrizione.value, esito: f.esito.value, pdf: f.pdf.value.trim() } });
      await ricarica(); avviso(nuovo ? "Atto aggiunto" : "Atto salvato"); vai("atti");
    });
  };
  const el = $("#elimina");
  if (el) el.onclick = () => { if (!confirm("Eliminare questo atto?")) return; conAttesa(el, async () => { await api("atto/elimina", { id: a.id }); await ricarica(); avviso("Atto eliminato"); vai("atti"); }); };
}

/* ================= TESTI DEL SITO ================= */
SEZIONI.testi = () => {
  const v = DATI.impostazioni || {};
  const riq = i => (v["riquadro " + i] || "").split("|").map(x => x.trim());
  C().innerHTML = `${bannerImporta()}
    <div class="testata"><h2>Testi del sito</h2></div>
    <form class="editor" id="ed"><div class="scheda gruppo">
      <div class="riga">
        <label class="campo">Etichetta blu (ruolo)<input type="text" name="ruolo" value="${esc(v.ruolo)}"></label>
        <label class="campo">Etichetta arancione<input type="text" name="etichetta" value="${esc(v.etichetta)}"></label>
      </div>
      <label class="campo">Frase sotto "Ciao, sono Oleg"<input type="text" name="presentazione" value="${esc(v.presentazione)}"></label>
      <label class="campo">Chi sono <small>Ogni riga è un paragrafo. Funzionano **grassetto** e *corsivo*.</small><textarea class="lungo" name="chi">${esc(v["chi sono"])}</textarea></label>
    </div>
    <div class="scheda gruppo"><h3>I quattro riquadri sotto la biografia</h3>
      ${[1, 2, 3, 4].map(i => `<div class="riga"><label class="campo">Riquadro ${i}: numero o parola<input type="text" name="rn${i}" value="${esc(riq(i)[0])}"></label><label class="campo">Testo sotto<input type="text" name="rt${i}" value="${esc(riq(i)[1])}"></label></div>`).join("")}
      <small style="color:var(--muted)">Un riquadro senza numero non compare.</small>
    </div>
    <div class="scheda gruppo"><h3>Atti ispettivi</h3>
      <label class="campo">Numero complessivo <small>Se lo scrivi, il sito mostra questo numero; se lo lasci vuoto, li conta dagli atti inseriti.</small><input type="number" min="0" name="isp" value="${esc(v["atti ispettivi"])}"></label>
    </div>
    <div class="azioni"><button class="btn main" type="submit">Salva e pubblica</button></div></form>`;
  collegaImporta();
  const f = $("#ed");
  if (!DATI.migrato) f.querySelector("button[type=submit]").disabled = true;
  f.onsubmit = e => {
    e.preventDefault();
    const imp = { ruolo: f.ruolo.value, etichetta: f.etichetta.value, presentazione: f.presentazione.value, "chi sono": f.chi.value, "atti ispettivi": f.isp.value };
    [1, 2, 3, 4].forEach(i => { const a = f["rn" + i].value.trim(), b = f["rt" + i].value.trim(); imp["riquadro " + i] = a ? a + " | " + b : ""; });
    conAttesa(f.querySelector("button[type=submit]"), async () => { await api("impostazioni", { impostazioni: imp }); await ricarica(); avviso("Testi pubblicati"); });
  };
};

/* ================= VALORI ================= */
SEZIONI.valori = () => {
  let lista = (DATI.valori || []).map(x => ({ ...x }));
  const disegna = () => {
    C().innerHTML = `${bannerImporta()}
      <div class="testata"><h2>Valori non negoziabili</h2><button class="btn" id="agg">+ Aggiungi valore</button></div>
      <div class="elenco" id="vals">${lista.map((x, i) => `<div class="valore" data-i="${i}">
        <div class="su"><button class="btn piccolo" data-az="su" ${i ? "" : "disabled"} aria-label="Sposta su">↑</button><button class="btn piccolo" data-az="giu" ${i < lista.length - 1 ? "" : "disabled"} aria-label="Sposta giù">↓</button><button class="btn piccolo danger" data-az="via">Togli</button></div>
        <label class="campo">Valore<input type="text" data-k="valore" value="${esc(x.valore)}"></label>
        <label class="campo">Descrizione<textarea data-k="descrizione" rows="4">${esc(x.descrizione)}</textarea></label>
        <label class="campo">Cosa propongo <small>Una proposta per riga (facoltativo).</small><textarea data-k="proposte" rows="3">${esc(x.proposte)}</textarea></label>
      </div>`).join("") || `<p class="vuoto">Nessun valore.</p>`}</div>
      <div class="azioni"><button class="btn main" id="salva">Salva e pubblica</button></div>`;
    collegaImporta();
    if (!DATI.migrato) { $("#salva").disabled = true; $("#agg").disabled = true; }
    $("#vals").oninput = e => { const c = e.target.closest(".valore"); if (c && e.target.dataset.k) lista[+c.dataset.i][e.target.dataset.k] = e.target.value; };
    $("#vals").onclick = e => {
      const b = e.target.closest("button[data-az]"); if (!b) return; const i = +b.closest(".valore").dataset.i;
      if (b.dataset.az === "via") { if (!confirm("Togliere «" + (lista[i].valore || "questo valore") + "»?")) return; lista.splice(i, 1); }
      if (b.dataset.az === "su") [lista[i - 1], lista[i]] = [lista[i], lista[i - 1]];
      if (b.dataset.az === "giu") [lista[i + 1], lista[i]] = [lista[i], lista[i + 1]];
      disegna();
    };
    $("#agg").onclick = () => { lista.push({ valore: "", descrizione: "", proposte: "" }); disegna(); const ultimi = document.querySelectorAll(".valore input"); ultimi[ultimi.length - 1].focus(); };
    $("#salva").onclick = () => conAttesa($("#salva"), async () => { await api("valori", { valori: lista }); await ricarica(); lista = DATI.valori.map(x => ({ ...x })); avviso("Valori pubblicati"); disegna(); });
  };
  disegna();
};

/* ================= UTENTI ================= */
SEZIONI.utenti = async () => {
  C().innerHTML = `<div class="testata"><h2>Utenti</h2></div><p class="vuoto"><span class="carica"></span></p>`;
  let utenti;
  try { utenti = (await api("utenti/elenco")).utenti; } catch (e) { return avviso(e.message, true); }
  C().innerHTML = `
    <div class="testata"><h2>Utenti</h2></div>
    <div id="pw"></div>
    <div class="elenco">${utenti.map(u => `<div class="voce" style="cursor:default"><span class="t" style="flex:1"><b>${esc(u.nome)}</b><small>${esc(u.utente)} · ${u.ruolo === "admin" ? "amministratore" : "collaboratore"}</small></span>
      ${u.id === IO.id ? "<small>sei tu</small>" : `<button class="btn piccolo" data-np="${esc(u.id)}">Nuova password</button><button class="btn piccolo danger" data-el="${esc(u.id)}" data-nome="${esc(u.nome)}">Elimina</button>`}</div>`).join("")}</div>
    <form class="scheda gruppo" id="nu" style="margin-top:18px" autocomplete="off"><h3>Aggiungi un collaboratore</h3>
      <div class="riga"><label class="campo">Nome e cognome<input type="text" name="nome" required></label><label class="campo">Nome utente <small>Per entrare, es. mario.rossi</small><input type="text" name="utente" autocapitalize="none" required></label></div>
      <label class="campo">Ruolo<select name="ruolo"><option value="collaboratore">Collaboratore: pubblica notizie, atti, testi e valori</option><option value="admin">Amministratore: in più gestisce gli utenti</option></select></label>
      <div><button class="btn main" type="submit">Crea accesso</button></div>
    </form>`;
  const mostraPw = (utente, password) => { $("#pw").innerHTML = `<div class="password-nuova" style="margin-bottom:14px">Dai queste credenziali alla persona (le vedi solo ora):<br>Indirizzo: <b>${esc(location.origin)}/admin</b><br>Nome utente: <b>${esc(utente)}</b><br>Password: <code>${esc(password)}</code><br><small>Dopo il primo accesso potrà cambiarla da "Il mio account".</small></div>`; window.scrollTo(0, 0); };
  $("#nu").onsubmit = e => { e.preventDefault(); const f = e.target; conAttesa(f.querySelector("button"), async () => { const r = await api("utenti/nuovo", { nome: f.nome.value, utente: f.utente.value, ruolo: f.ruolo.value }); await SEZIONI.utenti(); mostraPw(r.utente, r.password); }); };
  C().querySelector(".elenco").onclick = e => {
    const np = e.target.closest("[data-np]"), el = e.target.closest("[data-el]");
    if (np && confirm("Creare una nuova password? Quella vecchia smette di funzionare.")) conAttesa(np, async () => { const r = await api("utenti/nuova-password", { id: np.dataset.np }); mostraPw(r.utente, r.password); });
    if (el && confirm("Togliere l'accesso a " + el.dataset.nome + "?")) conAttesa(el, async () => { await api("utenti/elimina", { id: el.dataset.el }); avviso("Accesso tolto"); SEZIONI.utenti(); });
  };
};


/* ================= STATISTICHE ================= */
let periodoStat = 30;
const NOMI_CANALI = { wa: "WhatsApp", fb: "Facebook", tg: "Telegram", x: "X", copia: "Link copiato", nativo: "Menu del telefono" };
const numero = n => new Intl.NumberFormat("it-IT").format(n || 0);
function classifica(righe, vuoto) {
  if (!righe.length) return `<p class="nota-stat">${vuoto}</p>`;
  const max = Math.max(...righe.map(r => r[1]));
  return `<div class="classifica">${righe.map(([nome, n, extra]) => `<div class="r"><span class="nome" title="${esc(nome)}">${esc(nome)}</span><span class="num">${numero(n)}${extra ? ` <small>${extra}</small>` : ""}</span><span class="pista"><i style="width:${Math.max(2, Math.round(n / max * 100))}%"></i></span></div>`).join("")}</div>`;
}
function graficoVisite(serie, W) {
  W = Math.max(280, Math.round(W || 640)); const H = 220, sx = 34, dx = 6, sopra = 10, sotto = 24;
  const max = Math.max(4, ...serie.map(s => s.visite));
  const passo = Math.pow(10, Math.floor(Math.log10(max))); const top = Math.ceil(max / passo) * passo;
  const righe = [0, top / 2, top];
  const lw = (W - sx - dx) / serie.length, bw = Math.max(2, lw - 2);
  const y = v => sopra + (H - sopra - sotto) * (1 - v / top);
  const ogni = Math.ceil(serie.length / Math.max(3, Math.floor(W / 90)));
  const etichetta = g => { const [, m, d] = g.split("-"); return `${+d}/${+m}`; };
  return `<div class="grafico" id="grafico"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Visite al giorno negli ultimi ${serie.length} giorni">
    ${righe.map(v => `<line class="griglia" x1="${sx}" x2="${W - dx}" y1="${y(v)}" y2="${y(v)}"/><text class="asse" x="${sx - 6}" y="${y(v) + 4}" text-anchor="end">${numero(v)}</text>`).join("")}
    ${serie.map((s, i) => { const x = sx + i * lw + 1, h = (H - sopra - sotto) - (y(s.visite) - sopra), r = Math.min(4, bw / 2, h);
      const bar = h > 0 ? `<path class="barra" data-i="${i}" d="M${x},${H - sotto} V${H - sotto - h + r} Q${x},${H - sotto - h} ${x + r},${H - sotto - h} H${x + bw - r} Q${x + bw},${H - sotto - h} ${x + bw},${H - sotto - h + r} V${H - sotto} Z"/>` : "";
      return `<rect class="zona" data-i="${i}" x="${sx + i * lw}" y="${sopra}" width="${lw}" height="${H - sopra}"/>${bar}${(serie.length - 1 - i) % ogni === 0 ? `<text class="asse" x="${x + bw / 2}" y="${H - 6}" text-anchor="middle">${etichetta(s.giorno)}</text>` : ""}`; }).join("")}
    <line class="base" x1="${sx}" x2="${W - dx}" y1="${H - sotto}" y2="${H - sotto}"/>
  </svg><div class="suggerimento" id="sugg" hidden></div></div>`;
}
SEZIONI.statistiche = async () => {
  C().innerHTML = `<div class="testata"><h2>Statistiche</h2><div class="periodo" role="group" aria-label="Periodo">${[7, 30, 90].map(g => `<button type="button" data-g="${g}" aria-pressed="${g === periodoStat}">${g} giorni</button>`).join("")}</div></div><p class="vuoto"><span class="carica"></span></p>`;
  C().querySelector(".periodo").onclick = e => { const b = e.target.closest("[data-g]"); if (b) { periodoStat = +b.dataset.g; SEZIONI.statistiche(); } };
  let d; try { d = await api("statistiche?giorni=" + periodoStat); } catch (e) { return avviso(e.message, true); }
  if (scheda !== "statistiche") return;
  const t = d.totali, nessuno = !t.visite && !t.letture;
  C().innerHTML = `<div class="testata"><h2>Statistiche</h2><div class="periodo" role="group" aria-label="Periodo">${[7, 30, 90].map(g => `<button type="button" data-g="${g}" aria-pressed="${g === periodoStat}">${g} giorni</button>`).join("")}</div></div>
    ${nessuno ? `<div class="avviso" style="background:var(--soft);color:var(--ink)"><p>Ancora nessun dato in questo periodo. Le statistiche si raccolgono da quando è attiva questa funzione: i primi numeri compaiono con le prime visite.</p></div>` : ""}
    <div class="tessere">
      <div class="tessera"><b>${numero(t.visite)}</b><span>Visite</span></div>
      <div class="tessera"><b>${numero(t.unici)}</b><span>Visitatori</span></div>
      <div class="tessera"><b>${numero(t.letture)}</b><span>Notizie lette</span></div>
      <div class="tessera"><b>${numero(t.condivisioni)}</b><span>Condivisioni</span></div>
      <div class="tessera"><b>${numero(t.newsletter)}</b><span>Iscritti newsletter</span></div>
      <div class="tessera"><b>${numero(t.messaggi)}</b><span>Messaggi ricevuti</span></div>
    </div>
    <div class="riquadro-stat"><h3>Visite al giorno</h3><p class="sotto">Ultimi ${d.giorni} giorni · passa il dito o il mouse su una barra per i dettagli</p>
      <div id="posto-grafico"></div>
      <details class="tabella"><summary>Vedi come tabella</summary><table><thead><tr><th>Giorno</th><th>Visite</th><th>Visitatori</th></tr></thead><tbody>${[...d.serie].reverse().map(s => `<tr><td>${dataBella(s.giorno)}</td><td>${numero(s.visite)}</td><td>${numero(s.unici)}</td></tr>`).join("")}</tbody></table></details>
    </div>
    <div class="riquadro-stat"><h3>Notizie più lette</h3><p class="sotto">Letture nel periodo · tra parentesi le condivisioni</p>
      ${classifica(d.notizie.map(n => [n.titolo, n.letture, n.condivisioni ? `(${numero(n.condivisioni)} condiv.)` : ""]), "Nessuna notizia letta nel periodo.")}</div>
    <div class="colonne-stat">
      <div class="riquadro-stat"><h3>Da dove arrivano</h3><p class="sotto">Visite per provenienza</p>${classifica(d.provenienza, "Nessun dato.")}</div>
      <div class="riquadro-stat"><h3>Come condividono</h3><p class="sotto">Condivisioni per canale</p>${classifica(d.canali.map(([c, n]) => [NOMI_CANALI[c] || c, n]), "Nessuna condivisione nel periodo.")}</div>
      <div class="riquadro-stat"><h3>Dispositivi</h3><p class="sotto">Visite da telefono o computer</p>${classifica(d.dispositivi, "Nessun dato.")}</div>
    </div>
    <p class="nota-stat">Statistiche anonime e senza cookie. Chi torna in giorni diversi conta una volta per ogni giorno; le visite dei programmi automatici e di chi usa il pannello da questo dispositivo non sono contate. Aggiornate ogni 15 minuti circa.</p>`;
  C().querySelector(".periodo").onclick = e => { const b = e.target.closest("[data-g]"); if (b) { periodoStat = +b.dataset.g; SEZIONI.statistiche(); } };
  /* il grafico si disegna alla larghezza vera dello schermo (testi non deformati) */
  const posto = $("#posto-grafico");
  const disegnaGrafico = () => { posto.innerHTML = graficoVisite(d.serie, posto.clientWidth); collega(); };
  let rid; window.onresize = () => { clearTimeout(rid); rid = setTimeout(() => { if (scheda === "statistiche" && document.body.contains(posto)) disegnaGrafico(); }, 150); };
  disegnaGrafico();
  function collega() {
  /* suggerimento sulle barre */
  const g = $("#grafico"), sug = $("#sugg");
  const mostra = el => {
    const i = +el.dataset.i, s = d.serie[i]; if (!s) return;
    g.querySelectorAll(".barra.attiva").forEach(b => b.classList.remove("attiva"));
    const b = g.querySelector(`.barra[data-i="${i}"]`); if (b) b.classList.add("attiva");
    const r = el.getBoundingClientRect(), rg = g.getBoundingClientRect();
    sug.innerHTML = `${dataBella(s.giorno)}<br><b>${numero(s.visite)}</b> visite · <b>${numero(s.unici)}</b> visitatori`;
    sug.hidden = false;
    const x = Math.min(Math.max(r.left - rg.left + r.width / 2, 80), rg.width - 80);
    sug.style.left = x + "px"; sug.style.top = (b ? b.getBoundingClientRect().top - rg.top : rg.height - 30) + "px";
  };
  g.addEventListener("pointermove", e => { const z = e.target.closest(".zona, .barra"); if (z) mostra(z); });
  g.addEventListener("pointerleave", () => { sug.hidden = true; g.querySelectorAll(".barra.attiva").forEach(b => b.classList.remove("attiva")); });
  }
};

/* ================= REGISTRO ================= */
SEZIONI.registro = () => {
  const r = DATI.registro || [];
  C().innerHTML = `<div class="testata"><h2>Registro delle modifiche</h2></div>
    <div class="scheda registro">${r.length ? `<ul>${r.map(x => `<li>${esc(x.cosa)}<small>${esc(x.chi)} · ${new Date(x.quando).toLocaleString("it-IT", { dateStyle: "medium", timeStyle: "short" })}</small></li>`).join("")}</ul>` : `<p class="vuoto">Ancora nessuna modifica.</p>`}</div>`;
};

/* ================= ACCOUNT ================= */
SEZIONI.account = () => {
  C().innerHTML = `<div class="testata"><h2>Il mio account</h2></div>
    <form class="scheda gruppo" id="cp" autocomplete="off"><h3>Cambia password</h3>
      <label class="campo">Password attuale<input type="password" name="vecchia" autocomplete="current-password" required></label>
      <label class="campo">Nuova password <small>Almeno 10 caratteri.</small><input type="password" name="nuova" autocomplete="new-password" minlength="10" required></label>
      <div><button class="btn main" type="submit">Cambia password</button></div>
    </form>
    ${IO.ruolo === "admin" ? `<div class="scheda gruppo" id="drive" style="margin-top:18px"><h3>Google Drive per i file degli atti</h3><p class="vuoto" style="padding:8px;text-align:left"><span class="carica"></span></p></div>` : ""}
    <div style="margin-top:18px"><button class="btn danger" id="esci">Esci dal pannello</button></div>`;
  $("#cp").onsubmit = e => { e.preventDefault(); const f = e.target; conAttesa(f.querySelector("button"), async () => { await api("password", { vecchia: f.vecchia.value, nuova: f.nuova.value }); f.reset(); avviso("Password cambiata"); }); };
  $("#esci").onclick = async () => { await api("esci", {}).catch(() => {}); IO = null; mostraLogin(); };
  if (IO.ruolo === "admin") disegnaDrive();
};
async function disegnaDrive() {
  const box = $("#drive"); if (!box) return;
  let cfg; try { cfg = await api("drive"); } catch (e) { box.innerHTML = `<h3>Google Drive per i file degli atti</h3><p>${esc(e.message)}</p>`; return; }
  const codice = SCRIPT_DRIVE.replace("@@SEGRETO@@", cfg.segreto);
  box.innerHTML = `<h3>Google Drive per i file degli atti</h3>
    <p style="margin:0">${cfg.url ? `<b style="color:var(--ok)">Collegato.</b> I file caricati dagli atti vanno nella cartella «Atti consiliari - sito» del Drive collegato.` : `<b>Non ancora collegato.</b> Si fa una volta sola, in circa 5 minuti, dal computer.`}</p>
    <details ${cfg.url ? "" : "open"}><summary style="cursor:pointer;font-weight:700;color:var(--accent)">${cfg.url ? "Rifai il collegamento" : "Come collegarlo"}</summary>
      <ol style="padding-left:20px;line-height:1.6">
        <li>Apri <a href="https://script.google.com/home/projects/create" target="_blank" rel="noopener">script.google.com</a> con l'account Google dove vuoi salvare gli atti (per esempio <b>oleg.bartolini.reggello@gmail.com</b>).</li>
        <li>Cancella tutto quello che c'è nella pagina e incolla il codice qui sotto (pulsante «Copia il codice»). Premi l'icona del dischetto per salvare.</li>
        <li>In alto a destra: <b>Esegui il deployment → Nuovo deployment</b>. Come tipo scegli <b>App web</b>. «Esegui come»: <b>Me</b>. «Chi ha accesso»: <b>Chiunque</b>. Premi <b>Esegui il deployment</b>.</li>
        <li>Google chiede di autorizzare l'accesso al Drive: scegli il tuo account; se compare «Google non ha verificato questa app», premi <b>Avanzate → Vai al progetto</b> e poi <b>Consenti</b>. Lo script è tuo e scrive solo sul tuo Drive.</li>
        <li>Copia l'<b>URL dell'app web</b> (finisce con <code>/exec</code>), incollalo qui sotto e premi <b>Salva e prova</b>.</li>
      </ol>
      <textarea readonly rows="6" style="font-family:ui-monospace,Menlo,monospace;font-size:12px" id="codice-drive">${esc(codice)}</textarea>
      <div class="strumenti" style="margin-top:8px"><button type="button" class="btn piccolo" id="copia-drive">Copia il codice</button></div>
    </details>
    <label class="campo">URL dell'app web<input type="url" id="url-drive" value="${esc(cfg.url)}" placeholder="https://script.google.com/macros/s/…/exec"></label>
    <div><button type="button" class="btn main" id="salva-drive">Salva e prova</button></div>
    <p id="esito-drive" style="margin:0"></p>`;
  $("#copia-drive").onclick = () => { const t = $("#codice-drive"); t.select(); (navigator.clipboard ? navigator.clipboard.writeText(t.value) : Promise.reject()).then(() => avviso("Codice copiato")).catch(() => { document.execCommand("copy"); avviso("Codice copiato"); }); };
  $("#salva-drive").onclick = () => conAttesa($("#salva-drive"), async () => {
    await api("drive/collega", { url: $("#url-drive").value.trim() });
    if (!$("#url-drive").value.trim()) { $("#esito-drive").textContent = "Collegamento tolto."; return; }
    try { const r = await mandaAlloScript({ prova: true }); $("#esito-drive").innerHTML = `<b style="color:var(--ok)">Funziona.</b> I file andranno sul Drive di ${esc(r.account || "questo account")}.`; }
    catch (e) { $("#esito-drive").innerHTML = `<b style="color:var(--danger)">Non funziona ancora:</b> ${esc(e.message)}`; throw e; }
  });
}

avvia();
