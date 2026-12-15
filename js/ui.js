// Kleine UI-Helfer: Escaping, Dialoge, Toasts, Badges.
import { ITEM_STATUS, formatDate } from './model.js';

export function esc(v) {
  if (v === null || v === undefined) return '';
  return String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function toast(msg, tone = 'ok') {
  const el = document.createElement('div');
  el.className = `toast toast-${tone}`;
  el.textContent = msg;
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 300); }, 2600);
}

/**
 * Modal öffnen. content: HTML-String. onMount(root, close) für Event-Handler.
 * Gibt Promise zurück, das mit dem close(value)-Wert auflöst.
 */
export function modal(title, content, onMount, { wide = false } = {}) {
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'modal-backdrop';
    wrap.innerHTML = `
      <div class="modal ${wide ? 'modal-wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
        <header class="modal-head"><h2>${esc(title)}</h2><button class="icon-btn" data-close aria-label="Schließen">✕</button></header>
        <div class="modal-body">${content}</div>
      </div>`;
    document.body.appendChild(wrap);
    document.body.classList.add('no-scroll');
    let done = false;
    const close = (value) => {
      if (done) return;
      done = true;
      wrap.remove();
      if (!document.querySelector('.modal-backdrop')) document.body.classList.remove('no-scroll');
      resolve(value);
    };
    wrap.addEventListener('click', (e) => {
      if (e.target === wrap || e.target.closest('[data-close]')) close(null);
    });
    wrap.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(null); });
    onMount?.(wrap.querySelector('.modal-body'), close);
    const first = wrap.querySelector('[autofocus], input:not([type=hidden]), select, textarea');
    if (first && !matchMedia('(pointer: coarse)').matches) first.focus();
  });
}

export function confirmDialog(text, { okLabel = 'OK', danger = false } = {}) {
  return modal('Bitte bestätigen', `
    <p>${esc(text)}</p>
    <div class="form-actions">
      <button class="btn" data-close>Abbrechen</button>
      <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-ok>${esc(okLabel)}</button>
    </div>`, (root, close) => {
    root.querySelector('[data-ok]').addEventListener('click', () => close(true));
  }).then((v) => v === true);
}

export function statusBadge(status) {
  const s = ITEM_STATUS[status] || { label: status, tone: 'muted' };
  return `<span class="badge badge-${s.tone}">${esc(s.label)}</span>`;
}

const CHECK_TEXT = { ok: 'OK', soon: 'bald fällig', overdue: 'überfällig', missing: 'Datum fehlt', none: '–' };
const CHECK_TONE = { ok: 'ok', soon: 'warn', overdue: 'bad', missing: 'warn', none: 'muted' };

export function checkBadge(label, c) {
  if (c.state === 'none') return '';
  const when = c.next ? ` ${formatDate(c.next)}` : '';
  return `<span class="badge badge-${CHECK_TONE[c.state]}" title="${esc(label)}: ${CHECK_TEXT[c.state]}">${esc(label)}${when}</span>`;
}

export function dot(state) {
  return `<span class="dot dot-${CHECK_TONE[state] || 'muted'}" title="${CHECK_TEXT[state] || ''}"></span>`;
}

export function download(filename, content, mime = 'text/plain') {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Formular als Objekt auslesen (Checkboxen → boolean, data-num → Zahl/null). */
export function formData(form) {
  const out = {};
  for (const el of form.elements) {
    if (!el.name || el.type === 'file') continue;
    if (el.type === 'checkbox') out[el.name] = el.checked;
    else if (el.type === 'radio') { if (el.checked) out[el.name] = el.value; }
    else if (el.dataset.num !== undefined) out[el.name] = el.value === '' ? null : Number(el.value);
    else out[el.name] = el.value.trim();
  }
  return out;
}

export function options(list, selected, { empty = null, label = (x) => x.name, value = (x) => x.id } = {}) {
  let html = empty !== null ? `<option value="">${esc(empty)}</option>` : '';
  for (const x of list) {
    const v = value(x);
    html += `<option value="${esc(v)}" ${v === selected ? 'selected' : ''}>${esc(label(x))}</option>`;
  }
  return html;
}
