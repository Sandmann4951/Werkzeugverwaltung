import * as S from '../store.js';
import { esc, statusBadge, checkBadge, options, formData, toast, confirmDialog, modal, download } from '../ui.js';
import { icon } from '../icons.js';
import { ITEM_TYPES, ITEM_STATUS, CHECK_KINDS, matchesSearch, formatDate, formatDateTime, effectiveInterval, lendBlockReasons } from '../model.js';
import { checksOf, itemRow, emptyState, sortItems, today, typeIcon } from './common.js';
import { qrSvg, qrTarget } from '../scanner.js';

// ---------- Liste ----------
export function renderItemList(root, params) {
  const f = {
    q: params.get('q') || '',
    status: params.get('status') || '',
    cat: params.get('cat') || '',
    loc: params.get('loc') || '',
    emp: params.get('emp') || '',
    check: params.get('check') || '',
  };
  const list = sortItems(S.state.items.filter((it) => {
    if (f.status === 'gesperrt') { if (!['defekt', 'reparatur', 'extern'].includes(it.status)) return false; }
    else if (f.status) { if (it.status !== f.status) return false; }
    else if (it.status === 'ausgemustert') return false;
    if (f.cat && it.categoryId !== f.cat) return false;
    if (f.loc && it.homeLocationId !== f.loc) return false;
    if (f.emp && S.openLoan(it.id)?.employeeId !== f.emp) return false;
    if (f.check) { const w = checksOf(it).worst; if (f.check === 'faellig' ? !['soon', 'overdue', 'missing'].includes(w) : w !== f.check) return false; }
    return matchesSearch(it, f.q, S.category(it.categoryId)?.name);
  }));

  root.innerHTML = `
  <div class="page-head">
    <h1>Geräte <small>${list.length}</small></h1>
    <div class="head-actions">
      <a class="btn" href="#/etiketten">${icon('qr')} Etiketten</a>
      <a class="btn btn-primary" href="#/geraet/neu">${icon('plus')} Neu</a>
    </div>
  </div>
  <form class="filters" data-filters>
    <input type="search" name="q" value="${esc(f.q)}" placeholder="Suchen: Nr., Name, Hersteller, Seriennr. …">
    <select name="status"><option value="">Status: alle aktiven</option>${Object.entries(ITEM_STATUS).map(([k, v]) => `<option value="${k}" ${f.status === k ? 'selected' : ''}>${v.label}</option>`).join('')}<option value="gesperrt" ${f.status === 'gesperrt' ? 'selected' : ''}>Defekt / Reparatur / extern</option></select>
    <select name="cat">${options(S.state.categories, f.cat, { empty: 'Kategorie: alle' })}</select>
    <select name="loc">${options(S.state.locations, f.loc, { empty: 'Standort: alle' })}</select>
    <select name="emp">${options(S.state.employees, f.emp, { empty: 'Bei Mitarbeiter: egal' })}</select>
    <select name="check">
      <option value="">Prüfstatus: alle</option>
      <option value="faellig" ${f.check === 'faellig' ? 'selected' : ''}>fällig / überfällig</option>
      <option value="overdue" ${f.check === 'overdue' ? 'selected' : ''}>nur überfällig</option>
    </select>
  </form>
  <div class="rows">${list.length ? list.map((it) => itemRow(it)).join('') : emptyState(S.state.items.length ? 'Keine Treffer für diese Filter.' : 'Noch keine Geräte erfasst.', `<a class="btn btn-primary" href="#/geraet/neu">${icon('plus')} Gerät anlegen</a>`)}</div>`;

  const form = root.querySelector('[data-filters]');
  let timer;
  const apply = () => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(formData(form))) if (v) p.set(k, v);
    const qs = p.toString();
    history.replaceState(null, '', '#/geraete' + (qs ? '?' + qs : ''));
    const pos = form.q.selectionStart;
    const hadFocus = document.activeElement === form.q;
    renderItemList(root, p);
    if (hadFocus) { const q = root.querySelector('[name=q]'); q.focus(); q.setSelectionRange(pos, pos); }
  };
  form.addEventListener('change', apply);
  form.addEventListener('input', (e) => { if (e.target.name === 'q') { clearTimeout(timer); timer = setTimeout(apply, 250); } });
  form.addEventListener('submit', (e) => e.preventDefault());
}

// ---------- Detail ----------
export function renderItemDetail(root, id) {
  const it = S.item(id);
  if (!it) { root.innerHTML = emptyState('Gerät nicht gefunden.', '<a class="btn" href="#/geraete">Zur Liste</a>'); return; }
  const cat = S.category(it.categoryId);
  const c = checksOf(it);
  const loan = S.openLoan(it.id);
  const loc = S.location(it.homeLocationId);
  const parent = it.parentSetId ? S.item(it.parentSetId) : null;
  const kids = it.type === 'set' ? S.childrenOf(it.id) : [];
  const inspections = S.inspectionsOf(it.id);
  const loans = S.loansOf(it.id);
  const events = S.eventsOf(it.id);
  const block = lendBlockReasons(it, cat, S.state.settings, today());

  const primary = [];
  if (it.status === 'ausgeliehen') primary.push(`<button class="btn btn-primary btn-lg" data-act="return-item" data-id="${esc(it.id)}">${icon('in')} Zurückgeben</button>`);
  else if (it.status === 'verfuegbar') primary.push(`<button class="btn btn-primary btn-lg" data-act="lend-item" data-id="${esc(it.id)}" ${block.length ? 'disabled' : ''}>${icon('out')} Ausleihen</button>`);
  if (['defekt', 'reparatur', 'extern'].includes(it.status)) primary.push(`<button class="btn btn-primary btn-lg" data-status="verfuegbar">${icon('check')} Wieder verfügbar</button>`);

  const secondary = [
    `<button class="btn" data-act="inspect" data-id="${esc(it.id)}">${icon('check')} Prüfung erfassen</button>`,
    !['defekt', 'ausgemustert'].includes(it.status) ? `<button class="btn" data-status="defekt">${icon('alert')} Defekt melden</button>` : '',
    it.status === 'defekt' ? `<button class="btn" data-status="reparatur">${icon('wrench')} In Reparatur</button>` : '',
    it.status === 'verfuegbar' ? `<button class="btn" data-status="extern">${icon('out')} Extern prüfen lassen</button>` : '',
    `<button class="btn" data-qr>${icon('qr')} QR-Etikett</button>`,
    `<a class="btn" href="#/geraet/${esc(it.id)}/bearbeiten">${icon('edit')} Bearbeiten</a>`,
  ].join('');

  const checkCard = (kind) => {
    const k = CHECK_KINDS[kind];
    const ck = c[kind];
    if (ck.state === 'none') return `<div class="check-box is-none"><h3>${k.label}</h3><p>nicht prüfpflichtig</p></div>`;
    const txt = { ok: 'in Ordnung', soon: ck.days === 0 ? 'heute fällig' : `in ${ck.days} Tagen fällig`, overdue: `seit ${-ck.days} Tagen überfällig`, missing: ck.interval ? 'letztes Prüfdatum fehlt' : 'kein Intervall hinterlegt' }[ck.state];
    return `<div class="check-box is-${ck.state}">
      <h3>${k.label}</h3>
      <div class="check-next">${ck.next ? formatDate(ck.next) : '–'}</div>
      <p>${txt}</p>
      <dl><dt>Letzte</dt><dd>${formatDate(ck.last)}</dd><dt>Intervall</dt><dd>${ck.interval ? ck.interval + ' Monate' + (it[k.itemInterval] ? ' (gerätespezifisch)' : ' (Kategorie)') : '–'}</dd></dl>
      <button class="btn btn-sm" data-act="inspect" data-id="${esc(it.id)}" data-kind="${kind}">Erfassen</button>
    </div>`;
  };

  root.innerHTML = `
  <div class="page-head">
    <a class="back" href="#/geraete">${icon('back')} Geräte</a>
  </div>
  <section class="detail-head card">
    <div class="detail-photo" data-photo>${typeIcon(it)}</div>
    <div class="detail-title">
      <div class="inv-big">${esc(it.invNo)}</div>
      <h1>${esc(it.name)}</h1>
      <div class="badges">${statusBadge(it.status)} ${checkBadge('Kal.', c.kalibrierung)} ${checkBadge('DGUV', c.dguv)}</div>
      ${loan ? `<p class="loan-info">${icon('user')} <b>${esc(S.employee(loan.employeeId)?.name || '?')}</b>${loan.project ? ' · ' + esc(loan.project) : ''} · seit ${formatDateTime(loan.outAt)}${loan.dueAt ? ' · Rückgabe bis ' + formatDate(loan.dueAt) : ''}${loan.viaSetId ? ` · über Set ${esc(S.item(loan.viaSetId)?.invNo || '')}` : ''}</p>` : ''}
      ${it.defectNote && ['defekt', 'reparatur'].includes(it.status) ? `<p class="defect">${icon('alert')} ${esc(it.defectNote)}</p>` : ''}
      ${block.length && it.status === 'verfuegbar' ? `<p class="defect">${icon('alert')} Ausleihe gesperrt: ${esc(block.join(', '))}</p>` : ''}
    </div>
    <div class="detail-actions">${primary.join('')}<div class="btn-row">${secondary}</div></div>
  </section>

  <div class="detail-grid">
    <section class="card">
      <h2>Prüftermine</h2>
      <div class="check-grid">${checkCard('kalibrierung')}${checkCard('dguv')}</div>
    </section>
    <section class="card">
      <h2>Stammdaten</h2>
      <dl class="facts">
        <dt>Art</dt><dd>${esc(ITEM_TYPES[it.type] || it.type)}</dd>
        <dt>Kategorie</dt><dd>${esc(cat?.name || '–')}</dd>
        <dt>Hersteller / Typ</dt><dd>${esc([it.manufacturer, it.model].filter(Boolean).join(' ') || '–')}</dd>
        <dt>Seriennummer</dt><dd>${esc(it.serialNo || '–')}</dd>
        <dt>Stammplatz</dt><dd>${esc(loc?.name || '–')}</dd>
        <dt>Kaufdatum</dt><dd>${formatDate(it.purchaseDate)}</dd>
        ${it.price ? `<dt>Anschaffungspreis</dt><dd>${Number(it.price).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' })}</dd>` : ''}
        ${parent ? `<dt>Teil von Set</dt><dd><a href="#/geraet/${esc(parent.id)}">${esc(parent.invNo)} ${esc(parent.name)}</a></dd>` : ''}
        ${it.notes ? `<dt>Notizen</dt><dd class="pre">${esc(it.notes)}</dd>` : ''}
      </dl>
    </section>
  </div>

  ${it.type === 'set' ? `<section class="card"><h2>${icon('box')} Inhalt des Sets <small>${kids.length}</small></h2>
    <div class="rows">${kids.length ? kids.map((k) => itemRow(k)).join('') : '<p class="hint">Noch keine Teile zugeordnet. Beim Bearbeiten eines Geräts „Teil von Set“ wählen.</p>'}</div></section>` : ''}

  <section class="card">
    <div class="tabs" role="tablist">
      <button class="tab is-on" data-tab="insp">Prüfhistorie <small>${inspections.length}</small></button>
      <button class="tab" data-tab="loans">Ausleihen <small>${loans.length}</small></button>
      <button class="tab" data-tab="log">Verlauf <small>${events.length}</small></button>
    </div>
    <div data-pane="insp">${inspections.length ? `<table class="tbl"><thead><tr><th>Datum</th><th>Art</th><th>Ergebnis</th><th>Prüfer</th><th>Bemerkung</th><th>Anhänge</th><th></th></tr></thead><tbody>
      ${inspections.map((x) => `<tr>
        <td>${formatDate(x.date)}</td><td>${CHECK_KINDS[x.kind]?.label || x.kind}</td>
        <td>${x.result === 'bestanden' ? '<span class="badge badge-ok">bestanden</span>' : '<span class="badge badge-bad">nicht bestanden</span>'}</td>
        <td>${esc(x.inspector || '–')}</td><td>${esc(x.notes || '')}</td>
        <td>${(x.attachments || []).map((a) => `<button class="link" data-att="${esc(a.id)}">${icon('paperclip')} ${esc(a.name)}</button>`).join('<br>') || '–'}</td>
        <td><button class="icon-btn" data-del-insp="${esc(x.id)}" title="Löschen">${icon('trash')}</button></td>
      </tr>`).join('')}</tbody></table>` : '<p class="hint">Noch keine Prüfungen erfasst.</p>'}</div>
    <div data-pane="loans" hidden>${loans.length ? `<table class="tbl"><thead><tr><th>Mitarbeiter</th><th>Projekt</th><th>Ausgeliehen</th><th>Zurück</th><th>Zustand</th></tr></thead><tbody>
      ${loans.map((l) => `<tr><td>${esc(S.employee(l.employeeId)?.name || '?')}</td><td>${esc(l.project || '–')}</td><td>${formatDateTime(l.outAt)}</td><td>${l.returnedAt ? formatDateTime(l.returnedAt) : '<span class="badge badge-info">unterwegs</span>'}</td><td>${l.returnCondition === 'defekt' ? `<span class="badge badge-bad">defekt</span> ${esc(l.returnNote || '')}` : l.returnedAt ? 'OK' + (l.returnNote ? ' – ' + esc(l.returnNote) : '') : ''}</td></tr>`).join('')}
      </tbody></table>` : '<p class="hint">Noch nie ausgeliehen.</p>'}</div>
    <div data-pane="log" hidden>${events.length ? `<ul class="log">${events.map((e) => `<li><time>${formatDateTime(e.at)}</time> ${esc(e.text)}</li>`).join('')}</ul>` : '<p class="hint">Kein Verlauf.</p>'}</div>
  </section>

  <div class="danger-zone">
    ${it.status !== 'ausgemustert' ? `<button class="btn btn-ghost" data-status="ausgemustert">Ausmustern</button>` : `<button class="btn btn-ghost" data-status="verfuegbar">Wieder aktivieren</button>`}
    <button class="btn btn-ghost btn-danger-text" data-delete>${icon('trash')} Löschen</button>
  </div>`;

  // Foto laden
  if (it.photoId) {
    S.getAttachment(it.photoId).then((a) => {
      if (!a?.blob) return;
      const url = URL.createObjectURL(a.blob);
      const ph = root.querySelector('[data-photo]');
      if (ph) ph.innerHTML = `<img src="${url}" alt="Foto ${esc(it.name)}">`;
    });
  }

  root.onclick = async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.tab) {
      root.querySelectorAll('.tab').forEach((t) => t.classList.toggle('is-on', t === b));
      root.querySelectorAll('[data-pane]').forEach((p) => { p.hidden = p.dataset.pane !== b.dataset.tab; });
    }
    if (b.dataset.status) {
      const { statusDialog } = await import('./actions.js');
      if (b.dataset.status === 'verfuegbar' && it.status === 'ausgemustert') { await S.setStatus(it.id, 'verfuegbar', 'reaktiviert'); return; }
      statusDialog(it.id, b.dataset.status);
    }
    if (b.hasAttribute('data-qr')) labelPreview(it);
    if (b.dataset.att) openAttachment(b.dataset.att);
    if (b.dataset.delInsp) {
      if (await confirmDialog('Diese Prüfung inkl. Anhängen löschen?', { okLabel: 'Löschen', danger: true })) { await S.deleteInspection(b.dataset.delInsp); toast('Prüfung gelöscht'); }
    }
    if (b.hasAttribute('data-delete')) {
      if (await confirmDialog(`„${it.invNo} ${it.name}“ endgültig löschen – inkl. Prüf- und Ausleihhistorie? Tipp: „Ausmustern“ behält die Historie.`, { okLabel: 'Endgültig löschen', danger: true })) {
        await S.deleteItem(it.id);
        toast('Gerät gelöscht');
        location.hash = '#/geraete';
      }
    }
  };
}

async function openAttachment(id) {
  const a = await S.getAttachment(id);
  if (!a?.blob) { toast('Anhang nicht gefunden', 'bad'); return; }
  const url = URL.createObjectURL(a.blob);
  const w = window.open(url, '_blank');
  if (!w) download(a.name, a.blob);
}

function labelPreview(it) {
  modal('QR-Etikett', `
    <div class="label-preview">${labelHtml(it)}</div>
    <p class="hint">Mit der Handy-Kamera gescannt öffnet der Code direkt dieses Gerät in der App.</p>
    <div class="form-actions"><a class="btn" href="#/etiketten?ids=${esc(it.id)}" data-close>Mehrere drucken</a><button class="btn btn-primary" data-print>${icon('print')} Drucken</button></div>`,
  (root) => {
    root.querySelector('[data-print]').addEventListener('click', () => {
      location.hash = `#/etiketten?ids=${encodeURIComponent(it.id)}&print=1`;
      root.closest('.modal-backdrop').querySelector('[data-close]').click();
    });
  });
}

export function labelHtml(it) {
  const company = S.state.settings.companyName || '';
  return `<div class="label">
    <div class="label-qr">${qrSvg(qrTarget(it.invNo))}</div>
    <div class="label-text">
      <div class="label-inv">${esc(it.invNo)}</div>
      <div class="label-name">${esc(it.name)}</div>
      <div class="label-co">${esc(company)}</div>
    </div>
  </div>`;
}

// ---------- Formular ----------
export function renderItemForm(root, id) {
  const it = id ? S.item(id) : null;
  if (id && !it) { root.innerHTML = emptyState('Gerät nicht gefunden.'); return; }
  const d = it || { invNo: S.suggestInvNo(), type: 'messgeraet', homeLocationId: S.state.locations.find((l) => l.type === 'werkstatt')?.id || '' };
  const sets = S.state.items.filter((x) => x.type === 'set' && x.id !== d.id);

  root.innerHTML = `
  <div class="page-head"><a class="back" href="${it ? '#/geraet/' + esc(it.id) : '#/geraete'}">${icon('back')} Zurück</a><h1>${it ? 'Gerät bearbeiten' : 'Neues Gerät'}</h1></div>
  <form class="card form" data-f>
    <fieldset>
      <legend>Allgemein</legend>
      <div class="grid3">
        <label>Inventar-Nr. *<input name="invNo" value="${esc(d.invNo)}" required></label>
        <label class="span2">Bezeichnung *<input name="name" value="${esc(d.name || '')}" required placeholder="z. B. Installationstester Benning IT 130"></label>
        <label>Art<select name="type">${Object.entries(ITEM_TYPES).map(([k, v]) => `<option value="${k}" ${d.type === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <label>Kategorie<select name="categoryId">${options(S.state.categories, d.categoryId, { empty: '– keine –' })}</select></label>
        <label>Stammplatz<select name="homeLocationId">${options(S.state.locations, d.homeLocationId, { empty: '– keiner –' })}</select></label>
        <label>Hersteller<input name="manufacturer" value="${esc(d.manufacturer || '')}"></label>
        <label>Typ / Modell<input name="model" value="${esc(d.model || '')}"></label>
        <label>Seriennummer<input name="serialNo" value="${esc(d.serialNo || '')}"></label>
        <label>Kaufdatum<input type="date" name="purchaseDate" value="${esc(d.purchaseDate || '')}"></label>
        <label>Anschaffungspreis (€)<input type="number" step="0.01" min="0" name="price" data-num value="${d.price ?? ''}"></label>
        <label data-setwrap>Teil von Set<select name="parentSetId">${options(sets, d.parentSetId, { empty: '– kein Set –', label: (s) => `${s.invNo} ${s.name}` })}</select></label>
      </div>
      <label>Notizen<textarea name="notes" rows="2">${esc(d.notes || '')}</textarea></label>
    </fieldset>
    <fieldset>
      <legend>Prüfungen</legend>
      <p class="hint" data-catinfo></p>
      ${Object.entries(CHECK_KINDS).map(([kind, k]) => `
      <div class="check-edit">
        <label class="switch"><input type="checkbox" name="${k.itemFlag}" ${d[k.itemFlag] ? 'checked' : ''}><span>${k.label} erforderlich</span></label>
        <div class="grid2" data-dep="${k.itemFlag}">
          <label>Letzte ${k.label}<input type="date" name="${k.lastField}" value="${esc(d[k.lastField] || '')}"></label>
          <label>Eigenes Intervall (Monate)<input type="number" min="1" max="120" name="${k.itemInterval}" data-num value="${d[k.itemInterval] ?? ''}" data-ph="${kind}"></label>
        </div>
      </div>`).join('')}
      <p class="hint">Weitere Prüfungen mit Protokoll/Zertifikat erfasst du in der Geräteansicht über „Prüfung erfassen“ – das Datum hier wird dann automatisch aktualisiert.</p>
    </fieldset>
    <fieldset>
      <legend>Foto</legend>
      <label class="file-label">${icon('camera')} Foto aufnehmen / auswählen<input type="file" name="photo" accept="image/*"></label>
      ${it?.photoId ? '<label class="switch"><input type="checkbox" name="removePhoto"><span>Vorhandenes Foto entfernen</span></label>' : ''}
    </fieldset>
    <div class="form-actions sticky-actions">
      <a class="btn" href="${it ? '#/geraet/' + esc(it.id) : '#/geraete'}">Abbrechen</a>
      <button class="btn btn-primary btn-lg">Speichern</button>
    </div>
  </form>`;

  const f = root.querySelector('[data-f]');
  const sync = (catChanged = false) => {
    const v = formData(f);
    const cat = S.category(v.categoryId);
    root.querySelector('[data-setwrap]').hidden = v.type === 'set';
    for (const [kind, k] of Object.entries(CHECK_KINDS)) {
      const catIv = cat?.[k.catInterval];
      if (catChanged && !it && catIv) f[k.itemFlag].checked = true;
      root.querySelector(`[data-dep="${k.itemFlag}"]`).hidden = !f[k.itemFlag].checked;
      f[k.itemInterval].placeholder = catIv ? `Standard: ${catIv}` : 'kein Standard';
    }
    root.querySelector('[data-catinfo]').textContent = cat
      ? `Kategorie „${cat.name}“: Kalibrierung ${cat.calibIntervalMonths ? cat.calibIntervalMonths + ' Monate' : '–'}, DGUV ${cat.dguvIntervalMonths ? cat.dguvIntervalMonths + ' Monate' : '–'}. Eigenes Intervall nur eintragen, wenn es abweicht.`
      : 'Ohne Kategorie bitte das Intervall direkt am Gerät eintragen.';
  };
  f.addEventListener('change', (e) => sync(e.target.name === 'categoryId'));
  sync();

  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = formData(f);
    const dup = S.state.items.find((x) => x.invNo.toLowerCase() === v.invNo.toLowerCase() && x.id !== it?.id);
    if (dup) { toast(`Inventar-Nr. ${v.invNo} ist schon vergeben (${dup.name})`, 'bad'); return; }
    const { removePhoto, ...data } = v;
    if (data.type === 'set') data.parentSetId = null;
    for (const k of Object.values(CHECK_KINDS)) {
      if (!data[k.itemFlag]) { data[k.lastField] = data[k.lastField] || null; }
      if (data[k.itemInterval] && data[k.itemInterval] === S.category(data.categoryId)?.[k.catInterval]) data[k.itemInterval] = null;
    }
    const saved = await S.saveItem({ ...(it ? { id: it.id } : {}), ...data });
    const photo = f.photo.files[0];
    if (photo) await S.setItemPhoto(saved.id, photo);
    else if (removePhoto) await S.setItemPhoto(saved.id, null);
    toast('Gespeichert');
    location.hash = '#/geraet/' + saved.id;
  });
}

export { effectiveInterval };
