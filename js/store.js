// Anwendungszustand + alle Aktionen (Ausleihe, Rückgabe, Prüfungen, Stammdaten).
import { LocalAdapter, STORES } from './db.js';
import { uid, todayStr, addDays, addMonths, CHECK_KINDS, nextInvNo } from './model.js';

const DEFAULT_SETTINGS = {
  id: 'settings',
  companyName: 'Elsa cnc Service GmbH',
  warnDays: 30,
  blockOverdue: true,
  defaultLoanDays: 14,
  invPrefix: 'WZ',
};

export const db = new LocalAdapter();

export const state = {
  items: [],
  categories: [],
  employees: [],
  locations: [],
  loans: [],
  inspections: [],
  events: [],
  settings: { ...DEFAULT_SETTINGS },
};

const listeners = new Set();
export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
function emit() { for (const fn of listeners) fn(state); }

export async function load() {
  for (const s of ['items', 'categories', 'employees', 'locations', 'loans', 'inspections', 'events']) {
    state[s] = await db.getAll(s);
  }
  const meta = await db.get('meta', 'settings');
  state.settings = { ...DEFAULT_SETTINGS, ...(meta || {}) };
  if (!meta) await db.put('meta', state.settings);
  emit();
}

// ---------- Hilfen ----------
export const byId = (list, id) => list.find((x) => x.id === id) || null;
export const item = (id) => byId(state.items, id);
export const category = (id) => byId(state.categories, id);
export const employee = (id) => byId(state.employees, id);
export const location = (id) => byId(state.locations, id);
export const itemByInvNo = (inv) => state.items.find((i) => (i.invNo || '').toLowerCase() === String(inv).toLowerCase()) || null;
export const childrenOf = (setId) => state.items.filter((i) => i.parentSetId === setId);
export const openLoan = (itemId) => state.loans.find((l) => l.itemId === itemId && !l.returnedAt) || null;
export const loansOf = (itemId) => state.loans.filter((l) => l.itemId === itemId).sort((a, b) => b.outAt.localeCompare(a.outAt));
export const inspectionsOf = (itemId) => state.inspections.filter((x) => x.itemId === itemId).sort((a, b) => b.date.localeCompare(a.date));
export const eventsOf = (itemId) => state.events.filter((x) => x.itemId === itemId).sort((a, b) => b.at.localeCompare(a.at));
export const suggestInvNo = () => nextInvNo(state.items, state.settings.invPrefix || 'WZ');

async function save(store, obj) {
  await db.put(store, obj);
  const list = state[store];
  const i = list.findIndex((x) => x.id === obj.id);
  if (i >= 0) list[i] = obj; else list.push(obj);
  return obj;
}

async function remove(store, id) {
  await db.delete(store, id);
  state[store] = state[store].filter((x) => x.id !== id);
}

async function logEvent(itemId, type, text, employeeId = null) {
  await save('events', { id: uid('e'), itemId, type, text, employeeId, at: new Date().toISOString() });
}

// ---------- Einstellungen ----------
export async function saveSettings(patch) {
  state.settings = { ...state.settings, ...patch, id: 'settings' };
  await db.put('meta', state.settings);
  emit();
}

// ---------- Stammdaten ----------
export async function saveMaster(store, data) {
  const obj = { ...data, id: data.id || uid(store[0]) };
  await save(store, obj);
  emit();
  return obj;
}

export function masterInUse(store, id) {
  if (store === 'categories') return state.items.some((i) => i.categoryId === id);
  if (store === 'locations') return state.items.some((i) => i.homeLocationId === id);
  if (store === 'employees') return state.loans.some((l) => l.employeeId === id);
  return false;
}

export async function deleteMaster(store, id) {
  await remove(store, id);
  emit();
}

// ---------- Geräte ----------
export async function saveItem(data) {
  const isNew = !data.id;
  const now = new Date().toISOString();
  const prev = isNew ? null : item(data.id);
  const obj = {
    status: 'verfuegbar',
    ...prev,
    ...data,
    id: data.id || uid('i'),
    createdAt: prev?.createdAt || now,
    updatedAt: now,
  };
  if (obj.type === 'set') obj.parentSetId = null;
  await save('items', obj);
  await logEvent(obj.id, isNew ? 'angelegt' : 'bearbeitet', isNew ? 'Gerät angelegt' : 'Stammdaten bearbeitet');
  emit();
  return obj;
}

export async function deleteItem(id) {
  for (const c of childrenOf(id)) await save('items', { ...c, parentSetId: null });
  for (const l of state.loans.filter((x) => x.itemId === id)) await remove('loans', l.id);
  for (const ins of state.inspections.filter((x) => x.itemId === id)) {
    for (const a of ins.attachments || []) await db.delete('attachments', a.id);
    await remove('inspections', ins.id);
  }
  for (const e of state.events.filter((x) => x.itemId === id)) await remove('events', e.id);
  await remove('items', id);
  emit();
}

export async function setItemPhoto(itemId, file) {
  const it = item(itemId);
  if (!it) return;
  if (it.photoId) await db.delete('attachments', it.photoId);
  let photoId = null;
  if (file) {
    const blob = await downscaleImage(file, 800);
    photoId = uid('p');
    await db.put('attachments', { id: photoId, itemId, name: file.name, mime: blob.type, size: blob.size, blob, createdAt: new Date().toISOString() });
  }
  await save('items', { ...it, photoId });
  emit();
}

// ---------- Ausleihe ----------
/** Leiht Geräte aus. Sets nehmen ihren Inhalt automatisch mit. */
export async function lend({ itemIds, employeeId, project = '', dueAt = null, note = '' }) {
  const emp = employee(employeeId);
  const outAt = new Date().toISOString();
  const batchId = uid('b');
  const due = dueAt || addDays(todayStr(), state.settings.defaultLoanDays || 14);
  const all = [];
  for (const id of itemIds) {
    const it = item(id);
    if (!it) continue;
    all.push(it);
    if (it.type === 'set') for (const c of childrenOf(id)) if (c.status === 'verfuegbar') all.push(c);
  }
  for (const it of all) {
    const loan = { id: uid('l'), batchId, itemId: it.id, employeeId, project, note, outAt, dueAt: due, returnedAt: null, viaSetId: it.parentSetId && itemIds.includes(it.parentSetId) ? it.parentSetId : null };
    await save('loans', loan);
    await save('items', { ...it, status: 'ausgeliehen' });
    await logEvent(it.id, 'ausgeliehen', `Ausgeliehen an ${emp?.name || '?'}${project ? ' – ' + project : ''}`, employeeId);
  }
  emit();
}

/** Rückgabe; condition 'ok' oder 'defekt'. Set-Inhalt wird mit zurückgegeben. */
export async function giveBack(itemId, { condition = 'ok', note = '' } = {}) {
  const ids = [itemId];
  const it0 = item(itemId);
  if (it0?.type === 'set') {
    for (const c of childrenOf(itemId)) {
      const l = openLoan(c.id);
      if (l && l.viaSetId === itemId) ids.push(c.id);
    }
  }
  const at = new Date().toISOString();
  for (const id of ids) {
    const loan = openLoan(id);
    const it = item(id);
    if (loan) await save('loans', { ...loan, returnedAt: at, returnCondition: id === itemId ? condition : 'ok', returnNote: id === itemId ? note : '' });
    const isDefect = id === itemId && condition === 'defekt';
    await save('items', { ...it, status: isDefect ? 'defekt' : 'verfuegbar', defectNote: isDefect ? note : it.defectNote });
    await logEvent(id, 'zurueck', isDefect ? `Zurückgegeben – DEFEKT: ${note}` : `Zurückgegeben${note ? ': ' + note : ''}`, loan?.employeeId);
  }
  emit();
}

// ---------- Status / Defekt ----------
export async function setStatus(itemId, status, note = '') {
  const it = item(itemId);
  if (!it) return;
  const patch = { ...it, status };
  if (status === 'defekt') patch.defectNote = note;
  if (status === 'verfuegbar') patch.defectNote = '';
  await save('items', patch);
  const texts = {
    defekt: `Defekt gemeldet: ${note}`,
    reparatur: `In Reparatur gegeben${note ? ': ' + note : ''}`,
    extern: `Extern zur Prüfung/Kalibrierung${note ? ': ' + note : ''}`,
    verfuegbar: `Wieder verfügbar${note ? ': ' + note : ''}`,
    ausgemustert: `Ausgemustert${note ? ': ' + note : ''}`,
  };
  await logEvent(itemId, 'status', texts[status] || status);
  emit();
}

// ---------- Prüfungen ----------
function recomputeLast(itemId, kind) {
  const passed = state.inspections
    .filter((x) => x.itemId === itemId && x.kind === kind && x.result === 'bestanden')
    .sort((a, b) => b.date.localeCompare(a.date));
  return passed[0]?.date || null;
}

export async function addInspection({ itemId, kind, date, inspector = '', result = 'bestanden', notes = '', files = [], setAvailable = true }) {
  const attachments = [];
  for (const f of files) {
    const id = uid('a');
    await db.put('attachments', { id, itemId, name: f.name, mime: f.type, size: f.size, blob: f, createdAt: new Date().toISOString() });
    attachments.push({ id, name: f.name, mime: f.type, size: f.size });
  }
  const ins = { id: uid('p'), itemId, kind, date, inspector, result, notes, attachments, createdAt: new Date().toISOString() };
  await save('inspections', ins);

  const it = item(itemId);
  const k = CHECK_KINDS[kind];
  const patch = { ...it, [k.itemFlag]: true, [k.lastField]: recomputeLast(itemId, kind) };
  if (result === 'nicht_bestanden') {
    patch.status = 'defekt';
    patch.defectNote = `${k.label} nicht bestanden${notes ? ': ' + notes : ''}`;
  } else if (setAvailable && (it.status === 'extern' || it.status === 'reparatur')) {
    patch.status = 'verfuegbar';
  }
  await save('items', patch);
  await logEvent(itemId, 'pruefung', `${k.label} ${result === 'bestanden' ? 'bestanden' : 'NICHT bestanden'} (${date})`);
  emit();
  return ins;
}

export async function deleteInspection(id) {
  const ins = byId(state.inspections, id);
  if (!ins) return;
  for (const a of ins.attachments || []) await db.delete('attachments', a.id);
  await remove('inspections', id);
  const it = item(ins.itemId);
  if (it) {
    const k = CHECK_KINDS[ins.kind];
    await save('items', { ...it, [k.lastField]: recomputeLast(it.id, ins.kind) });
  }
  emit();
}

export async function getAttachment(id) {
  return db.get('attachments', id);
}

// ---------- Backup ----------
function blobToDataURL(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

async function dataURLToBlob(url) {
  return (await fetch(url)).blob();
}

export async function exportBackup() {
  const out = { app: 'werkzeugverwaltung', version: 1, exportedAt: new Date().toISOString() };
  for (const s of STORES) {
    const rows = await db.getAll(s);
    if (s === 'attachments') {
      out[s] = [];
      for (const r of rows) out[s].push({ ...r, blob: undefined, dataUrl: await blobToDataURL(r.blob) });
    } else out[s] = rows;
  }
  return out;
}

export async function importBackup(data) {
  if (!data || data.app !== 'werkzeugverwaltung') throw new Error('Keine gültige Sicherungsdatei der Werkzeugverwaltung.');
  for (const s of STORES) {
    await db.clear(s);
    let rows = data[s] || [];
    if (s === 'attachments') {
      const conv = [];
      for (const r of rows) {
        const { dataUrl, ...rest } = r;
        conv.push({ ...rest, blob: await dataURLToBlob(dataUrl) });
      }
      rows = conv;
    }
    if (rows.length) await db.putMany(s, rows);
  }
  await load();
}

export async function resetAll() {
  for (const s of STORES) await db.clear(s);
  await load();
}

// ---------- Bilder verkleinern ----------
export async function downscaleImage(file, maxSize = 1600) {
  if (!file.type.startsWith('image/')) return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, maxSize / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size < 600000) return file;
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise((res) => c.toBlob((b) => res(b || file), 'image/jpeg', 0.85));
  } catch {
    return file;
  }
}

// ---------- Beispieldaten ----------
export async function loadDemo() {
  const t = todayStr();
  const cats = [
    { id: 'c-inst', name: 'Installationstester', calibIntervalMonths: 12, dguvIntervalMonths: 12 },
    { id: 'c-zange', name: 'Strommesszange / Multimeter', calibIntervalMonths: 24, dguvIntervalMonths: null },
    { id: 'c-ewz', name: 'Elektrowerkzeug', calibIntervalMonths: null, dguvIntervalMonths: 12 },
    { id: 'c-kabel', name: 'Verlängerung / Kabeltrommel', calibIntervalMonths: null, dguvIntervalMonths: 6 },
    { id: 'c-dmw', name: 'Drehmomentwerkzeug', calibIntervalMonths: 12, dguvIntervalMonths: null },
    { id: 'c-hand', name: 'Handwerkzeug', calibIntervalMonths: null, dguvIntervalMonths: null },
    { id: 'c-ladep', name: 'Wallbox-/Ladepunkt-Prüfgerät', calibIntervalMonths: 12, dguvIntervalMonths: 12 },
  ];
  const emps = ['Max Huber', 'Stefan Maier', 'Andreas Bauer', 'Tobias Wagner', 'Lukas Hofmann'].map((name, i) => ({ id: 'm' + (i + 1), name, active: true }));
  const locs = [
    { id: 'o-ws', name: 'Werkstatt Kirchheim', type: 'werkstatt' },
    { id: 'o-b1', name: 'Bus M-EL 101', type: 'fahrzeug' },
    { id: 'o-b2', name: 'Bus M-EL 102', type: 'fahrzeug' },
    { id: 'o-kal', name: 'Kalibrierdienst', type: 'extern' },
  ];
  const ago = (m) => addMonths(t, -m);
  const mk = (n, o) => ({ id: 'i' + n, invNo: 'WZ-' + String(n).padStart(4, '0'), status: 'verfuegbar', homeLocationId: 'o-ws', createdAt: new Date().toISOString(), ...o });
  const items = [
    mk(1, { name: 'Installationstester Benning IT 130', type: 'messgeraet', categoryId: 'c-inst', manufacturer: 'Benning', model: 'IT 130', serialNo: '130-22-0815', calibRequired: true, dguvRequired: true, lastCalib: ago(11), lastDguv: ago(11) }),
    mk(2, { name: 'Installationstester Fluke 1664 FC', type: 'messgeraet', categoryId: 'c-inst', manufacturer: 'Fluke', model: '1664 FC', serialNo: '45210078', calibRequired: true, dguvRequired: true, lastCalib: ago(13), lastDguv: ago(5) }),
    mk(3, { name: 'Strommesszange Fluke 376 FC', type: 'messgeraet', categoryId: 'c-zange', manufacturer: 'Fluke', model: '376 FC', serialNo: '38920011', calibRequired: true, lastCalib: ago(6) }),
    mk(4, { name: 'Akku-Bohrhammer Hilti TE 6-A22', type: 'werkzeug', categoryId: 'c-ewz', manufacturer: 'Hilti', model: 'TE 6-A22', dguvRequired: true, lastDguv: ago(3), homeLocationId: 'o-b1' }),
    mk(5, { name: 'Kernbohrmaschine Hilti DD 150-U', type: 'werkzeug', categoryId: 'c-ewz', manufacturer: 'Hilti', model: 'DD 150-U', dguvRequired: true, lastDguv: ago(12) }),
    mk(6, { name: 'Kabeltrommel 50 m CEE 16 A', type: 'werkzeug', categoryId: 'c-kabel', dguvRequired: true, lastDguv: ago(2) }),
    mk(7, { name: 'Drehmomentschlüssel 2–10 Nm', type: 'werkzeug', categoryId: 'c-dmw', manufacturer: 'Wera', model: 'Click-Torque A 5', calibRequired: true, lastCalib: ago(4) }),
    mk(8, { name: 'Wallbox-Prüfkoffer', type: 'set', categoryId: 'c-ladep', notes: 'Kompletter Koffer für Inbetriebnahme Ladepunkte' }),
    mk(9, { name: 'Ladepunkt-Adapter Typ 2 (EV-Simulator)', type: 'messgeraet', categoryId: 'c-ladep', manufacturer: 'Metrel', model: 'A 1532', calibRequired: true, dguvRequired: true, lastCalib: ago(9), lastDguv: ago(9), parentSetId: 'i8' }),
    mk(10, { name: 'Messleitungssatz Typ 2', type: 'werkzeug', categoryId: 'c-hand', parentSetId: 'i8' }),
    mk(11, { name: 'Isolierter Schraubendrehersatz', type: 'werkzeug', categoryId: 'c-hand', homeLocationId: 'o-b2' }),
  ];
  for (const s of STORES) if (s !== 'meta') await db.clear(s);
  await db.putMany('categories', cats);
  await db.putMany('employees', emps);
  await db.putMany('locations', locs);
  await db.putMany('items', items);
  await load();
  await lend({ itemIds: ['i3'], employeeId: 'm1', project: 'TG Lucia-Popp-Bogen', dueAt: addDays(t, 5) });
  await lend({ itemIds: ['i5'], employeeId: 'm2', project: 'Kernbohrungen Aschheim', dueAt: addDays(t, -2) });
  await lend({ itemIds: ['i8'], employeeId: 'm3', project: 'Inbetriebnahme Garching', dueAt: addDays(t, 3) });
  await setStatus('i6', 'defekt', 'Stecker beschädigt');
}
