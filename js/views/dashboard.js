import * as S from '../store.js';
import { esc, statusBadge } from '../ui.js';
import { icon } from '../icons.js';
import { formatDate, loanOverdue, CHECK_KINDS, diffDays } from '../model.js';
import { checksOf, today, emptyState } from './common.js';

export function renderDashboard(root) {
  const items = S.state.items.filter((i) => i.status !== 'ausgemustert');
  const t = today();
  const open = S.state.loans.filter((l) => !l.returnedAt);
  const topOpen = open.filter((l) => !l.viaSetId);
  const due = [];
  for (const it of items) {
    const c = checksOf(it);
    for (const kind of Object.keys(CHECK_KINDS)) {
      const ck = c[kind];
      if (ck.state === 'overdue' || ck.state === 'soon' || ck.state === 'missing') due.push({ it, kind, ck });
    }
  }
  const sev = { overdue: 0, missing: 1, soon: 2 };
  due.sort((a, b) => sev[a.ck.state] - sev[b.ck.state] || (a.ck.next || '').localeCompare(b.ck.next || ''));
  const overdueCount = due.filter((d) => d.ck.state === 'overdue').length;
  const soonCount = due.filter((d) => d.ck.state === 'soon').length;
  const broken = items.filter((i) => ['defekt', 'reparatur', 'extern'].includes(i.status));
  const lateLoans = topOpen.filter((l) => loanOverdue(l, t));

  // Unterwegs nach Mitarbeiter gruppieren
  const byEmp = new Map();
  for (const l of topOpen) {
    if (!byEmp.has(l.employeeId)) byEmp.set(l.employeeId, []);
    byEmp.get(l.employeeId).push(l);
  }
  const groups = [...byEmp].sort((a, b) => (S.employee(a[0])?.name || '').localeCompare(S.employee(b[0])?.name || '', 'de'));

  root.innerHTML = `
  <section class="quick">
    <button class="quick-btn q-scan" data-act="scan">${icon('scan')}<span>Scannen</span></button>
    <button class="quick-btn q-out" data-act="lend">${icon('out')}<span>Ausleihen</span></button>
    <button class="quick-btn q-in" data-act="return">${icon('in')}<span>Zurückgeben</span></button>
  </section>

  <section class="kpis">
    <a class="kpi" href="#/geraete"><b>${items.length}</b><span>Geräte</span></a>
    <a class="kpi kpi-info" href="#/geraete?status=ausgeliehen"><b>${topOpen.length}</b><span>unterwegs</span></a>
    <a class="kpi ${overdueCount ? 'kpi-bad' : ''}" href="#/pruefungen"><b>${overdueCount}</b><span>Prüfung überfällig</span></a>
    <a class="kpi ${soonCount ? 'kpi-warn' : ''}" href="#/pruefungen"><b>${soonCount}</b><span>bald fällig (${S.state.settings.warnDays} T.)</span></a>
    <a class="kpi ${broken.length ? 'kpi-warn' : ''}" href="#/geraete?status=gesperrt"><b>${broken.length}</b><span>defekt / extern</span></a>
  </section>

  <div class="dash-grid">
    <section class="card">
      <h2>${icon('user')} Wer hat was?</h2>
      ${groups.length ? groups.map(([eid, ls]) => `
        <div class="who">
          <h3>${esc(S.employee(eid)?.name || 'Unbekannt')} <small>${ls.length} ${ls.length === 1 ? 'Gerät' : 'Geräte'}</small></h3>
          ${ls.sort((a, b) => a.outAt.localeCompare(b.outAt)).map((l) => {
    const it = S.item(l.itemId);
    if (!it) return '';
    const over = loanOverdue(l, t);
    const kids = it.type === 'set' ? S.childrenOf(it.id).length : 0;
    return `<div class="who-row ${over ? 'is-over' : ''}">
              <a href="#/geraet/${esc(it.id)}"><b>${esc(it.invNo)}</b> ${esc(it.name)}${kids ? ` <small>(+${kids})</small>` : ''}
                <small>${l.project ? esc(l.project) + ' · ' : ''}seit ${formatDate(l.outAt)}${l.dueAt ? ' · bis ' + formatDate(l.dueAt) : ''}${over ? ` · ${-diffDays(t, l.dueAt)} T. überfällig` : ''}</small></a>
              <button class="btn btn-sm" data-ret="${esc(it.id)}">${icon('in')} Zurück</button>
            </div>`;
  }).join('')}
        </div>`).join('') : emptyState('Alles da – aktuell ist nichts ausgeliehen.')}
    </section>

    <section class="card">
      <h2>${icon('check')} Prüfungen fällig</h2>
      ${due.length ? `<div class="mini-list">${due.slice(0, 12).map(({ it, kind, ck }) => `
        <a class="mini-row" href="#/geraet/${esc(it.id)}">
          <span class="dot dot-${ck.state === 'overdue' ? 'bad' : 'warn'}"></span>
          <span class="mini-main"><b>${esc(it.invNo)}</b> ${esc(it.name)}<small>${CHECK_KINDS[kind].label}${ck.next ? ' · ' + formatDate(ck.next) : ' · Datum fehlt'}</small></span>
          ${it.status === 'ausgeliehen' ? '<span class="badge badge-info">unterwegs</span>' : ''}
        </a>`).join('')}</div>
        ${due.length > 12 ? `<a class="more" href="#/pruefungen">Alle ${due.length} anzeigen →</a>` : ''}`
    : emptyState('Keine Prüfungen in den nächsten Tagen fällig.')}

      ${lateLoans.length ? `<h2 class="mt">${icon('alert')} Rückgabe überfällig</h2>
        <div class="mini-list">${lateLoans.map((l) => { const it = S.item(l.itemId); return it ? `<a class="mini-row" href="#/geraet/${esc(it.id)}"><span class="dot dot-bad"></span><span class="mini-main"><b>${esc(it.invNo)}</b> ${esc(it.name)}<small>${esc(S.employee(l.employeeId)?.name || '?')} · fällig ${formatDate(l.dueAt)}</small></span></a>` : ''; }).join('')}</div>` : ''}

      ${broken.length ? `<h2 class="mt">${icon('wrench')} Defekt / Reparatur / extern</h2>
        <div class="mini-list">${broken.map((it) => `<a class="mini-row" href="#/geraet/${esc(it.id)}"><span class="mini-main"><b>${esc(it.invNo)}</b> ${esc(it.name)}${it.defectNote ? `<small>${esc(it.defectNote)}</small>` : ''}</span>${statusBadge(it.status)}</a>`).join('')}</div>` : ''}
    </section>
  </div>
  ${!S.state.items.length ? `<section class="card welcome">
    <h2>Willkommen!</h2>
    <p>Noch keine Geräte erfasst. Lege zuerst unter <a href="#/stammdaten">Stammdaten</a> Kategorien (mit Prüfintervallen), Mitarbeiter und Standorte an – oder lade zum Ausprobieren Beispieldaten.</p>
    <div class="form-actions left"><a class="btn btn-primary" href="#/geraet/neu">${icon('plus')} Erstes Gerät anlegen</a><button class="btn" data-act="demo">Beispieldaten laden</button></div>
  </section>` : ''}`;
}
