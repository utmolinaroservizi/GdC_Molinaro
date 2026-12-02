/* ==========================================================================
   store.js — Accesso ai dati Firestore (progetto Cantieri, autonomo)
   ========================================================================== */

import {
  collection, doc, addDoc, getDoc, getDocs, setDoc, updateDoc, deleteDoc,
  query, where, orderBy, limit, serverTimestamp
} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js';

import { db, COL } from './firebase.js';

const ord = (a, b) => (a || '').localeCompare(b || '', 'it', { sensitivity: 'base' });

/* ============================================================ ANAGRAFICHE == */
/* cantieri, dipendenti e mezzi: gestiti dal responsabile in questo progetto */

async function elenco(nomeCol, mappaSub) {
  const snap = await getDocs(collection(db, nomeCol));
  return snap.docs
    .map((d) => {
      const dati = d.data();
      return {
        id: d.id,
        nome: (dati.nome || '').trim() || '(senza nome)',
        sub: mappaSub ? mappaSub(dati) : '',
        attivo: dati.attivo !== false,
        ordine: Number.isFinite(dati.ordine) ? dati.ordine : null,
        raw: dati
      };
    })
    .filter((x) => x.attivo)
    // prima chi ha un ordine (es. l'ordine del modello cartaceo), poi alfabetico
    .sort((a, b) => {
      if (a.ordine !== null && b.ordine !== null) return a.ordine - b.ordine;
      if (a.ordine !== null) return -1;
      if (b.ordine !== null) return 1;
      return ord(a.nome, b.nome);
    });
}

/** Indirizzo completo del cantiere, come compare sul giornale cartaceo. */
export function luogoCantiere(d = {}) {
  return [d.indirizzo, d.comune].map((x) => (x || '').trim()).filter(Boolean).join(', ');
}

export const getCantieri   = () => elenco(COL.cantieri,   (d) => luogoCantiere(d) || d.committente || '');
export const getDipendenti = () => elenco(COL.dipendenti, (d) => d.mansione || d.ruolo || '');
export const getMezzi      = () => elenco(COL.mezzi,      (d) => d.targa || d.tipo || '');

export async function getAnagrafiche() {
  const [cantieri, dipendenti, mezzi] = await Promise.all([getCantieri(), getDipendenti(), getMezzi()]);
  return { cantieri, dipendenti, mezzi };
}

/* L'id è generato subito (anche offline): la promessa porta con sé `.id`. */
export function creaVoce(tipo, dati) {
  const ref = doc(collection(db, COL[tipo]));
  const scrittura = setDoc(ref, { ...dati, attivo: true, creatoIl: serverTimestamp() });
  scrittura.id = ref.id;
  return scrittura;
}
export function aggiornaVoce(tipo, id, dati) {
  return updateDoc(doc(db, COL[tipo], id), dati);
}
/* "Elimina" = disattiva: lo storico dei report che citano la voce resta leggibile */
export function disattivaVoce(tipo, id) {
  return updateDoc(doc(db, COL[tipo], id), { attivo: false });
}

/* ================================================================ REPORT === */

export async function creaReport(dati, autore) {
  return addDoc(collection(db, COL.report), {
    data:         dati.data,
    cantiereId:   dati.cantiereId,
    cantiereNome: dati.cantiereNome || '',
    cantiereLuogo: dati.cantiereLuogo || '',
    spese:        (dati.spese || '').trim(),
    materiali:    (dati.materiali || '').trim(),
    descrizione:  (dati.descrizione || '').trim(),
    dipendenti:   (dati.dipendenti || []).map(({ id, nome }) => ({ id, nome })),
    mezzi:        (dati.mezzi || []).map(({ id, nome }) => ({ id, nome })),
    firma:        dati.firma || null,
    creatoDa:     autore.uid,
    creatoDaNome: autore.nome,
    creatoIl:     serverTimestamp(),
    modificatoIl: serverTimestamp(),
    stato:        'inviato'
  });
}

export function aggiornaReport(id, modifiche) {
  return updateDoc(doc(db, COL.report, id), { ...modifiche, modificatoIl: serverTimestamp() });
}

export async function getReport(id) {
  const snap = await getDoc(doc(db, COL.report, id));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

export const eliminaReport = (id) => deleteDoc(doc(db, COL.report, id));
export const approvaReport = (id) => aggiornaReport(id, { stato: 'approvato' });
export const riapriReport  = (id) => aggiornaReport(id, { stato: 'inviato' });

export async function getMieiReport(uid, quanti = 80) {
  const snap = await getDocs(query(
    collection(db, COL.report),
    where('creatoDa', '==', uid),
    orderBy('data', 'desc'),
    limit(quanti)
  ));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function getReportFiltrati({ cantiereId, dal, al, stato, quanti = 400 } = {}) {
  const vincoli = [collection(db, COL.report)];
  if (cantiereId) vincoli.push(where('cantiereId', '==', cantiereId));
  vincoli.push(orderBy('data', 'desc'), limit(quanti));

  const snap = await getDocs(query(...vincoli));
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((r) => {
      if (dal && r.data < dal) return false;
      if (al && r.data > al) return false;
      if (stato && r.stato !== stato) return false;
      return true;
    });
}

/* ================================================================= FIRME === */
/* Una firma per dipendente (immagine PNG trasparente in data URL), più le
   firme già presenti nella cartella assets/firme. Nel report viene salvata
   una copia della firma usata, così il giornale resta identico nel tempo. */

export const FIRME_PREDEFINITE = [
  { id: 'cartella-firma-1', nome: 'Firma presente nella cartella', img: 'assets/firme/firma-1.png' }
];

export async function getFirme() {
  const snap = await getDocs(collection(db, COL.firme));
  const mappa = {};
  snap.docs.forEach((d) => { mappa[d.id] = { id: d.id, ...d.data() }; });
  return mappa;
}

export function salvaFirma(dipId, nome, img) {
  return setDoc(doc(db, COL.firme, dipId), { dipendenteId: dipId, nome, img, aggiornatoIl: serverTimestamp() });
}

export const eliminaFirma = (dipId) => deleteDoc(doc(db, COL.firme, dipId));

/* ===================================================== ELENCHI DEL MODELLO = */
/* Le righe prestampate del modello cartaceo "Giornale di Cantiere". */

export const MODELLO = {
  dipendenti: ['LAMA PELLEGRINO', 'IZZO GIUSEPPE', 'PISCITELLI ANTONIO', 'BARBATO MARIO', 'BARBATO ANTONIO'],
  mezzi: ['MITSUBISHI FUSO', 'PEUGEOT PARTNER', 'FIAT PANDA', 'MERCEDES ATEGO', 'DAILY PALFINGER',
          'DAILY 60C15', 'EUROCARGO 180E28', 'TOYOTA HILUX', 'PEUGEOT BIPPER']
};

/** Aggiunge le voci del modello che mancano e ne fissa l'ordine. Ritorna quante ne ha create. */
export async function importaElencoModello(tipo) {
  const nomi = MODELLO[tipo];
  const snap = await getDocs(collection(db, COL[tipo]));
  const esistenti = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const chiave = (s) => (s || '').trim().toLowerCase().replace(/\s+/g, ' ');
  let creati = 0;
  for (let i = 0; i < nomi.length; i++) {
    const gia = esistenti.find((e) => chiave(e.nome) === chiave(nomi[i]));
    if (gia) await updateDoc(doc(db, COL[tipo], gia.id), { ordine: i + 1, attivo: true });
    else { await addDoc(collection(db, COL[tipo]), { nome: nomi[i], ordine: i + 1, attivo: true, creatoIl: serverTimestamp() }); creati++; }
  }
  return creati;
}

/* ============================================================ QUALIFICHE === */

export async function getQualifiche(dipId) {
  const snap = await getDoc(doc(db, COL.qualifiche, dipId));
  return snap.exists() ? { id: snap.id, ...snap.data() } : { id: dipId, dipendenteId: dipId, nome: '', voci: [] };
}

export async function getTutteLeQualifiche() {
  const snap = await getDocs(collection(db, COL.qualifiche));
  const mappa = {};
  snap.docs.forEach((d) => { mappa[d.id] = { id: d.id, ...d.data() }; });
  return mappa;
}

export function salvaQualifiche(dipId, nome, voci) {
  return setDoc(doc(db, COL.qualifiche, dipId), { dipendenteId: dipId, nome, voci, aggiornatoIl: serverTimestamp() }, { merge: true });
}

export async function aggiungiQualifica(dipId, nome, voce, autore) {
  const att = await getQualifiche(dipId);
  const voci = [...(att.voci || []), {
    testo: voce.testo.trim(),
    note: (voce.note || '').trim(),
    assegnataDa: autore?.nome || '',
    assegnataIl: new Date().toISOString()
  }];
  await salvaQualifiche(dipId, nome, voci);
  return voci;
}

export async function rimuoviQualifica(dipId, nome, indice) {
  const att = await getQualifiche(dipId);
  const voci = (att.voci || []).filter((_, i) => i !== indice);
  await salvaQualifiche(dipId, nome, voci);
  return voci;
}

export async function getCatalogo() {
  const snap = await getDocs(collection(db, COL.catalogo));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => ord(a.testo, b.testo));
}

export async function aggiungiAlCatalogo(testo) {
  const pulito = (testo || '').trim();
  if (!pulito) return null;
  const cat = await getCatalogo();
  const gia = cat.find((v) => (v.testo || '').toLowerCase() === pulito.toLowerCase());
  if (gia) return gia.id;
  const ref = await addDoc(collection(db, COL.catalogo), { testo: pulito, creatoIl: serverTimestamp() });
  return ref.id;
}

/* ================================================================ UTENTI === */

export async function getUtenti() {
  const snap = await getDocs(collection(db, COL.utenti));
  return snap.docs.map((d) => ({ uid: d.id, ...d.data() })).sort((a, b) => ord(a.nome, b.nome));
}
export const aggiornaUtente = (uid, m) => updateDoc(doc(db, COL.utenti, uid), m);

/* ============================================================ STATISTICHE == */

export function calcolaStatistiche(report) {
  const perCantiere = {}, perDip = {}, perMezzo = {}, giornate = new Set();

  report.forEach((r) => {
    giornate.add(r.data);
    const c = r.cantiereNome || r.cantiereId || 'Senza cantiere';
    perCantiere[c] = (perCantiere[c] || 0) + 1;
    (r.dipendenti || []).forEach(({ nome }) => { if (nome) perDip[nome] = (perDip[nome] || 0) + 1; });
    (r.mezzi || []).forEach(({ nome }) => { if (nome) perMezzo[nome] = (perMezzo[nome] || 0) + 1; });
  });

  const classifica = (m) => Object.entries(m).map(([nome, conto]) => ({ nome, conto })).sort((a, b) => b.conto - a.conto);

  return {
    totale: report.length,
    giornate: giornate.size,
    daApprovare: report.filter((r) => r.stato !== 'approvato').length,
    cantieriAttivi: Object.keys(perCantiere).length,
    perCantiere: classifica(perCantiere),
    perDipendente: classifica(perDip),
    perMezzo: classifica(perMezzo)
  };
}

/* ================================================================= CSV ==== */

export function reportInCSV(report) {
  const cols = ['Data', 'Cantiere', 'Compilato da', 'Dipendenti', 'Mezzi', 'Spese', 'Materiali', 'Descrizione', 'Stato'];
  const cella = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const righe = report.map((r) => [
    r.data, r.cantiereNome, r.creatoDaNome,
    (r.dipendenti || []).map((d) => d.nome).join(', '),
    (r.mezzi || []).map((m) => m.nome).join(', '),
    r.spese, r.materiali, r.descrizione, r.stato
  ].map(cella).join(';'));
  return '﻿' + [cols.map(cella).join(';'), ...righe].join('\r\n');
}

export function scarica(nomeFile, contenuto, tipo = 'text/csv;charset=utf-8') {
  const blob = new Blob([contenuto], { type: tipo });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nomeFile;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
