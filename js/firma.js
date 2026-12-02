/* ==========================================================================
   firma.js — Acquisizione firme
   - disegnata col dito/penna sul telefono
   - da foto (firma su carta): lo sfondo viene reso trasparente e ritagliato
   Restituisce sempre un PNG trasparente in data URL (larghezza max 600 px).
   ========================================================================== */

import { $, esc } from './ui.js';

const LARGH_MAX = 600;
const INCHIOSTRO = [30, 30, 40];

/* ------------------------------------------------------ ritaglio/scala --- */

/** Ritaglia ai pixel visibili, aggiunge un margine e scala a LARGH_MAX. */
function rifinisci(canvas) {
  const ctx = canvas.getContext('2d');
  const { width: W, height: H } = canvas;
  const px = ctx.getImageData(0, 0, W, H).data;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (px[(y * W + x) * 4 + 3] > 40) {
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  if (x1 < 0) return null;                       // vuota
  const m = 8;
  x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m);
  x1 = Math.min(W - 1, x1 + m); y1 = Math.min(H - 1, y1 + m);
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  const k = Math.min(1, LARGH_MAX / w);
  const out = document.createElement('canvas');
  out.width = Math.round(w * k); out.height = Math.round(h * k);
  const o = out.getContext('2d');
  o.imageSmoothingQuality = 'high';
  o.drawImage(canvas, x0, y0, w, h, 0, 0, out.width, out.height);
  return out.toDataURL('image/png');
}

/* -------------------------------------------------------- da fotografia -- */

function caricaImmagine(file) {
  return new Promise((ok, ko) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); ok(img); };
    img.onerror = () => { URL.revokeObjectURL(url); ko(new Error('Immagine non leggibile')); };
    img.src = url;
  });
}

/** Foto di una firma su carta → PNG trasparente. Se il file è già un PNG
 *  trasparente viene solo ritagliato. */
export async function firmaDaFoto(file) {
  const img = await caricaImmagine(file);
  const k = Math.min(1, 1400 / img.naturalWidth);
  const W = Math.round(img.naturalWidth * k), H = Math.round(img.naturalHeight * k);
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, W, H);
  const dati = ctx.getImageData(0, 0, W, H);
  const p = dati.data;

  // già trasparente? (PNG con sfondo trasparente)
  let trasp = 0;
  for (let i = 3; i < p.length; i += 16) if (p[i] < 20) trasp++;
  if (trasp > p.length / 16 * 0.3) return rifinisci(c);

  // sfondo stimato a blocchi (70° percentile della luminanza): regge le ombre
  const B = 40, bw = Math.ceil(W / B), bh = Math.ceil(H / B);
  const lum = (i) => 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2];
  const sfondo = new Float32Array(bw * bh);
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    const v = [];
    for (let y = by * B; y < Math.min(H, (by + 1) * B); y += 3)
      for (let x = bx * B; x < Math.min(W, (bx + 1) * B); x += 3) v.push(lum((y * W + x) * 4));
    v.sort((a, b) => a - b);
    sfondo[by * bw + bx] = v[Math.floor(v.length * 0.7)] || 255;
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    const d = sfondo[Math.floor(y / B) * bw + Math.floor(x / B)] - lum(i);
    const a = Math.max(0, Math.min(255, (d - 25) * 4));
    p[i] = INCHIOSTRO[0]; p[i + 1] = INCHIOSTRO[1]; p[i + 2] = INCHIOSTRO[2]; p[i + 3] = a;
  }
  ctx.putImageData(dati, 0, 0);
  return rifinisci(c);
}

/** Apre il selettore file (fotocamera su telefono) e restituisce la firma o null. */
export function scegliFotoFirma() {
  return new Promise((ok) => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/*';
    inp.addEventListener('change', async () => {
      const f = inp.files?.[0];
      if (!f) { ok(null); return; }
      try { ok(await firmaDaFoto(f)); } catch (e) { console.error(e); ok(null); }
    });
    inp.click();
  });
}

/* ---------------------------------------------------------- disegnata ---- */

/** Modale con area di firma. @returns {Promise<string|null>} data URL o null */
export function disegnaFirma({ titolo = 'Firma', nome = '' } = {}) {
  return new Promise((risolvi) => {
    const back = document.createElement('div');
    back.className = 'modal-backdrop open center';
    back.innerHTML = `<div class="modal-sheet">
      <div class="modal-top"><span class="modal-title">${esc(titolo)}</span>
        <button class="modal-close" type="button" aria-label="Chiudi">&times;</button></div>
      <div class="modal-body">
        <p style="color:var(--text-muted);font-size:13px;margin:2px 2px 10px">${nome ? `Firma di <b>${esc(nome)}</b>. ` : ''}Firma col dito nel riquadro.</p>
        <canvas class="firma-pad"></canvas>
        <div data-err></div>
      </div>
      <div class="modal-foot">
        <button class="btn btn-green" data-a="ok">Usa questa firma</button>
        <div class="btn-row mt-8">
          <button class="btn btn-outline" data-a="pulisci">Cancella</button>
          <button class="btn btn-outline" data-a="no">Annulla</button>
        </div>
      </div></div>`;
    document.body.appendChild(back);
    document.body.style.overflow = 'hidden';

    const cv = $('canvas', back);
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const r = cv.getBoundingClientRect();
    cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.scale(dpr, dpr);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = `rgb(${INCHIOSTRO.join(',')})`; ctx.lineWidth = 2.6;

    let attivo = false, ultimo = null, segni = 0;
    const pos = (e) => { const b = cv.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
    cv.addEventListener('pointerdown', (e) => {
      attivo = true; ultimo = pos(e); cv.setPointerCapture(e.pointerId);
      ctx.beginPath(); ctx.arc(ultimo.x, ultimo.y, 1.2, 0, Math.PI * 2); ctx.fillStyle = ctx.strokeStyle; ctx.fill();
      segni++;
    });
    cv.addEventListener('pointermove', (e) => {
      if (!attivo) return;
      const p = pos(e);
      ctx.beginPath(); ctx.moveTo(ultimo.x, ultimo.y); ctx.lineTo(p.x, p.y); ctx.stroke();
      ultimo = p;
    });
    const fine = () => { attivo = false; };
    cv.addEventListener('pointerup', fine); cv.addEventListener('pointercancel', fine);

    const chiudi = (v) => { back.remove(); document.body.style.overflow = ''; risolvi(v); };
    $('.modal-close', back).addEventListener('click', () => chiudi(null));
    $('[data-a="no"]', back).addEventListener('click', () => chiudi(null));
    $('[data-a="pulisci"]', back).addEventListener('click', () => { ctx.clearRect(0, 0, cv.width, cv.height); segni = 0; });
    $('[data-a="ok"]', back).addEventListener('click', () => {
      const url = segni ? rifinisci(cv) : null;
      if (!url) { $('[data-err]', back).innerHTML = '<div class="notice notice-danger mt-8">Il riquadro è vuoto: firma prima di confermare.</div>'; return; }
      chiudi(url);
    });
  });
}
