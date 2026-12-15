// QR-Scanner über die Kamera. Nutzt die native BarcodeDetector-API, sonst jsQR.
import { modal, esc } from './ui.js';
import { parseScan } from './model.js';

/** Öffnet einen Scan-Dialog und liefert die erkannte Inventarnummer (oder null). */
export function scanOnce(title = 'QR-Code scannen') {
  let stream = null;
  let raf = null;
  let stopped = false;
  const stop = () => {
    stopped = true;
    if (raf) cancelAnimationFrame(raf);
    stream?.getTracks().forEach((t) => t.stop());
  };

  const content = `
    <div class="scanner">
      <video playsinline muted></video>
      <div class="scan-frame"></div>
      <p class="scan-msg">Kamera wird gestartet …</p>
    </div>
    <form class="search-line" data-manual>
      <input name="inv" placeholder="oder Inventar-Nr. eintippen" autocomplete="off">
      <button class="btn">OK</button>
    </form>`;

  return modal(title, content, async (root, close) => {
    const video = root.querySelector('video');
    const msg = root.querySelector('.scan-msg');
    const finish = (text) => { stop(); close(parseScan(text)); };
    // Beim Schließen über ✕/Hintergrund Kamera freigeben
    const obs = new MutationObserver(() => { if (!document.body.contains(root)) { stop(); obs.disconnect(); } });
    obs.observe(document.body, { childList: true });

    root.querySelector('[data-manual]').addEventListener('submit', (e) => {
      e.preventDefault();
      const v = e.target.inv.value.trim();
      if (v) finish(v);
    });

    if (!navigator.mediaDevices?.getUserMedia) {
      msg.textContent = 'Kamera nicht verfügbar (nur über HTTPS oder localhost). Bitte Nummer eintippen.';
      return;
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    } catch (err) {
      msg.textContent = 'Kein Kamerazugriff: ' + esc(err.message || err.name) + ' – bitte Nummer eintippen.';
      return;
    }
    if (stopped) { stop(); return; }
    video.srcObject = stream;
    await video.play().catch(() => {});
    msg.textContent = 'QR-Code in den Rahmen halten';

    let detector = null;
    if ('BarcodeDetector' in window) {
      try { detector = new window.BarcodeDetector({ formats: ['qr_code'] }); } catch { detector = null; }
    }
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    let busy = false;

    const tick = async () => {
      if (stopped) return;
      if (!busy && video.readyState >= 2) {
        busy = true;
        try {
          if (detector) {
            const codes = await detector.detect(video);
            if (codes.length) return finish(codes[0].rawValue);
          } else if (window.jsQR) {
            const w = 480;
            const h = Math.round((video.videoHeight / video.videoWidth) * w) || 360;
            canvas.width = w; canvas.height = h;
            ctx.drawImage(video, 0, 0, w, h);
            const img = ctx.getImageData(0, 0, w, h);
            const code = window.jsQR(img.data, w, h, { inversionAttempts: 'dontInvert' });
            if (code?.data) return finish(code.data);
          }
        } catch { /* weiter versuchen */ }
        busy = false;
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
  });
}

/** QR-Code als SVG-String erzeugen. */
export function qrSvg(text, cellSize = 4) {
  const qr = window.qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize, margin: 0, scalable: true });
}

/** Ziel-URL im QR-Code: öffnet direkt das Gerät, wenn man mit der Handy-Kamera scannt. */
export function qrTarget(invNo) {
  const base = location.origin + location.pathname;
  return `${base}#/i/${encodeURIComponent(invNo)}`;
}
