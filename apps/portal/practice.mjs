import { DatabaseSync } from 'node:sqlite';
import { closeSync, openSync } from 'node:fs';
import { forecastMatch } from './first-match-model.mts';
import { check } from './store.mjs';

const validSeason = (season) => /^20\d\d$/.test(String(season));
const validTeam = (team) => Number.isSafeInteger(team) && team > 0;
const validAlliance = (teams) =>
  Array.isArray(teams) && teams.length >= 1 && teams.length <= 2 && teams.every(validTeam);
const validScore = (score) => score === null || (Number.isInteger(score) && score >= 0 && score <= 9999);
const conflict = '记录已在另一处修改，请重新打开后再保存';
const scorePair = (score) =>
  Array.isArray(score) && score.length === 2 && score.every((n) => n !== null && validScore(n));
export const practiceLineup = ({ red, blue }) =>
  [red, blue].map((ids) => [...ids].sort((a, b) => a - b).join(',')).join('/');

export function openPractice(path, first) {
  if (path !== ':memory:') closeSync(openSync(path, 'a', 0o600));
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS practice (
      season INTEGER NOT NULL, id TEXT NOT NULL, author TEXT NOT NULL,
      revision INTEGER NOT NULL, updated INTEGER NOT NULL, body TEXT NOT NULL,
      PRIMARY KEY(season,id)
    );
    CREATE TABLE IF NOT EXISTS practice_results (
      season INTEGER NOT NULL, event TEXT NOT NULL, fixture TEXT NOT NULL, lineup TEXT NOT NULL,
      revision INTEGER NOT NULL, red INTEGER, blue INTEGER,
      PRIMARY KEY(season,event,fixture,lineup)
    );
  `);
  const list = db.prepare('SELECT * FROM practice WHERE season=? ORDER BY updated DESC,id');
  const get = db.prepare('SELECT * FROM practice WHERE season=? AND id=?');
  const insert = db.prepare('INSERT OR IGNORE INTO practice VALUES (?,?,?,1,?,?)');
  const update = db.prepare(`UPDATE practice SET revision=revision+1,updated=?,body=?
    WHERE season=? AND id=? AND author=? AND revision=?`);
  const remove = db.prepare('DELETE FROM practice WHERE season=? AND id=? AND author=? AND revision=?');
  const eventScores = db.prepare(
    'SELECT fixture,lineup,revision,red,blue FROM practice_results WHERE season=? AND event=?',
  );
  const findScore = db.prepare(
    'SELECT revision,red,blue FROM practice_results WHERE season=? AND event=? AND fixture=? AND lineup=?',
  );
  const insertScore = db.prepare('INSERT OR IGNORE INTO practice_results VALUES (?,?,?,?,1,?,?)');
  const updateScore = db.prepare(`UPDATE practice_results SET revision=revision+1,red=?,blue=?
    WHERE season=? AND event=? AND fixture=? AND lineup=? AND revision=?`);
  const view = (row, actor) => ({
    id: row.id,
    revision: row.revision,
    mine: row.author === actor.id,
    ...JSON.parse(row.body),
  });
  return {
    eventResults(season, event) {
      return new Map(
        eventScores
          .all(season, event)
          .map(({ fixture, lineup, revision, red, blue }) => [
            fixture + '/' + lineup,
            { revision, score: red === null ? null : [red, blue] },
          ]),
      );
    },
    saveResult(actor, { season, event, fixture, red, blue, score, revision }) {
      check(actor, '请使用队员账号登录', 401);
      check(validSeason(season) && typeof event === 'string' && /^[a-z0-9_-]{1,48}$/i.test(event));
      check(typeof fixture === 'string' && fixture.length <= 100);
      check(Number.isSafeInteger(revision) && revision >= 0);
      check(score === null || scorePair(score), '请填写有效的红蓝双方总分');
      check(validAlliance(red) && validAlliance(blue), '请刷新后核对本场阵容');
      const feed = first(event, new URLSearchParams({ full: '', season: String(season) }));
      const match = feed.practice?.matches.find((row) => row.key === fixture);
      check(feed.season === Number(season) && feed.event?.code === event && match, '练习场次不存在', 404);
      check(!match.score || match.scoreSource === 'team', 'FIRST 已发布这场比分', 409);
      const lineup = practiceLineup({ red, blue });
      check(practiceLineup(match) === lineup, '场上阵容已变更，请刷新后再录入', 409);
      const key = [Number(season), event, fixture, lineup];
      const previous = findScore.get(...key);
      // Keep the revision after clearing a result so an old editor cannot restore it.
      check((previous?.revision ?? 0) === revision, conflict, 409);
      const [redScore, blueScore] = score ?? [null, null];
      if ((!previous && score === null) || (previous?.red === redScore && previous.blue === blueScore))
        return { ok: true };
      const write = previous
        ? updateScore.run(redScore, blueScore, ...key, revision)
        : insertScore.run(...key, redScore, blueScore);
      check(write.changes, conflict, 409);
      first.refreshPracticeResult(Number(season), event);
      return { ok: true };
    },
    list(actor, season) {
      check(actor, '请使用队员账号登录', 401);
      check(validSeason(season));
      return { records: list.all(Number(season)).map((row) => view(row, actor)) };
    },
    save(actor, body) {
      check(actor, '请使用队员账号登录', 401);
      const { id, season, revision, date, event, red, blue, score, auto, note } = body;
      check(validSeason(season) && typeof id === 'string' && /^[0-9a-f-]{36}$/.test(id));
      check(Number.isSafeInteger(revision) && revision >= 0);
      const key = [Number(season), id];
      const existing = get.get(...key);
      check(!existing || existing.author === actor.id, '仅记录者可编辑', 403);
      if (body.remove === true) {
        if (existing) check(remove.run(...key, actor.id, revision).changes, conflict, 409);
        return { ok: true };
      }
      check(typeof date === 'string' && /^20\d\d-\d\d-\d\d$/.test(date), '请输入练习日期');
      const time = new Date(date);
      check(Number.isFinite(+time) && time.toISOString().slice(0, 10) === date, '请输入有效日期');
      check(validAlliance(red) && validAlliance(blue), '红蓝双方各填一至两支队伍');
      check(new Set([...red, ...blue]).size === red.length + blue.length, '同一支队伍只能出现一次');
      check(score === null || scorePair(score), '请填写红蓝双方总分，或将两边都留空');
      check(Array.isArray(auto) && auto.length === 2 && auto.every(validScore), '自动分须在 0 至 9999 内');
      check(typeof note === 'string' && note.length <= 1000, '复盘备注最多 1000 字');
      check(event === null || (typeof event === 'string' && /^[a-z0-9_-]{1,48}$/i.test(event)));
      const previous = existing ? JSON.parse(existing.body) : null;
      let forecast = null;
      if (
        previous?.event === event &&
        String(previous.red) === String(red) &&
        String(previous.blue) === String(blue)
      ) {
        forecast = previous.forecast;
      } else if (event && !score && !previous?.score && red.length === 2 && blue.length === 2) {
        const feed = first(event, new URLSearchParams({ full: '', season: String(season) }));
        if (feed.season === Number(season) && feed.event?.code === event) {
          forecast = forecastMatch(red, blue, new Map(feed.ratings?.map((row) => [row.id, row])));
        }
      }
      const data = JSON.stringify({
        date,
        event,
        red,
        blue,
        score,
        auto,
        note: note.trim(),
        forecast,
        observer: actor.label,
      });
      if (existing?.body === data) return { record: view(existing, actor) };
      const result = revision
        ? update.run(Date.now(), data, ...key, actor.id, revision)
        : insert.run(...key, actor.id, Date.now(), data);
      check(result.changes, conflict, 409);
      return { record: view(get.get(...key), actor) };
    },
    close: () => db.close(),
  };
}
