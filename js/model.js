// Reine Fachlogik ohne DOM/Speicher – auch in Node testbar.

export const CHECK_KINDS = {
  kalibrierung: { label: 'Kalibrierung', short: 'Kal.', itemFlag: 'calibRequired', lastField: 'lastCalib', itemInterval: 'calibIntervalMonths', catInterval: 'calibIntervalMonths' },
  dguv: { label: 'DGUV-Prüfung', short: 'DGUV', itemFlag: 'dguvRequired', lastField: 'lastDguv', itemInterval: 'dguvIntervalMonths', catInterval: 'dguvIntervalMonths' },
};

export const ITEM_STATUS = {
  verfuegbar: { label: 'Verfügbar', tone: 'ok' },
  ausgeliehen: { label: 'Unterwegs', tone: 'info' },
  defekt: { label: 'Defekt', tone: 'bad' },
  reparatur: { label: 'In Reparatur', tone: 'warn' },
  extern: { label: 'Extern (Prüfung/Kalibrierung)', tone: 'warn' },
  ausgemustert: { label: 'Ausgemustert', tone: 'muted' },
};

export const ITEM_TYPES = {
  messgeraet: 'Messgerät',
  werkzeug: 'Werkzeug',
  set: 'Set / Koffer',
};

export const LOCATION_TYPES = {
  werkstatt: 'Werkstatt / Lager',
  fahrzeug: 'Fahrzeug',
  extern: 'Extern',
};

export function uid(prefix = '') {
  const rnd = Math.random().toString(36).slice(2, 8);
  return prefix + Date.now().toString(36) + rnd;
}

/** Heutiges Datum als 'YYYY-MM-DD' (lokale Zeit). */
export function todayStr(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parse(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return { y, m, d };
}

function fmt(y, m, d) {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function daysInMonth(y, m) {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Monate addieren; Monatsende wird gekappt (31.01. + 1 Monat = 28./29.02.). */
export function addMonths(dateStr, months) {
  if (!dateStr || !months) return null;
  const { y, m, d } = parse(dateStr);
  const total = (y * 12 + (m - 1)) + Number(months);
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return fmt(ny, nm, Math.min(d, daysInMonth(ny, nm)));
}

export function addDays(dateStr, days) {
  const { y, m, d } = parse(dateStr);
  const t = new Date(Date.UTC(y, m - 1, d + Number(days)));
  return fmt(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/** Differenz in Tagen b - a. */
export function diffDays(a, b) {
  const pa = parse(a), pb = parse(b);
  return Math.round((Date.UTC(pb.y, pb.m - 1, pb.d) - Date.UTC(pa.y, pa.m - 1, pa.d)) / 86400000);
}

/** Wirksames Intervall in Monaten: Gerät überschreibt Kategorie. */
export function effectiveInterval(item, category, kind) {
  const k = CHECK_KINDS[kind];
  const own = item?.[k.itemInterval];
  if (own !== null && own !== undefined && own !== '' && Number(own) > 0) return Number(own);
  const cat = category?.[k.catInterval];
  if (cat !== null && cat !== undefined && cat !== '' && Number(cat) > 0) return Number(cat);
  return null;
}

/**
 * Status einer Prüfart für ein Gerät.
 * state: 'none' (nicht prüfpflichtig) | 'missing' (pflichtig, aber kein Datum/Intervall)
 *        | 'ok' | 'soon' | 'overdue'
 */
export function checkState(item, category, kind, today, warnDays = 30) {
  const k = CHECK_KINDS[kind];
  if (!item?.[k.itemFlag]) return { state: 'none', next: null, interval: null, days: null };
  const interval = effectiveInterval(item, category, kind);
  const last = item[k.lastField] || null;
  if (!interval || !last) return { state: 'missing', next: null, interval, last, days: null };
  const next = addMonths(last, interval);
  const days = diffDays(today, next);
  let state = 'ok';
  if (days < 0) state = 'overdue';
  else if (days <= warnDays) state = 'soon';
  return { state, next, interval, last, days };
}

const SEVERITY = { none: 0, ok: 1, missing: 2, soon: 3, overdue: 4 };

export function worstState(...states) {
  return states.reduce((w, s) => (SEVERITY[s] > SEVERITY[w] ? s : w), 'none');
}

export function itemChecks(item, category, today, warnDays) {
  const kalibrierung = checkState(item, category, 'kalibrierung', today, warnDays);
  const dguv = checkState(item, category, 'dguv', today, warnDays);
  return { kalibrierung, dguv, worst: worstState(kalibrierung.state, dguv.state) };
}

/** Gründe, warum ein Gerät nicht ausgeliehen werden darf (leeres Array = ok). */
export function lendBlockReasons(item, category, settings, today) {
  const reasons = [];
  if (!item) return ['Gerät nicht gefunden'];
  if (item.status === 'ausgeliehen') reasons.push('ist bereits ausgeliehen');
  if (item.status === 'defekt') reasons.push('ist als defekt gemeldet');
  if (item.status === 'reparatur') reasons.push('ist in Reparatur');
  if (item.status === 'extern') reasons.push('ist extern (Prüfung/Kalibrierung)');
  if (item.status === 'ausgemustert') reasons.push('ist ausgemustert');
  if (settings?.blockOverdue) {
    const c = itemChecks(item, category, today, settings.warnDays);
    if (c.kalibrierung.state === 'overdue') reasons.push('Kalibrierung überfällig');
    if (c.dguv.state === 'overdue') reasons.push('DGUV-Prüfung überfällig');
  }
  return reasons;
}

/** Rückgabe überfällig? */
export function loanOverdue(loan, today) {
  return !loan.returnedAt && loan.dueAt && diffDays(today, loan.dueAt) < 0;
}

/** Nächste freie Inventarnummer im Format PREFIX-0001. */
export function nextInvNo(items, prefix = 'WZ') {
  const re = new RegExp('^' + prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '-(\\d+)$');
  let max = 0;
  for (const it of items) {
    const m = re.exec(it.invNo || '');
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `${prefix}-${String(max + 1).padStart(4, '0')}`;
}

/** Text aus einem gescannten QR-Code in eine Inventarnummer übersetzen. */
export function parseScan(text) {
  if (!text) return null;
  const t = String(text).trim();
  const m = /#\/i\/([^/?#\s]+)/.exec(t);
  if (m) return decodeURIComponent(m[1]);
  const m2 = /^WZV:(.+)$/i.exec(t);
  if (m2) return m2[1].trim();
  return t;
}

/** Einfache Volltextsuche über die wichtigsten Felder. */
export function matchesSearch(item, query, extra = '') {
  if (!query) return true;
  const hay = [item.invNo, item.name, item.manufacturer, item.model, item.serialNo, item.notes, extra]
    .filter(Boolean).join(' ').toLowerCase();
  return query.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}

/** CSV mit Semikolon (für deutsches Excel) inkl. BOM. */
export function toCSV(rows) {
  const esc = (v) => {
    if (v === null || v === undefined) return '';
    const s = String(v);
    return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  return '﻿' + rows.map((r) => r.map(esc).join(';')).join('\r\n');
}

export function formatDate(dateStr) {
  if (!dateStr) return '–';
  const s = String(dateStr).slice(0, 10);
  const [y, m, d] = s.split('-');
  if (!d) return dateStr;
  return `${d}.${m}.${y}`;
}

export function formatDateTime(iso) {
  if (!iso) return '–';
  const d = new Date(iso);
  return d.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
