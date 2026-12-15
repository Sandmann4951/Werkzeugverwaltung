import * as S from '../store.js';
import { esc, modal, formData, toast, confirmDialog, download } from '../ui.js';
import { icon } from '../icons.js';
import { LOCATION_TYPES, ITEM_TYPES, ITEM_STATUS, CHECK_KINDS, formatDate, toCSV } from '../model.js';
import { checksOf } from './common.js';

const MASTER = {
  categories: {
    title: 'Kategorien & Prüfintervalle',
    hint: 'Intervalle in Monaten. Sie gelten für alle Geräte der Kategorie, solange am Gerät kein eigenes Intervall eingetragen ist.',
    cols: [['name', 'Name'], ['calibIntervalMonths', 'Kalibr.'], ['dguvIntervalMonths', 'DGUV']],
    fields: (d) => `
      <label>Name *<input name="name" value="${esc(d.name || '')}" required></label>
      <div class="grid2">
        <label>Kalibrierintervall (Monate)<input type="number" min="1" max="120" data-num name="calibIntervalMonths" value="${d.calibIntervalMonths ?? ''}" placeholder="leer = keine"></label>
        <label>DGUV-Prüfintervall (Monate)<input type="number" min="1" max="120" data-num name="dguvIntervalMonths" value="${d.dguvIntervalMonths ?? ''}" placeholder="leer = keine"></label>
      </div>
      <p class="hint">Richtwerte DGUV V3 (Gefährdungsbeurteilung beachten): ortsveränderliche Betriebsmittel auf Baustellen 3 Monate (bei Fehlerquote &lt; 2 % bis 12 Monate), in Werkstatt/Büro 6–24 Monate. Kalibrierung laut Hersteller, meist 12–24 Monate.</p>`,
  },
  employees: {
    title: 'Mitarbeiter',
    hint: 'Diese Namen erscheinen beim Ausleihen als Schaltflächen. Inaktive Mitarbeiter werden ausgeblendet.',
    cols: [['name', 'Name'], ['active', 'Aktiv']],
    fields: (d) => `
      <label>Name *<input name="name" value="${esc(d.name || '')}" required></label>
      <label class="switch"><input type="checkbox" name="active" ${d.active !== false ? 'checked' : ''}><span>Aktiv</span></label>`,
  },
  locations: {
    title: 'Standorte',
    hint: 'Stammplatz eines Geräts, z. B. Werkstatt, Lager oder ein Fahrzeug (Dauerausstattung).',
    cols: [['name', 'Name'], ['type', 'Art']],
    fields: (d) => `
      <label>Name *<input name="name" value="${esc(d.name || '')}" required placeholder="z. B. Bus M-EL 101"></label>
      <label>Art<select name="type">${Object.entries(LOCATION_TYPES).map(([k, v]) => `<option value="${k}" ${d.type === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>`,
  },
};

function cell(store, key, row) {
  const v = row[key];
  if (key === 'active') return v !== false ? '✓' : '–';
  if (key === 'type') return esc(LOCATION_TYPES[v] || v || '');
  if (v === null || v === undefined || v === '') return '–';
  return esc(v);
}

export function renderSettings(root) {
  const st = S.state.settings;
  const sorted = (list) => [...list].sort((a, b) => a.name.localeCompare(b.name, 'de'));

  root.innerHTML = `
  <div class="page-head"><h1>Stammdaten & Einstellungen</h1></div>
  ${Object.entries(MASTER).map(([store, cfg]) => `
  <section class="card">
    <div class="card-head"><h2>${cfg.title} <small>${S.state[store].length}</small></h2><button class="btn btn-sm btn-primary" data-add="${store}">${icon('plus')} Neu</button></div>
    <p class="hint">${cfg.hint}</p>
    ${S.state[store].length ? `<div class="table-scroll"><table class="tbl tbl-master"><thead><tr>${cfg.cols.map(([, l]) => `<th>${l}</th>`).join('')}<th></th></tr></thead><tbody>
      ${sorted(S.state[store]).map((r) => `<tr class="tr-click" data-edit="${store}" data-id="${esc(r.id)}">${cfg.cols.map(([k]) => `<td>${cell(store, k, r)}</td>`).join('')}
        <td class="actions"><button class="icon-btn" data-edit="${store}" data-id="${esc(r.id)}" title="Bearbeiten">${icon('edit')}</button><button class="icon-btn" data-del="${store}" data-id="${esc(r.id)}" title="Löschen">${icon('trash')}</button></td></tr>`).join('')}
    </tbody></table></div>` : '<p class="hint">Noch keine Einträge.</p>'}
  </section>`).join('')}

  <section class="card">
    <h2>Einstellungen</h2>
    <form class="form" data-settings>
      <div class="grid2">
        <label>Firmenname (auf Etiketten & Ausdrucken)<input name="companyName" value="${esc(st.companyName || '')}"></label>
        <label>Präfix Inventar-Nr.<input name="invPrefix" value="${esc(st.invPrefix || 'WZ')}" maxlength="8"></label>
        <label>Vorwarnzeit Prüfungen (Tage)<input type="number" min="0" max="365" data-num name="warnDays" value="${st.warnDays}"></label>
        <label>Standard-Leihdauer (Tage)<input type="number" min="1" max="365" data-num name="defaultLoanDays" value="${st.defaultLoanDays}"></label>
        <label>Werkstatt-Modus: nach Inaktivität zur Übersicht (Minuten, 0 = aus)<input type="number" min="0" max="120" data-num name="kioskMinutes" value="${st.kioskMinutes ?? 0}"></label>
      </div>
      <label class="switch"><input type="checkbox" name="blockOverdue" ${st.blockOverdue ? 'checked' : ''}><span>Ausleihe sperren, wenn Kalibrierung oder DGUV-Prüfung überfällig ist</span></label>
      <div class="form-actions left"><button class="btn btn-primary">Einstellungen speichern</button></div>
    </form>
  </section>

  <section class="card">
    <h2>Daten</h2>
    <p class="hint">Die Daten liegen aktuell <b>nur lokal in diesem Browser</b> auf diesem Gerät. Bitte regelmäßig eine Sicherung herunterladen (z. B. in den OneDrive-Ordner) – damit lassen sich die Daten auch auf ein anderes Gerät übertragen.</p>
    <div class="btn-row">
      <button class="btn btn-primary" data-backup>${icon('download')} Sicherung herunterladen</button>
      <label class="btn">${icon('upload')} Sicherung einspielen<input type="file" accept=".json,application/json" data-restore hidden></label>
      <button class="btn" data-inventory>${icon('download')} Inventarliste (Excel/CSV)</button>
      <button class="btn" data-loans>${icon('download')} Ausleihhistorie (Excel/CSV)</button>
    </div>
    <p class="hint">Letzte Sicherung: ${st.lastBackup ? formatDate(st.lastBackup) : 'noch nie'}</p>
    <div class="btn-row danger-zone">
      <button class="btn btn-ghost" data-demo>Beispieldaten laden</button>
      <button class="btn btn-ghost btn-danger-text" data-reset>${icon('trash')} Alle Daten löschen</button>
    </div>
  </section>
  <p class="hint center">Werkzeugverwaltung · Version 1.0.3 · Daten lokal gespeichert</p>`;

  root.onclick = async (e) => {
    const b = e.target.closest('button, tr[data-edit]');
    if (!b) return;
    if (b.tagName === 'TR') { editMaster(b.dataset.edit, S.byId(S.state[b.dataset.edit], b.dataset.id)); return; }
    if (b.dataset.add) editMaster(b.dataset.add, null);
    if (b.dataset.edit) editMaster(b.dataset.edit, S.byId(S.state[b.dataset.edit], b.dataset.id));
    if (b.dataset.del) {
      const store = b.dataset.del;
      if (S.masterInUse(store, b.dataset.id)) {
        toast(store === 'employees' ? 'Mitarbeiter hat Ausleihhistorie – bitte stattdessen auf „inaktiv“ setzen.' : 'Wird noch von Geräten verwendet – bitte zuerst dort ändern.', 'bad');
        return;
      }
      if (await confirmDialog('Eintrag löschen?', { okLabel: 'Löschen', danger: true })) await S.deleteMaster(store, b.dataset.id);
    }
    if (b.hasAttribute('data-backup')) {
      const data = await S.exportBackup();
      download(`Werkzeugverwaltung_Sicherung_${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data), 'application/json');
      await S.saveSettings({ lastBackup: new Date().toISOString() });
      toast('Sicherung heruntergeladen');
    }
    if (b.hasAttribute('data-inventory')) exportInventory();
    if (b.hasAttribute('data-loans')) exportLoans();
    if (b.hasAttribute('data-demo')) {
      if (!S.state.items.length || await confirmDialog('Beispieldaten laden? Alle vorhandenen Geräte, Ausleihen und Prüfungen werden ersetzt.', { okLabel: 'Laden', danger: true })) {
        await S.loadDemo();
        toast('Beispieldaten geladen');
        location.hash = '#/';
      }
    }
    if (b.hasAttribute('data-reset')) {
      if (await confirmDialog('Wirklich ALLE Daten auf diesem Gerät löschen? Das kann nicht rückgängig gemacht werden.', { okLabel: 'Alles löschen', danger: true })) {
        await S.resetAll();
        toast('Alle Daten gelöscht', 'warn');
      }
    }
  };

  root.querySelector('[data-settings]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = formData(e.target);
    d.warnDays = d.warnDays ?? 30;
    d.defaultLoanDays = d.defaultLoanDays || 14;
    d.kioskMinutes = d.kioskMinutes || 0;
    d.invPrefix = d.invPrefix || 'WZ';
    await S.saveSettings(d);
    toast('Einstellungen gespeichert');
  });

  root.querySelector('[data-restore]').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (!await confirmDialog(`Sicherung „${file.name}“ einspielen? Alle aktuellen Daten auf diesem Gerät werden ersetzt.`, { okLabel: 'Einspielen', danger: true })) return;
    try {
      await S.importBackup(JSON.parse(await file.text()));
      toast('Sicherung eingespielt');
    } catch (err) {
      toast('Fehler: ' + err.message, 'bad');
    }
  });
}

function editMaster(store, row) {
  const cfg = MASTER[store];
  modal(`${row ? 'Bearbeiten' : 'Neu'}: ${cfg.title}`, `
    <form data-f>${cfg.fields(row || {})}
      <div class="form-actions">${row ? '<button type="button" class="btn btn-ghost btn-danger-text" data-del-row style="margin-right:auto">Löschen</button>' : ''}<button type="button" class="btn" data-close>Abbrechen</button><button class="btn btn-primary">Speichern</button></div>
    </form>`, (root, close) => {
    root.querySelector('[data-del-row]')?.addEventListener('click', async () => {
      if (S.masterInUse(store, row.id)) {
        toast(store === 'employees' ? 'Mitarbeiter hat Ausleihhistorie – bitte stattdessen auf „inaktiv“ setzen.' : 'Wird noch von Geräten verwendet – bitte zuerst dort ändern.', 'bad');
        return;
      }
      if (await confirmDialog('Eintrag löschen?', { okLabel: 'Löschen', danger: true })) { await S.deleteMaster(store, row.id); close(true); }
    });
    root.querySelector('[data-f]').addEventListener('submit', async (e) => {
      e.preventDefault();
      const d = formData(e.target);
      await S.saveMaster(store, { ...(row || {}), ...d });
      toast('Gespeichert');
      close(true);
    });
  });
}

function exportInventory() {
  const rows = [['Inventar-Nr.', 'Bezeichnung', 'Art', 'Kategorie', 'Hersteller', 'Typ', 'Seriennr.', 'Kaufdatum', 'Preis', 'Stammplatz', 'Teil von Set', 'Status', 'Aktuell bei', 'Projekt',
    'Letzte Kalibrierung', 'Nächste Kalibrierung', 'Letzte DGUV', 'Nächste DGUV', 'Notizen']];
  for (const it of S.state.items) {
    const c = checksOf(it);
    const loan = S.openLoan(it.id);
    rows.push([it.invNo, it.name, ITEM_TYPES[it.type], S.category(it.categoryId)?.name, it.manufacturer, it.model, it.serialNo, formatDate(it.purchaseDate), it.price != null ? String(it.price).replace('.', ',') : '',
      S.location(it.homeLocationId)?.name, it.parentSetId ? S.item(it.parentSetId)?.invNo : '', ITEM_STATUS[it.status]?.label, loan ? S.employee(loan.employeeId)?.name : '', loan?.project,
      it.calibRequired ? formatDate(it.lastCalib) : '', c.kalibrierung.next ? formatDate(c.kalibrierung.next) : '', it.dguvRequired ? formatDate(it.lastDguv) : '', c.dguv.next ? formatDate(c.dguv.next) : '', it.notes]);
  }
  download(`Inventarliste_${new Date().toISOString().slice(0, 10)}.csv`, toCSV(rows), 'text/csv;charset=utf-8');
}

function exportLoans() {
  const rows = [['Inventar-Nr.', 'Gerät', 'Mitarbeiter', 'Projekt', 'Ausgeliehen', 'Rückgabe geplant', 'Zurückgegeben', 'Zustand', 'Bemerkung']];
  for (const l of [...S.state.loans].sort((a, b) => b.outAt.localeCompare(a.outAt))) {
    const it = S.item(l.itemId);
    rows.push([it?.invNo, it?.name, S.employee(l.employeeId)?.name, l.project, formatDate(l.outAt), formatDate(l.dueAt), l.returnedAt ? formatDate(l.returnedAt) : 'unterwegs', l.returnCondition || '', l.returnNote || '']);
  }
  download(`Ausleihhistorie_${new Date().toISOString().slice(0, 10)}.csv`, toCSV(rows), 'text/csv;charset=utf-8');
}

export { CHECK_KINDS };
