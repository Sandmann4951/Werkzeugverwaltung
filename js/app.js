// Einstieg: Router, Navigation, globale Aktionen, Werkstatt-Modus.
import * as S from './store.js';
import { toast, esc } from './ui.js';
import { icon } from './icons.js';
import { renderDashboard } from './views/dashboard.js';
import { renderItemList, renderItemDetail, renderItemForm } from './views/items.js';
import { renderChecks } from './views/checks.js';
import { renderLabels } from './views/labels.js';
import { renderSettings } from './views/settings.js';
import { lendDialog, returnDialog, inspectionDialog } from './views/actions.js';
import { scanOnce } from './scanner.js';

const NAV = [
  { href: '#/', label: 'Übersicht', icon: 'home', match: /^\/?$/ },
  { href: '#/geraete', label: 'Geräte', icon: 'list', match: /^\/(geraete|geraet|etiketten)/ },
  { href: '#/scan', label: 'Scannen', icon: 'scan', match: /^\/scan/, cls: 'nav-scan' },
  { href: '#/pruefungen', label: 'Prüfungen', icon: 'check', match: /^\/pruefungen/ },
  { href: '#/stammdaten', label: 'Stammdaten', icon: 'settings', match: /^\/stammdaten/ },
];

const main = document.getElementById('main');
const nav = document.getElementById('nav');

function parseHash() {
  const h = location.hash.replace(/^#/, '') || '/';
  const [path, qs] = h.split('?');
  return { path, params: new URLSearchParams(qs || '') };
}

function renderNav(path) {
  nav.innerHTML = NAV.map((n) => `<a href="${n.href}" class="${n.cls || ''} ${n.match.test(path) ? 'is-on' : ''}">${icon(n.icon)}<span>${n.label}</span></a>`).join('');
}

let current = '';
function route() {
  const { path, params } = parseHash();
  renderNav(path);
  main.onclick = null;
  let m;
  try {
    if (path === '/' || path === '') renderDashboard(main);
    else if (path === '/geraete') renderItemList(main, params);
    else if (path === '/geraet/neu') renderItemForm(main, null);
    else if ((m = /^\/geraet\/([^/]+)\/bearbeiten$/.exec(path))) renderItemForm(main, m[1]);
    else if ((m = /^\/geraet\/([^/]+)$/.exec(path))) renderItemDetail(main, m[1]);
    else if ((m = /^\/i\/(.+)$/.exec(path))) {
      // Ziel der QR-Codes: Inventarnummer → Gerät
      const it = S.itemByInvNo(decodeURIComponent(m[1]));
      if (it) { location.replace('#/geraet/' + it.id); return; }
      main.innerHTML = `<div class="empty">${icon('alert', 'ico-lg')}<p>Kein Gerät mit der Nummer <b>${esc(decodeURIComponent(m[1]))}</b> auf diesem Gerät gespeichert.</p><a class="btn" href="#/">Zur Übersicht</a></div>`;
    } else if (path === '/pruefungen') renderChecks(main, params);
    else if (path === '/etiketten') renderLabels(main, params);
    else if (path === '/stammdaten') renderSettings(main);
    else if (path === '/scan') renderScan();
    else main.innerHTML = '<div class="empty"><p>Seite nicht gefunden.</p><a class="btn" href="#/">Zur Übersicht</a></div>';
  } catch (err) {
    console.error(err);
    main.innerHTML = `<div class="empty"><p>Fehler: ${esc(err.message)}</p></div>`;
  }
  if (current !== path) window.scrollTo(0, 0);
  current = path;
}

function renderScan() {
  main.innerHTML = `<div class="empty">${icon('scan', 'ico-lg')}<p>QR-Code am Gerät scannen</p><button class="btn btn-primary btn-lg" data-act="scan">${icon('camera')} Kamera öffnen</button></div>`;
  doScan();
}

async function doScan() {
  const inv = await scanOnce();
  if (!inv) { if (parseHash().path === '/scan') location.hash = '#/'; return; }
  const it = S.itemByInvNo(inv);
  if (!it) { toast(`Unbekannter Code: ${inv}`, 'bad'); return; }
  location.hash = '#/geraet/' + it.id;
  // direkt die passende Aktion anbieten
  if (it.status === 'ausgeliehen') returnDialog(it.id);
  else if (it.status === 'verfuegbar') lendDialog([it.id]);
}

// Globale Aktionen (data-act) – funktionieren in allen Ansichten
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act], [data-ret]');
  if (!b || b.disabled) return;
  if (b.dataset.ret) { e.preventDefault(); return returnDialog(b.dataset.ret); }
  const act = b.dataset.act;
  if (act === 'scan') { e.preventDefault(); doScan(); }
  if (act === 'lend') lendDialog();
  if (act === 'return') returnDialog();
  if (act === 'lend-item') lendDialog([b.dataset.id]);
  if (act === 'return-item') returnDialog(b.dataset.id);
  if (act === 'inspect') inspectionDialog(b.dataset.id, b.dataset.kind || null);
  if (act === 'demo') { await S.loadDemo(); toast('Beispieldaten geladen'); }
});

// Neu zeichnen, wenn sich Daten ändern (außer bei offenem Formular – sonst gehen Eingaben verloren)
S.subscribe(() => {
  const { path } = parseHash();
  if (/\/(neu|bearbeiten)$/.test(path) || path === '/scan' || path === '/etiketten') return;
  route();
});
window.addEventListener('hashchange', route);

// Werkstatt-Modus: nach Inaktivität zurück zur Übersicht
let idle;
function resetIdle() {
  clearTimeout(idle);
  const min = Number(S.state.settings.kioskMinutes) || 0;
  if (!min) return;
  idle = setTimeout(() => {
    if (document.querySelector('.modal-backdrop')) document.querySelectorAll('.modal-backdrop [data-close]').forEach((x) => x.click());
    if (location.hash !== '#/' && location.hash !== '') location.hash = '#/';
  }, min * 60000);
}
['pointerdown', 'keydown', 'scroll'].forEach((ev) => window.addEventListener(ev, resetIdle, { passive: true }));

// Uhr in der Kopfzeile
function tickClock() {
  const el = document.getElementById('clock');
  if (el) el.textContent = new Date().toLocaleString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}
setInterval(tickClock, 30000);

async function init() {
  try {
    await S.load();
  } catch (err) {
    main.innerHTML = `<div class="empty"><p>Lokaler Speicher nicht verfügbar: ${esc(err.message)}. Bitte nicht im privaten Modus öffnen.</p></div>`;
    return;
  }
  document.getElementById('company').textContent = S.state.settings.companyName || '';
  S.subscribe(() => { document.getElementById('company').textContent = S.state.settings.companyName || ''; });
  tickClock();
  route();
  resetIdle();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
      reg.update().catch(() => {});
      // Beim Zurückkehren in die App nach Updates schauen
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
    }).catch(() => {});
    // Neue Version übernommen → einmal neu laden, damit alle Dateien aktuell sind
    let reloaded = false;
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloaded || document.querySelector('.modal-backdrop')) return;
      reloaded = true;
      location.reload();
    });
  }
}
init();
