import { DatabaseSync } from 'node:sqlite';
import { check } from './store.mjs';

export function openScouting(path, first) {
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS notes (
      season INTEGER, event TEXT, team INTEGER, fixture TEXT, author TEXT,
      revision INTEGER, updated INTEGER, body TEXT,
      PRIMARY KEY(season,event,team,fixture,author)
    );
  `);
  const list = db.prepare('SELECT * FROM notes WHERE season=? AND event=? ORDER BY updated DESC');
  const get = db.prepare(
    'SELECT * FROM notes WHERE season=? AND event=? AND team=? AND fixture=? AND author=?',
  );
  const insert = db.prepare('INSERT OR IGNORE INTO notes VALUES (?,?,?,?,?,1,?,?)');
  const update = db.prepare(`UPDATE notes SET revision=revision+1, updated=?, body=?
    WHERE season=? AND event=? AND team=? AND fixture=? AND author=? AND revision=?`);
  const remove = db.prepare(`DELETE FROM notes
    WHERE season=? AND event=? AND team=? AND fixture=? AND author=? AND revision=?`);
  const view = (row, actor) => ({
    team: row.team,
    fixture: row.fixture,
    revision: row.revision,
    updated: row.updated,
    mine: row.author === actor,
    ...JSON.parse(row.body),
  });
  function eventFor(raw, code) {
    check(/^\d{4}$/.test(String(raw)) && typeof code === 'string' && /^[a-z0-9_-]{1,48}$/i.test(code));
    const feed = first(code, new URLSearchParams({ season: String(raw), full: '' }));
    check(feed?.season === Number(raw) && feed.event?.code === code, '没有找到该赛事', 404);
    return feed;
  }
  return {
    list(actor, season, code) {
      check(actor, '请使用队员账号登录', 401);
      eventFor(season, code);
      return { records: list.all(Number(season), code).map((row) => view(row, actor.id)) };
    },
    save(actor, body) {
      check(actor, '请使用队员账号登录', 401);
      const { season, event, team, fixture, revision } = body;
      const feed = eventFor(season, event);
      check(Number.isSafeInteger(team) && team > 0 && Number.isInteger(revision) && revision >= 0);
      check(typeof fixture === 'string' && /^(pit|[QP]-\d+-\d+)$/.test(fixture));
      const key = [Number(season), event, team, fixture, actor.id];
      const existing = get.get(...key);
      if (body.remove === true) {
        if (existing) check(remove.run(...key, revision).changes, '记录已在另一处修改，请重新打开', 409);
        return { ok: true };
      }
      check(
        fixture === 'pit'
          ? feed.teams?.some((t) => t.id === team) ||
              feed.all?.some((m) => [...m.red, ...m.blue].includes(team))
          : feed.all?.some((m) => m.key === fixture && [...m.red, ...m.blue].includes(team)),
        '队伍与场次不匹配，请从对阵表重新选择',
      );
      const fields = {};
      for (const field of ['auto', 'teleop', 'endgame']) {
        const value = body[field];
        check(
          value === null || (Number.isInteger(value) && value >= 0 && value <= 999),
          '单机估分须在 0 至 999 内',
        );
        fields[field] = value;
      }
      check(['', 'stable', 'intermittent', 'stopped'].includes(body.reliability));
      check(typeof body.note === 'string' && body.note.length <= 1000, '备注最多 1000 字');
      const note = body.note.trim();
      check(Object.values(fields).some((v) => v !== null) || body.reliability || note, '至少填写一项观察');
      const data = { ...fields, reliability: body.reliability, note, observer: actor.label };
      const json = JSON.stringify(data);
      if (existing?.body === json) return { record: view(existing, actor.id) };
      const result = revision
        ? update.run(Date.now(), json, ...key, revision)
        : insert.run(...key, Date.now(), json);
      check(result.changes, '记录已在另一处修改，请重新打开', 409);
      return { record: view(get.get(...key), actor.id) };
    },
  };
}
