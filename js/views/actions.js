// Dialoge für Ausleihe, Rückgabe, Defekt, Status und Prüfungen.
import * as S from '../store.js';
import { lendBlockReasons, matchesSearch, addDays, addMonths, CHECK_KINDS, formatDate, effectiveInterval } from '../model.js';
import { modal, esc, toast, formData, options } from '../ui.js';
import { icon } from '../icons.js';
import { today, activeEmployees, sortItems } from './common.js';
import { scanOnce } from '../scanner.js';

// ---------- Ausleihen ----------
export async function lendDialog(preIds = []) {
  const sel = new Set(preIds);
  let empId = null;
  const settings = S.state.settings;
  const due = addDays(today(), settings.defaultLoanDays || 14);
  const emps = activeEmployees();

  const content = `
    <div class="step">
      <h3><span class="step-no">1</span> Was wird ausgeliehen?</h3>
      <div class="chips" data-chips></div>
      <div class="search-line">
        <input type="search" placeholder="Suchen: Nr., Name, Hersteller …" data-q>
        <button type="button" class="btn" data-scan>${icon('scan')} Scannen</button>
      </div>
      <div class="pick-list" data-list></div>
    </div>
    <div class="step">
      <h3><span class="step-no">2</span> Wer nimmt es mit?</h3>
      ${emps.length ? `<div class="emp-grid">${emps.map((e) => `<button type="button" class="emp-btn" data-emp="${esc(e.id)}">${esc(e.name)}</button>`).join('')}</div>`
    : `<p class="hint">Noch keine Mitarbeiter angelegt – bitte zuerst unter <a href="#/stammdaten" data-close>Stammdaten</a> erfassen.</p>`}
    </div>
    <div class="step">
      <h3><span class="step-no">3</span> Wofür und wie lange?</h3>
      <div class="grid2">
        <label>Baustelle / Projekt<input name="project" list="dl-projects" placeholder="optional"></label>
        <label>Rückgabe geplant bis<input type="date" name="dueAt" value="${due}"></label>
      </div>
      <datalist id="dl-projects">${[...new Set(S.state.loans.map((l) => l.project).filter(Boolean))].slice(-30).map((p) => `<option value="${esc(p)}">`).join('')}</datalist>
    </div>
    <div class="form-actions sticky-actions">
      <button class="btn" data-close>Abbrechen</button>
      <button class="btn btn-primary btn-lg" data-go disabled>${icon('out')} Ausleihen</button>
    </div>`;

  return modal('Ausleihen', content, (root, close) => {
    const q = root.querySelector('[data-q]');
    const list = root.querySelector('[data-list]');
    const chips = root.querySelector('[data-chips]');
    const go = root.querySelector('[data-go]');

    const blockOf = (it) => lendBlockReasons(it, S.category(it.categoryId), settings, today());

    function renderChips() {
      chips.innerHTML = [...sel].map((id) => {
        const it = S.item(id);
        if (!it) return '';
        const kids = it.type === 'set' ? S.childrenOf(id).length : 0;
        return `<span class="chip">${esc(it.invNo)} ${esc(it.name)}${kids ? ` (+${kids} Teile)` : ''}<button type="button" data-unsel="${esc(id)}" aria-label="entfernen">✕</button></span>`;
      }).join('') || '<span class="hint">Noch nichts gewählt.</span>';
      go.disabled = !sel.size || !empId;
      go.innerHTML = `${icon('out')} Ausleihen${sel.size ? ` (${sel.size})` : ''}`;
    }

    function renderList() {
      const term = q.value.trim();
      const cands = sortItems(S.state.items.filter((it) => it.status !== 'ausgemustert' && !sel.has(it.id)
        && matchesSearch(it, term, S.category(it.categoryId)?.name)));
      const shown = cands.filter((it) => term || it.status === 'verfuegbar').slice(0, 40);
      list.innerHTML = shown.map((it) => {
        const why = blockOf(it);
        return `<button type="button" class="pick ${why.length ? 'is-blocked' : ''}" data-pick="${esc(it.id)}" ${why.length ? 'disabled' : ''}>
          <span><b>${esc(it.invNo)}</b> ${esc(it.name)}${it.parentSetId ? ' <small>(Teil eines Sets)</small>' : ''}</span>
          ${why.length ? `<small class="why">${icon('alert')} ${esc(why.join(', '))}</small>` : ''}
        </button>`;
      }).join('') || '<p class="hint">Keine passenden Geräte.</p>';
    }

    function add(it) {
      const why = blockOf(it);
      if (why.length) { toast(`${it.invNo}: ${why.join(', ')}`, 'bad'); return; }
      sel.add(it.id);
      renderChips(); renderList();
    }

    q.addEventListener('input', renderList);
    root.addEventListener('click', async (e) => {
      const t = e.target.closest('button');
      if (!t) return;
      if (t.dataset.pick) add(S.item(t.dataset.pick));
      if (t.dataset.unsel) { sel.delete(t.dataset.unsel); renderChips(); renderList(); }
      if (t.dataset.emp) {
        empId = t.dataset.emp;
        root.querySelectorAll('.emp-btn').forEach((b) => b.classList.toggle('is-on', b.dataset.emp === empId));
        renderChips();
      }
      if (t.hasAttribute('data-scan')) {
        const inv = await scanOnce();
        if (!inv) return;
        const it = S.itemByInvNo(inv);
        if (!it) toast(`Unbekannter Code: ${inv}`, 'bad'); else add(it);
      }
      if (t.hasAttribute('data-go')) {
        const project = root.querySelector('[name=project]').value.trim();
        const dueAt = root.querySelector('[name=dueAt]').value || null;
        await S.lend({ itemIds: [...sel], employeeId: empId, project, dueAt });
        toast(`${sel.size} ausgeliehen an ${S.employee(empId)?.name}`);
        close(true);
      }
    });
    renderChips(); renderList();
  }, { wide: true });
}

// ---------- Rückgabe ----------
export async function returnDialog(itemId = null) {
  if (itemId) return returnOne(itemId);
  // Auswahl aus allen ausgeliehenen Geräten (Set-Teile, die über das Set laufen, ausblenden)
  const open = S.state.loans.filter((l) => !l.returnedAt && !l.viaSetId);
  const byEmp = new Map();
  for (const l of open) {
    if (!byEmp.has(l.employeeId)) byEmp.set(l.employeeId, []);
    byEmp.get(l.employeeId).push(l);
  }
  const content = open.length ? `
    <div class="search-line"><input type="search" placeholder="Suchen …" data-q><button type="button" class="btn" data-scan>${icon('scan')} Scannen</button></div>
    <div data-groups>${[...byEmp].map(([eid, ls]) => `
      <div class="group" data-group>
        <h3>${icon('user')} ${esc(S.employee(eid)?.name || '?')}</h3>
        ${ls.map((l) => { const it = S.item(l.itemId); return it ? `<button type="button" class="pick" data-ret="${esc(it.id)}" data-text="${esc((it.invNo + ' ' + it.name + ' ' + (l.project || '')).toLowerCase())}"><span><b>${esc(it.invNo)}</b> ${esc(it.name)}</span><small>${esc(l.project || '')} · seit ${formatDate(l.outAt)}</small></button>` : ''; }).join('')}
      </div>`).join('')}</div>` : '<p class="hint">Aktuell ist nichts ausgeliehen.</p>';
  const chosen = await modal('Zurückgeben', content, (root, close) => {
    root.querySelector('[data-q]')?.addEventListener('input', (e) => {
      const v = e.target.value.toLowerCase();
      root.querySelectorAll('[data-ret]').forEach((b) => { b.hidden = !b.dataset.text.includes(v); });
    });
    root.addEventListener('click', async (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.ret) close(b.dataset.ret);
      if (b.hasAttribute('data-scan')) {
        const inv = await scanOnce();
        const it = inv && S.itemByInvNo(inv);
        if (!inv) return;
        if (!it) toast(`Unbekannter Code: ${inv}`, 'bad');
        else if (it.status !== 'ausgeliehen') toast(`${it.invNo} ist nicht ausgeliehen`, 'bad');
        else close(it.id);
      }
    });
  }, { wide: true });
  if (chosen) return returnOne(chosen);
}

async function returnOne(itemId) {
  const it = S.item(itemId);
  const loan = S.openLoan(itemId);
  if (!it || !loan) { toast('Gerät ist nicht ausgeliehen', 'bad'); return; }
  const kids = it.type === 'set' ? S.childrenOf(it.id).filter((c) => S.openLoan(c.id)?.viaSetId === it.id) : [];
  const content = `
    <p class="lead"><b>${esc(it.invNo)}</b> ${esc(it.name)}<br><small>bei ${esc(S.employee(loan.employeeId)?.name || '?')}${loan.project ? ' · ' + esc(loan.project) : ''} · seit ${formatDate(loan.outAt)}</small></p>
    ${kids.length ? `<div class="note">Set-Inhalt wird mit zurückgegeben – bitte auf Vollständigkeit prüfen:<ul>${kids.map((k) => `<li>${esc(k.invNo)} ${esc(k.name)}</li>`).join('')}</ul></div>` : ''}
    <form data-f>
      <div class="seg">
        <label><input type="radio" name="condition" value="ok" checked><span>${icon('check')} In Ordnung</span></label>
        <label><input type="radio" name="condition" value="defekt"><span>${icon('alert')} Defekt / Mangel</span></label>
      </div>
      <label>Bemerkung<textarea name="note" rows="2" placeholder="z. B. Messleitung fehlt, Akku schwach …"></textarea></label>
      <div class="form-actions">
        <button type="button" class="btn" data-close>Abbrechen</button>
        <button class="btn btn-primary btn-lg">${icon('in')} Zurückgeben</button>
      </div>
    </form>`;
  return modal('Rückgabe', content, (root, close) => {
    const f = root.querySelector('[data-f]');
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const d = formData(f);
      if (d.condition === 'defekt' && !d.note) { toast('Bitte den Mangel kurz beschreiben', 'bad'); return; }
      await S.giveBack(itemId, d);
      toast(d.condition === 'defekt' ? 'Zurückgegeben und als defekt markiert' : 'Zurückgegeben', d.condition === 'defekt' ? 'warn' : 'ok');
      close(true);
    });
  });
}

// ---------- Status ändern (Defekt, Reparatur, Extern, Verfügbar, Ausmustern) ----------
const STATUS_DLG = {
  defekt: { title: 'Defekt melden', label: 'Was ist kaputt?', required: true, btn: 'Als defekt melden', cls: 'btn-danger' },
  reparatur: { title: 'In Reparatur geben', label: 'Bemerkung (z. B. an wen)', btn: 'In Reparatur' },
  extern: { title: 'Zur externen Prüfung / Kalibrierung', label: 'Bemerkung (z. B. Kalibrierdienst, Auftrags-Nr.)', btn: 'Als extern markieren' },
  verfuegbar: { title: 'Wieder verfügbar', label: 'Bemerkung (z. B. repariert)', btn: 'Wieder verfügbar' },
  ausgemustert: { title: 'Gerät ausmustern', label: 'Grund', required: true, btn: 'Ausmustern', cls: 'btn-danger' },
};

export async function statusDialog(itemId, status) {
  const it = S.item(itemId);
  const cfg = STATUS_DLG[status];
  if (it.status === 'ausgeliehen' && status !== 'defekt') { toast('Bitte zuerst zurückgeben', 'bad'); return; }
  const content = `
    <p class="lead"><b>${esc(it.invNo)}</b> ${esc(it.name)}</p>
    <form data-f>
      <label>${esc(cfg.label)}<textarea name="note" rows="3" ${cfg.required ? 'required' : ''}></textarea></label>
      ${it.status === 'ausgeliehen' ? '<p class="hint">Das Gerät ist noch ausgeliehen – es wird dabei als zurückgegeben (defekt) gebucht.</p>' : ''}
      <div class="form-actions">
        <button type="button" class="btn" data-close>Abbrechen</button>
        <button class="btn ${cfg.cls || 'btn-primary'}">${esc(cfg.btn)}</button>
      </div>
    </form>`;
  return modal(cfg.title, content, (root, close) => {
    const f = root.querySelector('[data-f]');
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const { note } = formData(f);
      if (it.status === 'ausgeliehen' && status === 'defekt') await S.giveBack(itemId, { condition: 'defekt', note });
      else await S.setStatus(itemId, status, note);
      toast('Gespeichert');
      close(true);
    });
  });
}

// ---------- Prüfung erfassen ----------
export async function inspectionDialog(itemId, kind = null) {
  const it = S.item(itemId);
  const cat = S.category(it.categoryId);
  const defKind = kind || (it.calibRequired ? 'kalibrierung' : 'dguv');
  const inspectors = [...new Set([...S.state.employees.map((e) => e.name), ...S.state.inspections.map((i) => i.inspector)].filter(Boolean))];
  const content = `
    <p class="lead"><b>${esc(it.invNo)}</b> ${esc(it.name)}</p>
    <form data-f>
      <div class="grid2">
        <label>Art der Prüfung<select name="kind">${Object.entries(CHECK_KINDS).map(([k, v]) => `<option value="${k}" ${k === defKind ? 'selected' : ''}>${v.label}</option>`).join('')}</select></label>
        <label>Prüfdatum<input type="date" name="date" value="${today()}" required></label>
        <label>Prüfer / Firma<input name="inspector" list="dl-insp" placeholder="z. B. Kalibrierdienst XY"></label>
        <label>Ergebnis<select name="result"><option value="bestanden">Bestanden</option><option value="nicht_bestanden">Nicht bestanden</option></select></label>
      </div>
      <datalist id="dl-insp">${inspectors.map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
      <label>Bemerkung / Zertifikat-Nr.<textarea name="notes" rows="2"></textarea></label>
      <label class="file-label">${icon('paperclip')} Protokoll / Zertifikat anhängen (PDF oder Foto)
        <input type="file" name="files" multiple accept="application/pdf,image/*">
      </label>
      <div class="file-list" data-files></div>
      <p class="note" data-next></p>
      <div class="form-actions">
        <button type="button" class="btn" data-close>Abbrechen</button>
        <button class="btn btn-primary">Prüfung speichern</button>
      </div>
    </form>`;
  return modal('Prüfung erfassen', content, (root, close) => {
    const f = root.querySelector('[data-f]');
    const fileIn = f.querySelector('[name=files]');
    const nextEl = root.querySelector('[data-next]');
    const upd = () => {
      const d = formData(f);
      const iv = effectiveInterval(it, cat, d.kind);
      nextEl.innerHTML = d.result === 'nicht_bestanden'
        ? `${icon('alert')} Das Gerät wird als <b>defekt</b> markiert.`
        : iv ? `Nächste ${CHECK_KINDS[d.kind].label}: <b>${formatDate(addMonths(d.date, iv))}</b> (Intervall ${iv} Monate)`
          : `${icon('alert')} Für diese Prüfart ist kein Intervall hinterlegt (Kategorie oder Gerät).`;
    };
    f.addEventListener('input', upd);
    f.addEventListener('change', upd);
    fileIn.addEventListener('change', () => {
      root.querySelector('[data-files]').innerHTML = [...fileIn.files].map((x) => `<span class="chip">${esc(x.name)}</span>`).join('');
    });
    upd();
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const d = formData(f);
      const files = [];
      for (const file of fileIn.files) files.push(await S.downscaleImage(file).then((b) => (b === file ? file : new File([b], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }))));
      await S.addInspection({ itemId, ...d, files });
      toast('Prüfung gespeichert');
      close(true);
    });
  });
}

export { options };
