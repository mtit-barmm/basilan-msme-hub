import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { act, seed, load, findEnts, halalValid, progress, salesCsv, workdays, iso, addDays, KEY } from '../src/store.js';
import { FIL, FEATURES, translate } from '../src/text.js';

const today = new Date(2027, 0, 15); // a Friday
const on = { online: true, today }, off = { online: false, today };
const go = (s, type, data, ctx = on) => { const r = act(s, type, data, ctx); assert.ok(r.ok, `${type}: ${r.say}`); return r.s; };
const person = { name: 'Test Bakery', town: 'Maluso', cat: 'Food', size: 'Nano', consent: 'on' };

test('an offline enrollment is hidden from buyers until signal returns', () => {
  let s = go(seed(today), 'enroll', person, off);
  assert.equal(s.pending, 1);
  assert.equal(findEnts(s, { q: 'bakery' }, today).length, 0);
  assert.equal(progress(s).enrolled, 62);
  s = go(s, 'sync');
  assert.equal(s.pending, 0);
  assert.equal(findEnts(s, { q: 'bakery' }, today).length, 1);
  assert.equal(progress(s).maluso, 25);
});

test('enrollment needs consent, and refuses a duplicate', () => {
  assert.equal(act(seed(today), 'enroll', { ...person, consent: undefined }, on).ok, false);
  assert.equal(act(go(seed(today), 'enroll', person), 'enroll', { ...person, name: 'test bakery' }, on).ok, false);
});

test('a halal badge needs the whole path: checklist, application, certifier details', () => {
  let s = seed(today);
  const cert = { no: 'A-1', issuer: 'Body', until: '2027-06-01', ok: 'on' };
  assert.equal(act(s, 'apply', {}, on).ok, false);
  assert.equal(act(s, 'certify', cert, on).ok, false);
  s = go(go(s, 'check', { i: 4 }), 'check', { i: 5 });
  assert.equal(halalValid(s.ents[0], today), false, 'a finished checklist is not a badge');
  s = go(s, 'apply', {}, off);
  assert.equal(s.halal, 'queued');
  s = go(s, 'sync');
  assert.equal(act(s, 'certify', cert, off).ok, false, 'no badge without a live check');
  for (const bad of [{ no: ' ' }, { issuer: '' }, { until: '' }, { until: '2027-01-14' }, { ok: undefined }]) assert.equal(act(s, 'certify', { ...cert, ...bad }, on).ok, false);
  s = go(s, 'certify', cert);
  assert.equal(halalValid(s.ents[0], new Date(2027, 5, 1)), true);
  assert.equal(halalValid(s.ents[0], new Date(2027, 5, 2)), false, 'the badge hides after expiry');
});

test('shares and crates stay within the space left', () => {
  const s = seed(today);
  for (const kg of ['0', '-5', 'x', '', '361']) assert.equal(act(s, 'lot', { kg }, on).ok, false);
  assert.equal(go(s, 'lot', { kg: '360' }).lot.kg, 1000);
  assert.equal(act(s, 'cargo', { crates: '15' }, on).ok, false);
  assert.equal(go(s, 'cargo', { crates: '14' }).cargo.crates, 40);
});

test('an inquiry travels from buyer to enterprise and back once', () => {
  let s = go(seed(today), 'inquire', { ent: 1, qty: '5', msg: '' });
  const { id } = s.inq[0];
  s = go(s, 'reply', { id, full: true });
  assert.match(s.inq[0].reply, /^Yes/);
  assert.equal(act(s, 'reply', { id }, on).ok, false);
});

test('bookings skip weekends and refuse doubles', () => {
  assert.deepEqual(workdays(today, 3), ['2027-01-18', '2027-01-19', '2027-01-20']);
  const s = go(seed(today), 'book', { fac: '1', day: '2027-01-18' });
  assert.equal(act(s, 'book', { fac: '1', day: '2027-01-18' }, on).ok, false);
});

test('the sales file cannot run formulas in a spreadsheet', () => {
  const s = go(seed(today), 'sale', { item: '=1+1 "x"', amt: '10.5' });
  assert.match(salesCsv(s), /"'=1\+1 ""x""",10\.5/);
  assert.equal(act(s, 'sale', { item: 'a', amt: 'Infinity' }, on).ok, false);
});

test('broken or old saved data starts again', () => {
  for (const bad of ['{', 'null', '{"version":1}']) assert.equal(load({ getItem: (k) => (k === KEY ? bad : null) }, today).ents.length, 5);
});

test('a failed action changes nothing', () => {
  const s = seed(today), before = JSON.stringify(s);
  act(s, 'lot', { kg: '99999' }, on); act(s, 'enroll', person, on);
  assert.equal(JSON.stringify(s), before);
  assert.equal(iso(addDays(today, 17)), '2027-02-01');
});

test('every fixed sentence has draft Filipino with the same blanks', async () => {
  const read = (f) => readFile(new URL(`../src/${f}`, import.meta.url), 'utf8');
  const [app, store] = await Promise.all([read('app.js'), read('store.js')]);
  const found = [...app.matchAll(/\b(?:t|say)\((?:'((?:[^'\\]|\\.)+)'|"([^"]+)")/g), ...store.matchAll(/\b(?:done|fail)\((?:'([^']+)'|"([^"]+)")/g)].map((m) => m[1] ?? m[2]);
  assert.ok(found.length > 100);
  assert.deepEqual([...new Set([...found, ...Object.values(FEATURES).flat()])].filter((x) => !(x in FIL)), []);
  const blanks = (x) => (x.match(/\{\d\}/g) ?? []).sort().join();
  for (const [en, fil] of Object.entries(FIL)) assert.equal(blanks(en), blanks(fil), en);
  assert.equal(translate('fil', 'constructor'), 'constructor');
});

test('Isabela City is never listed', async () => {
  for (const f of ['app.js', 'store.js', 'text.js', 'index.html']) assert.doesNotMatch(await readFile(new URL(`../src/${f}`, import.meta.url), 'utf8'), /isabela/i);
});
