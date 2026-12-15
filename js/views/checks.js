import * as S from '../store.js';
import { esc, download } from '../ui.js';
import { icon } from '../icons.js';
import { CHECK_KINDS, formatDate, toCSV } from '../model.js';
import { checksOf, emptyState } from './common.js';

const STATE_TXT = { overdue: 'überfällig', soon: 'bald fällig', missing: 'Datum/Intervall fehlt', ok: 'OK' };
const STATE_TONE = { overdue: 'bad', soon: 'warn', missing: 'warn', ok: 'ok' };

function collect(kindFilter, stateFilter) {
  const rows = [];
  for (const it of S.state.items) {
    if (it.status === 'ausgemustert') continue;
    const c = checksOf(it);
    for (const kind of Object.keys(CHECK_KINDS)) {
      if (kindFilter && kind !== kindFilter) continue;
      const ck = c[kind];
      if (ck.state === 'none') continue;
      if (stateFilter === 'faellig' && !['overdue', 'soon', 'missing'].includes(ck.state)) continue;
      rows.push({ it, kind, ck });
    }
  }
  const sev = { overdue: 0, missing: 1, soon: 2, ok: 3 };
  rows.sort((a, b) => sev[a.ck.state] - sev[b.ck.state] || (a.ck.next || '9999').localeCompare(b.ck.next || '9999'));
  return rows;
}

export function renderChecks(root, params) {
  const kind = params.get('kind') || '';
  const st = params.get('state') ?? 'faellig';
  const rows = collect(kind, st);

  root.innerHTML = `
  <div class="page-head">
    <h1>Prüfplan <small>${rows.length}</small></h1>
    <div class="head-actions no-print">
      <button class="btn" data-csv>${icon('download')} Excel (CSV)</button>
      <button class="btn" onclick="window.print()">${icon('print')} Drucken / PDF</button>
    </div>
  </div>
  <form class="filters no-print" data-f>
    <select name="kind"><option value="">Alle Prüfarten</option>${Object.entries(CHECK_KINDS).map(([k, v]) => `<option value="${k}" ${kind === k ? 'selected' : ''}>${v.label}</option>`).join('')}</select>
    <select name="state"><option value="faellig" ${st === 'faellig' ? 'selected' : ''}>fällig in ${S.state.settings.warnDays} Tagen + überfällig</option><option value="alle" ${st === 'alle' ? 'selected' : ''}>alle prüfpflichtigen Geräte</option></select>
  </form>
  <div class="print-only print-title">${esc(S.state.settings.companyName)} – Prüfplan ${kind ? CHECK_KINDS[kind].label : 'Kalibrierung & DGUV'} – Stand ${formatDate(new Date().toISOString())}</div>
  ${rows.length ? `<div class="card table-wrap"><table class="tbl tbl-checks">
    <thead><tr><th>Status</th><th>Inv.-Nr.</th><th>Gerät</th><th>Seriennr.</th><th>Prüfart</th><th>Letzte</th><th>Intervall</th><th>Nächste</th><th>Wo</th><th class="no-print"></th></tr></thead>
    <tbody>${rows.map(({ it, kind: k, ck }) => {
    const loan = S.openLoan(it.id);
    const where = loan ? `bei ${S.employee(loan.employeeId)?.name || '?'}` : (S.location(it.homeLocationId)?.name || '');
    return `<tr class="st-${ck.state}">
      <td><span class="badge badge-${STATE_TONE[ck.state]}">${STATE_TXT[ck.state]}${ck.state === 'overdue' ? ` (${-ck.days} T.)` : ck.state === 'soon' ? (ck.days === 0 ? ' (heute)' : ` (${ck.days} T.)`) : ''}</span></td>
      <td class="nowrap"><a href="#/geraet/${esc(it.id)}">${esc(it.invNo)}</a></td>
      <td>${esc(it.name)}</td><td>${esc(it.serialNo || '')}</td>
      <td>${CHECK_KINDS[k].label}</td><td>${formatDate(ck.last)}</td><td>${ck.interval ? ck.interval + ' Mon.' : '–'}</td>
      <td><b>${formatDate(ck.next)}</b></td><td>${esc(where)}</td>
      <td class="no-print"><button class="btn btn-sm" data-act="inspect" data-id="${esc(it.id)}" data-kind="${k}">Erfassen</button></td>
    </tr>`;
  }).join('')}</tbody></table></div>` : emptyState(st === 'faellig' ? 'Nichts fällig – alles im grünen Bereich.' : 'Keine prüfpflichtigen Geräte.')}`;

  const f = root.querySelector('[data-f]');
  f.addEventListener('change', () => {
    const p = new URLSearchParams();
    if (f.kind.value) p.set('kind', f.kind.value);
    p.set('state', f.state.value);
    location.hash = '#/pruefungen?' + p;
  });
  root.querySelector('[data-csv]').addEventListener('click', () => {
    const data = [['Status', 'Inventar-Nr.', 'Gerät', 'Hersteller', 'Typ', 'Seriennr.', 'Kategorie', 'Prüfart', 'Letzte Prüfung', 'Intervall (Monate)', 'Nächste Prüfung', 'Tage bis fällig', 'Aufenthalt']];
    for (const { it, kind: k, ck } of rows) {
      const loan = S.openLoan(it.id);
      data.push([STATE_TXT[ck.state], it.invNo, it.name, it.manufacturer, it.model, it.serialNo, S.category(it.categoryId)?.name, CHECK_KINDS[k].label,
        formatDate(ck.last), ck.interval, formatDate(ck.next), ck.days, loan ? 'bei ' + (S.employee(loan.employeeId)?.name || '?') : S.location(it.homeLocationId)?.name]);
    }
    download(`Pruefplan_${new Date().toISOString().slice(0, 10)}.csv`, toCSV(data), 'text/csv;charset=utf-8');
  });
}
