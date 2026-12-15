import { state, category, employee, openLoan, location, item as getItem } from '../store.js';
import { itemChecks, todayStr, ITEM_TYPES, formatDate, loanOverdue } from '../model.js';
import { esc, statusBadge, checkBadge } from '../ui.js';
import { icon } from '../icons.js';

export const today = () => todayStr();

export function checksOf(it) {
  return itemChecks(it, category(it.categoryId), today(), Number(state.settings.warnDays) || 30);
}

export function holderLine(it) {
  const l = openLoan(it.id);
  if (!l) return '';
  const emp = employee(l.employeeId);
  const over = loanOverdue(l, today());
  return `<span class="holder ${over ? 'is-over' : ''}">${icon('user')} ${esc(emp?.name || '?')}${l.project ? ' · ' + esc(l.project) : ''}${l.dueAt ? ` · bis ${formatDate(l.dueAt)}` : ''}</span>`;
}

export function typeIcon(it) {
  return icon(it.type === 'set' ? 'box' : it.type === 'messgeraet' ? 'check' : 'wrench');
}

/** Kompakte Zeile für Listen. */
export function itemRow(it, { action = '' } = {}) {
  const c = checksOf(it);
  const cat = category(it.categoryId);
  const loc = location(it.homeLocationId);
  const parent = it.parentSetId ? getItem(it.parentSetId) : null;
  return `
  <a class="row" href="#/geraet/${esc(it.id)}">
    <div class="row-ico">${typeIcon(it)}</div>
    <div class="row-main">
      <div class="row-title"><span class="inv">${esc(it.invNo)}</span> ${esc(it.name)}</div>
      <div class="row-sub">${esc(cat?.name || ITEM_TYPES[it.type] || '')}${loc ? ' · ' + esc(loc.name) : ''}${parent ? ' · im Set ' + esc(parent.invNo) : ''}</div>
      ${holderLine(it)}
    </div>
    <div class="row-side">
      ${statusBadge(it.status)}
      <div class="row-checks">${checkBadge('Kal.', c.kalibrierung)}${checkBadge('DGUV', c.dguv)}</div>
      ${action}
    </div>
  </a>`;
}

export function emptyState(text, actionHtml = '') {
  return `<div class="empty">${icon('box', 'ico-lg')}<p>${esc(text)}</p>${actionHtml}</div>`;
}

export function activeEmployees() {
  return state.employees.filter((e) => e.active !== false).sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

export function sortItems(list) {
  return [...list].sort((a, b) => (a.invNo || '').localeCompare(b.invNo || '', 'de', { numeric: true }));
}
