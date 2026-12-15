import * as S from '../store.js';
import { esc, options } from '../ui.js';
import { icon } from '../icons.js';
import { matchesSearch } from '../model.js';
import { sortItems } from './common.js';
import { labelHtml } from './items.js';

const FORMATS = {
  a4: { label: 'A4-Bogen (3 × 8 Etiketten, 70 × 37 mm)', cls: 'fmt-a4' },
  roll: { label: 'Etikettendrucker (62 × 29 mm, ein Etikett pro Seite)', cls: 'fmt-roll' },
  small: { label: 'A4-Bogen klein (4 × 12, 48,5 × 25,4 mm)', cls: 'fmt-small' },
};

export function renderLabels(root, params) {
  const pre = new Set((params.get('ids') || '').split(',').filter(Boolean));
  const fmt = params.get('fmt') || localStorage.getItem('wzv-label-fmt') || 'a4';
  const q = params.get('q') || '';
  const cat = params.get('cat') || '';
  const list = sortItems(S.state.items.filter((it) => it.status !== 'ausgemustert' && (!cat || it.categoryId === cat) && matchesSearch(it, q)));
  const sel = pre.size ? pre : new Set();

  root.innerHTML = `
  <div class="page-head no-print">
    <a class="back" href="#/geraete">${icon('back')} Geräte</a>
    <h1>QR-Etiketten drucken</h1>
  </div>
  <div class="card no-print">
    <div class="filters">
      <input type="search" placeholder="Suchen …" value="${esc(q)}" data-q>
      <select data-cat>${options(S.state.categories, cat, { empty: 'Kategorie: alle' })}</select>
      <select data-fmt>${Object.entries(FORMATS).map(([k, v]) => `<option value="${k}" ${k === fmt ? 'selected' : ''}>${v.label}</option>`).join('')}</select>
    </div>
    <div class="btn-row">
      <button class="btn btn-sm" data-all>Alle angezeigten wählen</button>
      <button class="btn btn-sm" data-none>Auswahl leeren</button>
      <span class="hint" data-count></span>
      <button class="btn btn-primary" data-print>${icon('print')} Drucken</button>
    </div>
    <div class="label-pick">${list.map((it) => `<label class="check-line"><input type="checkbox" value="${esc(it.id)}" ${sel.has(it.id) ? 'checked' : ''}><span><b>${esc(it.invNo)}</b> ${esc(it.name)}</span></label>`).join('')}</div>
    <p class="hint">Tipp: Im Druckdialog „Ränder: keine“ bzw. „Tatsächliche Größe / 100 %“ wählen. Für dauerhafte Etiketten wetterfeste Folienetiketten verwenden.</p>
  </div>
  <div class="label-sheet ${FORMATS[fmt].cls}" data-sheet></div>`;

  const sheet = root.querySelector('[data-sheet]');
  const boxes = () => [...root.querySelectorAll('.label-pick input')];
  const update = () => {
    const ids = boxes().filter((b) => b.checked).map((b) => b.value);
    root.querySelector('[data-count]').textContent = `${ids.length} ausgewählt`;
    sheet.innerHTML = ids.map((id) => S.item(id)).filter(Boolean).map(labelHtml).join('');
  };
  const nav = (patch) => {
    const p = new URLSearchParams({ q: root.querySelector('[data-q]').value, cat: root.querySelector('[data-cat]').value, fmt: root.querySelector('[data-fmt]').value, ids: boxes().filter((b) => b.checked).map((b) => b.value).join(','), ...patch });
    for (const [k, v] of [...p]) if (!v) p.delete(k);
    history.replaceState(null, '', '#/etiketten?' + p);
    renderLabels(root, p);
  };
  root.querySelector('.label-pick').addEventListener('change', update);
  let t;
  root.querySelector('[data-q]').addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { nav({}); const i = root.querySelector('[data-q]'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 300); });
  root.querySelector('[data-cat]').addEventListener('change', () => nav({}));
  root.querySelector('[data-fmt]').addEventListener('change', (e) => { localStorage.setItem('wzv-label-fmt', e.target.value); nav({}); });
  root.querySelector('[data-all]').addEventListener('click', () => { boxes().forEach((b) => { b.checked = true; }); update(); });
  root.querySelector('[data-none]').addEventListener('click', () => { boxes().forEach((b) => { b.checked = false; }); update(); });
  root.querySelector('[data-print]').addEventListener('click', () => window.print());
  update();
  if (params.get('print') === '1') setTimeout(() => window.print(), 300);
}
