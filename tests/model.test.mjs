import test from 'node:test';
import assert from 'node:assert/strict';
import { addMonths, diffDays, checkState, effectiveInterval, lendBlockReasons, nextInvNo, parseScan, toCSV, addDays } from '../js/model.js';

test('addMonths kappt Monatsende', () => {
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(addMonths('2024-01-31', 1), '2024-02-29');
  assert.equal(addMonths('2026-11-15', 12), '2027-11-15');
  assert.equal(addMonths('2026-12-15', -13), '2025-11-15');
  assert.equal(addMonths('2026-03-10', 6), '2026-09-10');
});

test('addDays / diffDays über Jahreswechsel', () => {
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(diffDays('2026-12-30', '2027-01-02'), 3);
  assert.equal(diffDays('2026-03-28', '2026-03-30'), 2); // Zeitumstellung egal
});

test('Gerät überschreibt Kategorie-Intervall', () => {
  const cat = { calibIntervalMonths: 12, dguvIntervalMonths: 6 };
  assert.equal(effectiveInterval({}, cat, 'kalibrierung'), 12);
  assert.equal(effectiveInterval({ calibIntervalMonths: 24 }, cat, 'kalibrierung'), 24);
  assert.equal(effectiveInterval({ calibIntervalMonths: null }, null, 'kalibrierung'), null);
});

test('checkState Ampel', () => {
  const cat = { calibIntervalMonths: 12 };
  const t = '2026-12-15';
  assert.equal(checkState({}, cat, 'kalibrierung', t).state, 'none');
  assert.equal(checkState({ calibRequired: true }, cat, 'kalibrierung', t).state, 'missing');
  assert.equal(checkState({ calibRequired: true, lastCalib: '2026-06-01' }, cat, 'kalibrierung', t).state, 'ok');
  const soon = checkState({ calibRequired: true, lastCalib: '2026-01-05' }, cat, 'kalibrierung', t, 30);
  assert.equal(soon.state, 'soon'); assert.equal(soon.next, '2027-01-05'); assert.equal(soon.days, 21);
  const over = checkState({ calibRequired: true, lastCalib: '2025-12-01' }, cat, 'kalibrierung', t);
  assert.equal(over.state, 'overdue'); assert.equal(over.days, -14);
  assert.equal(checkState({ calibRequired: true, lastCalib: '2025-12-15' }, cat, 'kalibrierung', t).state, 'soon'); // fällig heute
});

test('Ausleihsperre', () => {
  const cat = { dguvIntervalMonths: 12 };
  const it = { status: 'verfuegbar', dguvRequired: true, lastDguv: '2025-01-01' };
  assert.deepEqual(lendBlockReasons(it, cat, { blockOverdue: true, warnDays: 30 }, '2026-12-15'), ['DGUV-Prüfung überfällig']);
  assert.deepEqual(lendBlockReasons(it, cat, { blockOverdue: false }, '2026-12-15'), []);
  assert.ok(lendBlockReasons({ ...it, status: 'defekt' }, cat, {}, '2026-12-15').length === 1);
});

test('Inventarnummer & Scan', () => {
  assert.equal(nextInvNo([{ invNo: 'WZ-0007' }, { invNo: 'WZ-0012' }, { invNo: 'X-99' }], 'WZ'), 'WZ-0013');
  assert.equal(nextInvNo([], 'MG'), 'MG-0001');
  assert.equal(parseScan('https://x.github.io/app/#/i/WZ-0003'), 'WZ-0003');
  assert.equal(parseScan('WZV:WZ-0004'), 'WZ-0004');
  assert.equal(parseScan(' WZ-0005 '), 'WZ-0005');
});

test('CSV für deutsches Excel', () => {
  const csv = toCSV([['a', 'b;c', 'd"e'], [1, null, 'x\ny']]);
  assert.equal(csv, '﻿a;"b;c";"d""e"\r\n1;;"x\ny"');
});
