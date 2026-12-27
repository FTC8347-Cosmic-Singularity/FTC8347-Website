import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { openPractice } from './practice.mjs';

const alice = { id: 'alice', label: 'Alice' };
const bob = { id: 'bob', label: 'Bob' };
const seed = () => ({
  id: randomUUID(),
  revision: 0,
  season: 2026,
  date: '2026-12-28',
  event: 'CN',
  red: [1, 2],
  blue: [3, 4],
  score: null,
  auto: [null, null],
  note: '',
});

test('practice records keep the prediction that existed before scores and survive reopening the database', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'ftc-practice-'));
  const path = join(dir, 'practice.sqlite');
  let rating = 75;
  const first = () => ({
    season: 2026,
    event: { code: 'CN' },
    ratings: [rating, 55, 46, 49].map((index, i) => ({ id: i + 1, index })),
  });
  let practice = openPractice(path, first);
  t.after(async () => {
    practice.close();
    await rm(dir, { recursive: true, force: true });
  });
  const body = seed();
  assert.throws(() => practice.list(undefined, 2026), { status: 401 });
  assert.throws(() => practice.save(undefined, body), { status: 401 });
  const { record } = practice.save(alice, body);
  assert.ok(record.forecast.redWin > record.forecast.blueWin);
  rating = 30;
  assert.equal(practice.save(alice, body).record.revision, 1, 'a retry does not re-create the record');
  assert.equal(practice.list(bob, 2026).records[0].mine, false);
  assert.throws(() => practice.save(bob, { ...body, revision: 1, remove: true }), { status: 403 });
  const scored = { ...body, revision: 1, score: [0, 70], auto: [0, null], note: '复盘' };
  const result = practice.save(alice, scored).record;
  assert.deepEqual(result.forecast, record.forecast);
  assert.deepEqual(result.auto, [0, null]);
  assert.throws(() => practice.save(alice, { ...scored, note: 'stale' }), { status: 409 });
  practice.close();
  practice = openPractice(path, first);
  assert.deepEqual(practice.list(alice, 2026).records, [result]);
  assert.deepEqual(practice.list(alice, 2025).records, []);
  assert.deepEqual(practice.save(alice, { ...body, revision: 2, remove: true }), { ok: true });
  assert.deepEqual(practice.list(alice, 2026).records, []);
});

test('practice accepts smaller lineups and completed matches without inventing a prior prediction', (t) => {
  const practice = openPractice(':memory:', () => {
    assert.fail('completed or smaller practice matches do not need official ratings');
  });
  t.after(() => practice.close());
  assert.throws(() => practice.save(alice, { ...seed(), blue: [1, 5] }), { status: 400 });
  assert.throws(() => practice.save(alice, { ...seed(), date: '2026-02-31' }), { status: 400 });
  assert.throws(() => practice.save(alice, { ...seed(), score: [0, null] }), { status: 400 });
  assert.equal(practice.save(alice, { ...seed(), score: [0, 0] }).record.forecast, null);
  assert.equal(practice.save(alice, { ...seed(), red: [1], blue: [2] }).record.forecast, null);
});
