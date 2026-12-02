/* ==========================================================================
   giornale.js — Giornale di Cantiere in formato A4, identico al modello
   cartaceo Molinaro ("20. Modello Giornale di Cantiere").
   - anteprima a schermo
   - "Scarica PDF" (html2pdf, caricato solo quando serve)
   - "Stampa" (dialogo di stampa del browser → anche "Salva come PDF")
   ========================================================================== */

import { esc, toast } from './ui.js';

const RIGHE_MIN = { dipendenti: 7, mezzi: 11 };   // come il modello: elenco + righe vuote
const RIGHE_VUOTE = 2;

const HTML2PDF = 'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js';

/* ------------------------------------------------------------ utilità ---- */

const chiave = (s) => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');

function dataGiornale(iso) {
  const [a, m, g] = String(iso || '').split('-');
  return g && m && a ? `${g} / ${m} / ${a}` : '____ / ____ / ________';
}

/** Elenco righe: tutte le voci dell'anagrafica (ordine del modello) con X sulle scelte,
 *  più eventuali voci del report non più in anagrafica, più le righe vuote. */
function righe(anagrafica, scelti, minimo) {
  const scel = scelti || [];
  const preso = (v) => scel.some((s) => (s.id && s.id === v.id) || chiave(s.nome) === chiave(v.nome));
  const out = (anagrafica || []).map((v) => ({ nome: v.nome, x: preso(v) }));
  scel.forEach((s) => {
    if (!out.some((r) => chiave(r.nome) === chiave(s.nome))) out.push({ nome: s.nome, x: true });
  });
  const totale = Math.max(out.length + RIGHE_VUOTE, minimo);
  while (out.length < totale) out.push({ nome: '', x: false });
  return out;
}

function puntiElenco(testo) {
  const voci = String(testo || '').split(/\r?\n/)
    .map((r) => r.replace(/^\s*[-•*·]\s*/, '').trim()).filter(Boolean);
  if (!voci.length) return '';
  return `<ul>${voci.map((v) => `<li>${esc(v)}</li>`).join('')}</ul>`;
}

const testoLibero = (t) => t ? `<div class="gdc-libero">${esc(t)}</div>` : '';

/* ------------------------------------------------------------- foglio ---- */

/**
 * @param {object} r  report ({data, cantiereNome, cantiereLuogo, spese, materiali, descrizione, dipendenti, mezzi, firma})
 * @param {object} anag {dipendenti, mezzi} dell'anagrafica attuale
 */
export function htmlGiornale(r, anag = {}) {
  const dip = righe(anag.dipendenti, r.dipendenti, RIGHE_MIN.dipendenti);
  const mez = righe(anag.mezzi, r.mezzi, RIGHE_MIN.mezzi);
  const riga = (v) => `<tr><td class="gdc-nome">${esc(v.nome)}</td><td class="gdc-check">${v.x ? 'X' : ''}</td>`;

  const blocco = (titoloSx, titoloDx, elenco, contenutoDx) => `
    <table class="gdc-tab">
      <colgroup><col style="width:31.2%"><col style="width:4.4%"><col></colgroup>
      <tr><th colspan="2" class="gdc-h gdc-h-sx">${titoloSx}</th><th class="gdc-h">${titoloDx}</th></tr>
      ${elenco.map((v, i) => riga(v) + (i === 0 ? `<td class="gdc-dx" rowspan="${elenco.length}">${contenutoDx}</td>` : '') + '</tr>').join('')}
    </table>`;

  const cantiere = [r.cantiereNome, r.cantiereLuogo]
    .filter((x, i, a) => x && a.findIndex((y) => chiave(y) === chiave(x)) === i).join(' — ');

  const firma = r.firma?.img
    ? `<img class="gdc-firma-img" src="${esc(r.firma.img)}" alt="Firma${r.firma.nome ? ' ' + esc(r.firma.nome) : ''}">` : '';

  return `
  <div class="gdc-foglio">
    <div class="gdc-testata">
      <img class="gdc-logo" src="assets/logo-giornale.jpg" alt="Molinaro">
      <div class="gdc-claim">
        <div class="gdc-claim-1">BUILDINGS &amp; MANAGEMENT &nbsp;|&nbsp; LIGHTING &amp; ENERGY</div>
        <div class="gdc-claim-2">ESCo – Energy Service Company certificata UNI CEI 11352</div>
        <div class="gdc-claim-3">Smart Cities of the Future</div>
      </div>
    </div>
    <div class="gdc-linea"></div>

    <div class="gdc-corpo">
      <div class="gdc-titolo">GIORNALE DI CANTIERE</div>
      <div class="gdc-cantiere"><b>CANTIERE :</b>&nbsp; <b>${esc(cantiere)}</b></div>
      <div class="gdc-data"><b>DATA:</b>&nbsp; ${esc(dataGiornale(r.data))}</div>
      ${blocco('DIPENDENTI', 'SPESE DI CANTIERE', dip, testoLibero(r.spese))}
      ${blocco('AUTOMEZZO', 'MATERIALI DEPOSITO IMPRESA', mez, testoLibero(r.materiali))}
      <div class="gdc-h gdc-h-full">DESCRIZIONE LAVORAZIONI GIORNALIERE</div>
      <div class="gdc-descr">${puntiElenco(r.descrizione)}</div>
      <div class="gdc-h gdc-h-full gdc-h-firma">FIRMA ADDETTO MOLINARO S.R.L.</div>
      <div class="gdc-firma">${firma}</div>
    </div>

    <div class="gdc-piede">
      <div class="gdc-piede-linea"></div>
      MOLINARO S.r.l. &nbsp;|&nbsp; Via Vitulanese, snc – 82016 Montesarchio (BN) &nbsp;|&nbsp; Tel. 0824 847369 – Fax 0824 837975<br>
      Iscr. CCIAA di Benevento n. 57557 – Partita IVA 00610790628 &nbsp;|&nbsp; www.molinaroservizi.it – info@molinaroservizi.it
    </div>
  </div>`;
}

export function nomeFileGiornale(r) {
  const [, m, g] = String(r.data || '').split('-');
  const nome = String(r.cantiereNome || 'Cantiere').replace(/[\\/:*?"<>|]+/g, ' ').trim();
  return `Giornale di Cantiere ${g || ''}-${m || ''} ${nome}.pdf`.replace(/\s+/g, ' ');
}

/* ------------------------------------------------------ PDF / stampa ----- */

let libPromessa = null;
function caricaHtml2pdf() {
  if (window.html2pdf) return Promise.resolve(window.html2pdf);
  if (!libPromessa) {
    libPromessa = new Promise((ok, ko) => {
      const s = document.createElement('script');
      s.src = HTML2PDF;
      s.onload = () => ok(window.html2pdf);
      s.onerror = () => { libPromessa = null; ko(new Error('Libreria PDF non raggiungibile')); };
      document.head.appendChild(s);
    });
  }
  return libPromessa;
}

async function immaginiPronte(cont) {
  await Promise.all([...cont.querySelectorAll('img')].map((img) =>
    img.complete ? null : new Promise((ok) => { img.onload = img.onerror = ok; })));
}

/** Contenitore a grandezza reale (210mm) fuori dallo schermo, usato da stampa e PDF. */
function montaReale(html) {
  let cont = document.getElementById('gdc-stampa');
  if (!cont) {
    cont = document.createElement('div');
    cont.id = 'gdc-stampa';
    document.body.appendChild(cont);
  }
  cont.innerHTML = html;
  return cont;
}

export async function scaricaPDF(r, anag) {
  const lib = await caricaHtml2pdf();
  const cont = montaReale(htmlGiornale(r, anag));
  cont.classList.add('gdc-cattura');
  try {
    await immaginiPronte(cont);
    await lib().set({
      margin: 0,
      filename: nomeFileGiornale(r),
      image: { type: 'jpeg', quality: 0.95 },
      html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff', scrollY: 0 },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
      pagebreak: { mode: ['css'] }
    }).from(cont.firstElementChild).save();
  } finally {
    cont.classList.remove('gdc-cattura');
    cont.innerHTML = '';
  }
}

export async function stampa(r, anag) {
  const cont = montaReale(htmlGiornale(r, anag));
  await immaginiPronte(cont);
  const titolo = document.title;
  document.title = nomeFileGiornale(r).replace(/\.pdf$/, '');   // nome proposto da "Salva come PDF"
  document.body.classList.add('gdc-in-stampa');
  const fine = () => {
    document.body.classList.remove('gdc-in-stampa');
    document.title = titolo;
    cont.innerHTML = '';
    window.removeEventListener('afterprint', fine);
  };
  window.addEventListener('afterprint', fine);
  setTimeout(() => window.print(), 50);
}

/* ----------------------------------------------------------- anteprima --- */

export function anteprima(r, anag) {
  const back = document.createElement('div');
  back.className = 'gdc-anteprima';
  back.innerHTML = `
    <div class="gdc-barra">
      <button class="btn btn-green btn-sm" data-a="pdf">Scarica PDF</button>
      <button class="btn btn-soft btn-sm" data-a="stampa">Stampa</button>
      <span style="flex:1"></span>
      <button class="modal-close" data-a="chiudi" aria-label="Chiudi">&times;</button>
    </div>
    <div class="gdc-scorri"><div class="gdc-scala">${htmlGiornale(r, anag)}</div></div>`;
  document.body.appendChild(back);
  document.body.style.overflow = 'hidden';

  const scala = back.querySelector('.gdc-scala');
  const adatta = () => {
    const largh = back.querySelector('.gdc-scorri').clientWidth - 24;
    const foglio = scala.firstElementChild;
    const k = Math.min(1, largh / foglio.offsetWidth);
    scala.style.transform = `scale(${k})`;
    scala.style.height = `${foglio.offsetHeight * k}px`;
    scala.style.width = `${foglio.offsetWidth * k}px`;
  };
  adatta();
  window.addEventListener('resize', adatta);

  const chiudi = () => { window.removeEventListener('resize', adatta); back.remove(); document.body.style.overflow = ''; };
  back.querySelector('[data-a="chiudi"]').addEventListener('click', chiudi);
  back.querySelector('[data-a="stampa"]').addEventListener('click', () => stampa(r, anag));
  const btnPdf = back.querySelector('[data-a="pdf"]');
  btnPdf.addEventListener('click', async () => {
    btnPdf.disabled = true; btnPdf.textContent = 'Preparo il PDF…';
    try { await scaricaPDF(r, anag); toast('PDF scaricato.'); }
    catch (e) {
      console.error(e);
      toast('PDF non generato (serve la rete la prima volta). Uso la stampa: scegli «Salva come PDF».', 'warn', 6000);
      stampa(r, anag);
    } finally { btnPdf.disabled = false; btnPdf.textContent = 'Scarica PDF'; }
  });
}
