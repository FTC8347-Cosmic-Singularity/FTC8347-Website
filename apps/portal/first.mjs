import { DatabaseSync } from 'node:sqlite';
import { setTimeout as sleep } from 'node:timers/promises';
import { eventProfiles, projectField } from './first-rating.mjs';
import { forecastMatch } from './first-match-model.mts';
import { practiceStandings } from './first-practice-standings.mjs';
import {
  hasOfficialStanding,
  parseAdvancement,
  parseNationalSources,
  stageOf,
  teamProgress,
} from './first-progress.mjs';
import { projectAdvancement, projectPlayoffs } from './first-advancement-forecast.mjs';
import { practiceLineup } from './practice.mjs';
import { officialRank, postedQualificationDetails, publishedScoring } from './first-qualification.mjs';
import { allianceRatings } from './first-alliance-ratings.mjs';
import { fetchWorldRankings } from './first-world-ranking.mjs';

const team = 8347;
const minute = 60000;
const hour = 60 * minute;
const matchDayInterval = 10000;
const matchDayStale = 3 * matchDayInterval;
const calendarTTL = 20 * minute;
const archiveTTL = 12 * hour;
const contest = new Set(['0', '1', '2', '3', '4', '5', '6', '7', '17', '18']);
const entryEvents = new Set(['2', '3', '7']);
const validCode = (value) => typeof value === 'string' && /^[a-z0-9_-]{1,48}$/i.test(value);
const nationalAnnouncements = new Map([
  [
    '2026/CNCMP',
    {
      source: 'FTC 赛事组委会微信公众号',
      count: 20,
      championshipSize: 80,
      teams: [
        { id: 34088, location: '新加坡' },
        { id: 19606, location: '上海' },
        { id: 24667, location: '重庆' },
        { id: 24005, location: '上海' },
        { id: 19419, location: '江苏' },
        { id: 27570, location: '北京' },
        { id: 37841, location: '北京' },
        { id: 19759, location: '北京' },
        { id: 25218, location: '上海' },
        { id: 20827, location: '北京' },
        { id: 32330, location: '上海' },
        { id: 19581, location: '广东' },
        { id: 38080, location: '上海' },
        { id: 19726, location: '上海' },
        { id: 32238, location: '北京' },
        { id: 37317, location: '广东' },
        { id: 19608, location: '江苏' },
        { id: 33982, location: '上海' },
        { id: 29186, location: '北京' },
        { id: 19877, location: '重庆' },
      ],
      replay: 'https://v.douyu.com/show/yVY8WwGdDA8WLOz9',
      timestamp: '51:57',
    },
  ],
]);
const zones = new Map();

function today(zone = 'Asia/Shanghai') {
  if (!zones.has(zone)) {
    try {
      zones.set(zone, new Intl.DateTimeFormat('sv-SE', { timeZone: zone || 'Asia/Shanghai' }));
    } catch {
      return today();
    }
  }
  return zones.get(zone).format(new Date());
}
function phase(event) {
  const date = today(event.zone);
  return date < event.start ? 'upcoming' : date > event.end ? 'finished' : 'today';
}
function eventInfo(e, season) {
  return {
    season,
    code: e.code,
    name: e.name,
    venue: e.venue,
    address: e.address ?? null,
    city: e.city ?? null,
    eventType: e.typeName ?? null,
    fields: Number.isInteger(e.fieldCount) && e.fieldCount > 0 ? e.fieldCount : null,
    website: /^https?:\/\//i.test(e.website) ? e.website : null,
    league: e.leagueCode ?? null,
    zone: e.timezone,
    region: e.regionCode,
    type: e.type,
    division: e.divisionCode,
    stream: /^https:\/\//i.test(e.liveStreamUrl) ? e.liveStreamUrl : null,
    start: e.dateStart.slice(0, 10),
    end: e.dateEnd.slice(0, 10),
  };
}
function profile(t) {
  return {
    id: t.teamNumber,
    name: t.nameShort,
    school: t.schoolName || t.nameFull,
    location: t.displayLocation,
    robot: t.robotName,
    rookie: t.rookieYear,
    region: t.homeRegion,
    website: /^https?:\/\//i.test(t.website) ? t.website : null,
  };
}
export function teamMatches(schedule, number = team) {
  return schedule
    .filter((m) => !number || m.teams?.some((t) => t.teamNumber === number && t.onField !== false))
    .map((m) => {
      const practice = m.tournamentLevel === 'PRACTICE';
      const teams = practice
        ? [...(m.teams ?? [])].sort((a, b) => (a.station ?? '').localeCompare(b.station ?? ''))
        : (m.teams ?? []);
      const alliance = (color) =>
        teams
          .filter(
            (t) =>
              Number.isInteger(t.teamNumber) &&
              t.teamNumber > 0 &&
              t.station?.startsWith(color) &&
              t.onField !== false,
          )
          .map((t) => t.teamNumber);
      const posted =
        !!m.postResultTime && Number.isFinite(m.scoreRedFinal) && Number.isFinite(m.scoreBlueFinal);
      const qual = m.tournamentLevel === 'QUALIFICATION';
      const red = alliance('Red'),
        blue = alliance('Blue');
      const outcomes = [m.redWins ? 1 : m.blueWins ? -1 : 0, m.blueWins ? 1 : m.redWins ? -1 : 0];
      const exceptions = qual
        ? Object.fromEntries(
            teams.flatMap((t) => {
              const status = t.surrogate ? 'surrogate' : t.dq ? 'dq' : t.noShow ? 'noShow' : null;
              return status ? [[t.teamNumber, status]] : [];
            }),
          )
        : null;
      const absent = qual
        ? ['Red', 'Blue'].map((color) =>
            teams
              .filter((t) => t.onField === false && t.noShow && t.station?.startsWith(color))
              .map((t) => t.teamNumber),
          )
        : null;
      return {
        key: [
          practice ? 'R' : qual ? 'Q' : 'P',
          m.series ?? 0,
          m.matchNumber ?? 0,
          ...(practice && m.field ? [m.field] : []),
        ].join('-'),
        label: practice
          ? '练习赛 ' + m.matchNumber
          : qual
            ? '资格赛 ' + m.matchNumber
            : m.description || '淘汰赛 ' + m.matchNumber,
        ...(practice && m.field ? { field: String(m.field) } : {}),
        time: m.startTime,
        ...(m.actualStartTime && { actualStart: m.actualStartTime }),
        ...(posted && { posted: String(m.postResultTime) }),
        qual,
        red,
        blue,
        auto:
          posted && Number.isFinite(m.scoreRedAuto) && Number.isFinite(m.scoreBlueAuto)
            ? [m.scoreRedAuto, m.scoreBlueAuto]
            : null,
        score: posted ? [m.scoreRedFinal, m.scoreBlueFinal] : null,
        ...(posted && typeof m.redWins === 'boolean' && typeof m.blueWins === 'boolean' && { outcomes }),
        ...(exceptions && Object.keys(exceptions).length > 0 && { exceptions }),
        ...(absent?.some((ids) => ids.length > 0) && { absent }),
        started: !!m.actualStartTime,
        reliable:
          red.length === 2 &&
          blue.length === 2 &&
          new Set([...red, ...blue]).size === 4 &&
          !teams.some((t) => t.onField !== false && (t.dq || t.noShow)),
        video: /^https:\/\//i.test(m.videoURL) ? m.videoURL : null,
      };
    });
}

export function firstFeed(
  user,
  token,
  { database = ':memory:', request = fetch, practiceResults = () => new Map(), worldRequest } = {},
) {
  if (!user || !token)
    return Object.assign(() => ({ disabled: true }), { start() {}, subscribe: () => () => {} });
  const db = new DatabaseSync(database);
  db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS snapshots (key TEXT PRIMARY KEY, updated INTEGER NOT NULL, body TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS directory (season INTEGER, id INTEGER, search TEXT, body TEXT, PRIMARY KEY(season,id));
    CREATE TABLE IF NOT EXISTS packets (season INTEGER, code TEXT, updated INTEGER, body TEXT, PRIMARY KEY(season,code));
    CREATE TABLE IF NOT EXISTS history (season INTEGER, code TEXT, id INTEGER, day TEXT, body TEXT,
      PRIMARY KEY(season,code,id));
    CREATE INDEX IF NOT EXISTS history_team ON history(id, day DESC);
  `);
  const read = db.prepare('SELECT updated, body FROM snapshots WHERE key=?');
  const save = db.prepare('INSERT OR REPLACE INTO snapshots VALUES (?,?,?)');
  const readPacket = db.prepare('SELECT updated, body FROM packets WHERE season=? AND code=?');
  const writePacket = db.prepare('INSERT OR REPLACE INTO packets VALUES (?,?,?,?)');
  const writeProfile = db.prepare('INSERT OR REPLACE INTO history VALUES (?,?,?,?,?)');
  const clearHistory = db.prepare('DELETE FROM history WHERE season=? AND code=?');
  const historyRows = db.prepare(
    'SELECT body FROM history WHERE id=? AND season BETWEEN ? AND ? ORDER BY day DESC LIMIT ?',
  );
  const earlierRows = db.prepare(
    'SELECT body FROM history WHERE id=? AND season BETWEEN ? AND ? AND day<? ORDER BY day DESC,code LIMIT 30',
  );
  const eventRows = db.prepare('SELECT body FROM history WHERE season=? AND code=?');
  const savedEvents = db.prepare('SELECT season, code, updated FROM packets');
  const coverage = db.prepare('SELECT count(*) AS count FROM packets WHERE season BETWEEN ? AND ?');
  const countMatches = db.prepare(
    'SELECT count(*) AS count FROM directory WHERE season=? AND instr(search,?)>0',
  );
  const searchTeams = db.prepare(
    'SELECT body FROM directory WHERE season=? AND instr(search,?)>0 ORDER BY (id=?) DESC,id LIMIT 50 OFFSET ?',
  );
  const findTeam = db.prepare(
    'SELECT body FROM directory WHERE id=? AND season BETWEEN ? AND ? ORDER BY season DESC LIMIT 1',
  );
  const clearDirectory = db.prepare('DELETE FROM directory WHERE season=?');
  const writeTeam = db.prepare('INSERT INTO directory VALUES (?,?,?,?)');
  const snapshots = new Map();
  const eventLookup = new Map();
  const projections = new Map();
  const playoffProjections = new Map();
  const listeners = new Set();
  const errors = new Map();
  const pending = new Map();
  const starts = new Map();
  let revision = 0;
  let advancementRevision = 0;
  let running = false;
  let heldUntil = 0;
  const worldRequests = new Map();
  const worldAbort = new AbortController();
  let worldBusy = false;
  let worldRetryAt = 0;
  let worldFailed = false;
  const authorization = 'Basic ' + Buffer.from(user + ':' + token).toString('base64');
  const keyFor = (e) => e.season + '/' + e.code;
  const practiceKey = (e) => 'practice/' + keyFor(e);
  const scoutingKey = (e) => 'scouting-observations/' + keyFor(e);
  const worldKey = (season, id) => 'ftcscout-world/' + season + '/' + id;

  function transaction(action) {
    db.exec('BEGIN IMMEDIATE');
    try {
      action();
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  function fromRow(row) {
    return row ? { updated: row.updated, data: JSON.parse(row.body) } : null;
  }
  function snapshot(key) {
    if (!snapshots.has(key)) snapshots.set(key, fromRow(read.get(key)));
    return snapshots.get(key);
  }
  function publish(key, data, updated = Date.now()) {
    save.run(key, updated, JSON.stringify(data));
    snapshots.set(key, { updated, data });
    if (key.startsWith('calendar/') || key.startsWith('own/')) {
      eventLookup.delete(Number(key.split('/')[1]));
    }
    return data;
  }
  async function get(path, field, missingTeamIsEmpty = false) {
    if (heldUntil > Date.now()) throw Error('FIRST rate limit');
    const response = await request('https://ftc-api.firstinspires.org/v2.0/' + path, {
      headers: { Authorization: authorization },
      redirect: 'error',
      signal: AbortSignal.timeout(9000),
    });
    if (response.status === 429) {
      const header = response.headers.get('Retry-After');
      const delay = header && /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now();
      heldUntil = Date.now() + Math.max(minute, delay || 0);
    }
    if (
      response.status === 400 &&
      missingTeamIsEmpty &&
      /team number \d+ was not found/i.test(await response.text())
    )
      return [];
    if (!response.ok) throw Error('FIRST status ' + response.status);
    const body = await response.json();
    if (!field) return body;
    if (!Array.isArray(body[field])) throw Error('Invalid FIRST ' + field);
    return body[field];
  }
  async function roster(season, code) {
    const rows = [];
    let total = 0;
    for (let page = 1; page <= 200; page++) {
      if (!code && page > 1 && database !== ':memory:') await sleep(850, undefined, { ref: false });
      const path = season + '/teams?page=' + page + (code ? '&eventCode=' + code : '');
      const result = await get(path);
      if (!Array.isArray(result.teams) || result.pageCurrent !== page || !Number.isInteger(result.pageTotal))
        throw Error('Invalid FIRST roster');
      rows.push(...result.teams.map(profile));
      total = result.teamCountTotal;
      if (page >= result.pageTotal) return { rows: [...new Map(rows.map((t) => [t.id, t])).values()], total };
    }
    throw Error('FIRST roster exceeds expected page count');
  }
  async function job(key, fn) {
    if (pending.has(key)) return pending.get(key);
    if ((errors.get(key) ?? 0) > Date.now() || heldUntil > Date.now()) return;
    const work = Promise.resolve()
      .then(fn)
      .then(() => errors.delete(key))
      .catch((e) => {
        if (!errors.has(key)) console.warn('[FIRST]', key, e.message);
        errors.set(key, Date.now() + minute);
      })
      .finally(() => pending.delete(key));
    pending.set(key, work);
    return work;
  }
  function calendar(season) {
    return snapshot('calendar/' + season)?.data ?? [];
  }
  function ownEvents(season) {
    return snapshot('own/' + season)?.data ?? [];
  }
  function findEvent(season, code) {
    if (!eventLookup.has(season))
      eventLookup.set(season, new Map([...calendar(season), ...ownEvents(season)].map((e) => [e.code, e])));
    return eventLookup.get(season).get(code);
  }
  const seasons = () => {
    const current = snapshot('current')?.data;
    return current ? [current, current - 1, current - 2] : [];
  };
  function worldRanking(season, id, queue = false) {
    if (!worldRequest || id > 2147483647) return undefined;
    const key = worldKey(season, id);
    const cached = snapshot(key);
    const interval = season === seasons()[0] ? 10 * minute : 24 * hour;
    if (queue && Date.now() - (cached?.updated ?? 0) >= interval && worldRequests.size < 128)
      worldRequests.set(key, { season, id });
    return cached?.data;
  }
  async function refreshWorldRankings() {
    if (!worldRequest || worldBusy || worldAbort.signal.aborted || worldRetryAt > Date.now()) return;
    const years = seasons();
    const events = years.flatMap(ownEvents);
    const active = events.filter((event) => phase(event) === 'today');
    const batchLimit = active.length ? 32 : 16;
    const batch = new Map();
    function add(season, id, interval = season === years[0] ? 10 * minute : 24 * hour) {
      if (batch.size >= batchLimit || !Number.isSafeInteger(id) || id <= 0 || id > 2147483647) return;
      const key = worldKey(season, id);
      if (Date.now() - (snapshot(key)?.updated ?? 0) >= interval) batch.set(key, { season, id });
      else worldRequests.delete(key);
    }
    function addField(event, interval) {
      const body = fromRow(readPacket.get(event.season, event.code))?.data;
      if (!body) return;
      for (const { id } of body.teams) add(event.season, id, interval);
      for (const { id } of body.ranks) add(event.season, id, interval);
      for (const match of body.matches) {
        for (const id of [...match.red, ...match.blue]) add(event.season, id, interval);
      }
    }
    for (const event of active) {
      add(event.season, team, matchDayInterval);
      addField(event, matchDayInterval);
    }
    for (const season of years) add(season, team);
    for (const { season, id } of [...worldRequests.values()].slice(0, 4)) add(season, id);
    const upcoming = events.filter((event) => phase(event) === 'upcoming');
    const ended = events
      .filter((event) => phase(event) === 'finished')
      .sort((a, b) => b.end.localeCompare(a.end));
    for (const event of [...upcoming, ...ended]) {
      if (batch.size >= batchLimit) break;
      addField(event);
    }
    if (!batch.size) return;
    worldBusy = true;
    const started = Date.now();
    try {
      const results = await fetchWorldRankings(worldRequest, [...batch.values()], worldAbort.signal);
      if (worldAbort.signal.aborted) return;
      let index = 0;
      const changed = new Set();
      for (const key of batch.keys()) {
        const previous = snapshot(key)?.data;
        const next = results[index++];
        publish(key, next ?? previous ?? null, started);
        if (
          next &&
          (!previous ||
            ['total', 'auto', 'teleop', 'endgame', 'count'].some(
              (field) => JSON.stringify(previous[field]) !== JSON.stringify(next[field]),
            ))
        )
          changed.add(next.season);
        worldRequests.delete(key);
      }
      for (const event of events) if (changed.has(event.season)) notify(event);
      worldRetryAt = 0;
      worldFailed = false;
    } catch (error) {
      if (worldAbort.signal.aborted) return;
      if (!worldFailed) console.warn('[FTCScout]', error.message, error.cause?.code ?? '');
      worldFailed = true;
      worldRetryAt = Math.max(
        error.retryAt ?? 0,
        active.length ? Math.max(Date.now() + 1000, started + matchDayInterval) : Date.now() + 2 * minute,
      );
    } finally {
      worldBusy = false;
    }
  }
  async function calendarSync(season) {
    const key = 'own/' + season;
    if (
      Date.now() - (snapshot(key)?.updated ?? 0) >= calendarTTL ||
      snapshot(key)?.data.some((event) => !Object.hasOwn(event, 'fields'))
    )
      await job(key, async () =>
        publish(
          key,
          (await get(season + '/events?teamNumber=' + team, 'events', true))
            .filter((e) => validCode(e.code) && e.dateStart && e.dateEnd)
            .map((e) => eventInfo(e, season))
            .sort((a, b) => a.start.localeCompare(b.start)),
        ),
      );
  }
  async function directorySync(season) {
    const key = 'directory/' + season;
    if (Date.now() - (snapshot(key)?.updated ?? 0) < archiveTTL) return;
    await job(key, async () => {
      const { rows, total } = await roster(season);
      if (rows.length < (snapshot(key)?.data.loaded ?? 0) * 0.8)
        throw Error('FIRST directory unexpectedly incomplete');
      transaction(() => {
        clearDirectory.run(season);
        for (const t of rows) {
          const needle = [t.id, t.name, t.school, t.location, t.robot]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          writeTeam.run(season, t.id, needle, JSON.stringify(t));
        }
        publish(key, { loaded: rows.length, total });
      });
    });
  }
  async function syncEvent(event, tracked) {
    const key = keyFor(event);
    await job(key, async () => {
      starts.set(key, Date.now());
      const path = event.season + '/';
      const old = fromRow(readPacket.get(event.season, event.code));
      const refreshRoster =
        tracked && (!old?.data.rosterTime || Date.now() - old.data.rosterTime >= 5 * minute);
      const extrasInterval =
        tracked && phase(event) === 'today' && old?.data.matches.some((match) => !match.qual)
          ? matchDayInterval
          : 5 * minute;
      const fields = await Promise.all([
        get(path + 'schedule/' + event.code + '/qual/hybrid', 'schedule'),
        get(path + 'schedule/' + event.code + '/playoff/hybrid', 'schedule'),
        get(path + 'rankings/' + event.code, 'rankings'),
        refreshRoster ? roster(event.season, event.code) : null,
        !old || Date.now() - (old.data.extrasTime ?? 0) >= extrasInterval
          ? Promise.allSettled([
              get(path + 'awards/' + event.code, 'awards'),
              tracked ? get(path + 'alliances/' + event.code, 'alliances') : [],
            ])
          : null,
      ]);
      const [qual, playoff, standings, people, extras] = fields;
      const matches = teamMatches([...qual, ...playoff], 0);
      const ranks = standings.map(officialRank);
      const awards =
        extras?.[0].status === 'fulfilled' && (extras[0].value.length || !old?.data.awards?.length)
          ? extras[0].value
              .filter((a) => a.teamNumber && !a.person)
              .map((a) => ({ id: a.teamNumber, name: a.name, code: event.code, place: a.series }))
          : (old?.data.awards ?? []);
      const alliances =
        extras?.[1].status === 'fulfilled' && (extras[1].value.length || !old?.data.alliances?.length)
          ? extras[1].value.map((a) => ({
              seed: a.number,
              name: a.name ?? null,
              backup: a.backup?.teamNumber ?? null,
              replaced: a.backupReplaced ?? null,
              teams: [a.captain, a.round1, a.round2, a.round3, a.backup]
                .filter(Boolean)
                .map((t) => t.teamNumber),
            }))
          : (old?.data.alliances ?? []);
      const teams = people?.rows ?? old?.data.teams ?? [];
      const body = {
        matches,
        ranks,
        awards,
        alliances,
        teams,
        rosterTime: people ? Date.now() : old?.data.rosterTime,
        extrasTime: extras ? Date.now() : old?.data.extrasTime,
      };
      // Do not erase a posted event when the provider temporarily returns empty sections.
      if (
        (old?.data.matches.some((m) => m.score) && !matches.some((m) => m.score)) ||
        (old?.data.ranks.length && !ranks.length) ||
        (old?.data.teams.length && !teams.length)
      )
        throw Error('FIRST snapshot is incomplete');
      const changed =
        !old ||
        ['matches', 'ranks', 'awards', 'teams'].some(
          (field) => JSON.stringify(old.data[field]) !== JSON.stringify(body[field]),
        );
      const profiles = changed ? eventProfiles(event, matches, ranks, awards, teams) : [];
      transaction(() => {
        writePacket.run(event.season, event.code, Date.now(), JSON.stringify(body));
        if (changed) {
          clearHistory.run(event.season, event.code);
          for (const record of profiles)
            writeProfile.run(record.season, record.code, record.id, record.start, JSON.stringify(record));
        }
      });
      if (changed) revision++;
      if (tracked) {
        const recalculated = rebuildProjection(event);
        if (changed || recalculated || JSON.stringify(old?.data.alliances) !== JSON.stringify(alliances))
          notify(event);
      }
    });
  }

  async function refreshOwnCalendar() {
    if (Date.now() - (snapshot('current')?.updated ?? 0) >= calendarTTL)
      await job('current', async () => {
        const { currentSeason } = await get('');
        if (!Number.isInteger(currentSeason) || currentSeason < 2019) throw Error('Invalid FIRST season');
        publish('current', currentSeason);
      });
    await Promise.all(seasons().map(calendarSync));
  }
  async function refreshLive() {
    await refreshOwnCalendar();
    await refreshTrackedEvents();
  }
  async function refreshTrackedEvents() {
    const events = seasons().flatMap(ownEvents);
    const due = events.filter((event) => {
      const state = phase(event);
      const interval = state === 'today' ? matchDayInterval : state === 'upcoming' ? 5 * minute : 6 * hour;
      const key = keyFor(event);
      const packet = fromRow(readPacket.get(event.season, event.code));
      const needsStats = packet?.data.ranks.some((r) => !Object.hasOwn(r, 'averageRP'));
      return Date.now() - (starts.get(key) ?? (needsStats ? 0 : packet?.updated) ?? 0) >= interval;
    });
    const active = due.filter((e) => phase(e) === 'today');
    const inactive = due.find((e) => phase(e) !== 'today');
    await Promise.all([...active, ...(inactive ? [inactive] : [])].map((event) => syncEvent(event, true)));
    rebuildProjections(events);
  }

  function notify({ season, code }) {
    const event = findEvent(season, code);
    if (event) updatePlayoffProjections(event);
    for (const listener of listeners) listener({ season, code });
  }

  const qualificationKey = (event) => 'qualification/' + keyFor(event);
  const playoffKey = (event) => 'playoff-scores/' + keyFor(event);
  const scoreRequests = new Map();
  async function refreshQualificationDetails(playoff = false) {
    const due = [];
    for (const event of seasons().flatMap(ownEvents)) {
      const key = playoff ? playoffKey(event) : qualificationKey(event);
      const packet = fromRow(readPacket.get(event.season, event.code));
      const played = packet?.data.matches.filter((m) => m.qual !== playoff && m.score);
      if (!played?.length) continue;
      const previous = snapshot(key);
      const interval = phase(event) === 'today' ? matchDayInterval : 6 * hour;
      const signature = played.map(({ key, score, posted }) => [key, score, posted].join(':')).join('|');
      const latest =
        scoreRequests.get(key) ?? (previous?.data.version === 2 ? previous.data.signature : null);
      if (latest === signature && Date.now() - (starts.get(key) ?? previous?.updated ?? 0) < interval)
        continue;
      due.push({ event, key, played, previous, signature });
    }
    const active = due.filter(({ event }) => phase(event) === 'today');
    const inactive = due.find(({ event }) => phase(event) !== 'today');
    await Promise.all(
      [...active, ...(inactive ? [inactive] : [])].map(({ event, key, played, previous, signature }) =>
        job(key, async () => {
          scoreRequests.set(key, signature);
          starts.set(key, Date.now());
          const details = await get(
            event.season + '/scores/' + event.code + (playoff ? '/playoff' : '/qual'),
            'matchScores',
          );
          const normalized = postedQualificationDetails(event.season, details, playoff);
          const data = {};
          for (const match of played) {
            const scoring =
              publishedScoring(normalized, match) ?? publishedScoring(previous?.data.matches, match);
            if (scoring) data[match.key] = scoring;
          }
          if (!Object.keys(data).length) throw Error('FIRST has not returned score details');
          publish(key, { version: 2, signature, matches: data });
          if (JSON.stringify(data) !== JSON.stringify(previous?.data.matches)) {
            if (!playoff) {
              revision++;
              rebuildProjection(event, true);
              rebuildProjections(ownEvents(event.season).filter((entry) => entry.start > event.end));
            }
            notify(event);
          }
        }),
      ),
    );
  }

  const eventExtrasKey = (event) => 'analytics-extras/' + keyFor(event);
  async function refreshEventExtras() {
    const events = seasons().flatMap(ownEvents);
    const due = events.filter((event) => {
      const key = eventExtrasKey(event);
      const state = phase(event);
      if (state === 'upcoming') return false;
      const live =
        state === 'today' &&
        event.season === 2026 &&
        entryEvents.has(String(event.type)) &&
        !snapshot(advancementKey(event))?.data.published &&
        fromRow(readPacket.get(event.season, event.code))?.data.matches.some((match) => !match.qual);
      const interval = live ? matchDayInterval : state === 'today' ? 5 * minute : 6 * hour;
      return Date.now() - (starts.get(key) ?? snapshot(key)?.updated ?? 0) >= interval;
    });
    const active = due.filter((event) => phase(event) === 'today');
    const inactive = due.find((event) => phase(event) !== 'today');
    await Promise.all(
      [...active, ...(inactive ? [inactive] : [])].map((event) => {
        const key = eventExtrasKey(event);
        return job(key, async () => {
          starts.set(key, Date.now());
          const prefix = event.season + '/';
          const previous = snapshot(key);
          const old = previous?.data;
          const lastDetails = old?.detailsUpdated ?? previous?.updated ?? 0;
          const refreshDetails =
            Date.now() - lastDetails >= (phase(event) === 'today' ? 5 * minute : 6 * hour);
          const [selections, advancementPoints, sources, leagueRanks] = await Promise.allSettled([
            refreshDetails ? get(prefix + 'alliances/' + event.code + '/selection', 'selections') : null,
            get(prefix + 'advancement/' + event.code + '/points'),
            refreshDetails ? get(prefix + 'advancement/' + event.code + '/source') : null,
            refreshDetails && event.league && event.region
              ? get(
                  prefix +
                    'leagues/rankings/' +
                    encodeURIComponent(event.region) +
                    '/' +
                    encodeURIComponent(event.league),
                  'rankings',
                )
              : null,
          ]);
          const points = Array.isArray(advancementPoints.value)
            ? advancementPoints.value.filter(
                (row) => Number.isSafeInteger(row.team) && Array.isArray(row.points),
              )
            : [];
          const data = {
            detailsUpdated: refreshDetails ? Date.now() : lastDetails,
            selections: Array.isArray(selections.value) ? selections.value : (old?.selections ?? []),
            advancementPoints:
              points.length >= (old?.advancementPoints?.length ?? 0) ? points : old.advancementPoints,
            sources:
              sources.status === 'fulfilled' && Array.isArray(sources.value)
                ? sources.value.flatMap((row) =>
                    validCode(row.advancedFrom)
                      ? [
                          {
                            code: row.advancedFrom,
                            slots: row.slots,
                            teams:
                              row.advancement?.map((team) => team.team).filter(Number.isSafeInteger) ?? [],
                          },
                        ]
                      : [],
                  )
                : (old?.sources ?? []),
            leagueRanks: Array.isArray(leagueRanks.value)
              ? leagueRanks.value.map(officialRank)
              : (old?.leagueRanks ?? []),
          };
          publish(key, data);
          if (JSON.stringify(data) !== JSON.stringify(old)) notify(event);
        });
      }),
    );
  }

  function rebuildProjections(events) {
    for (const event of events) {
      if (rebuildProjection(event) && phase(event) !== 'finished') notify(event);
    }
  }

  function rebuildProjection(event, force = false) {
    const key = keyFor(event);
    const practice = snapshot(practiceKey(event))?.data ?? null;
    const previous = projections.get(key);
    if (!force && previous?.revision === revision && previous.practice === practice) return false;
    const profiles = eventRows.all(event.season, event.code).map((r) => JSON.parse(r.body));
    const packet = fromRow(readPacket.get(event.season, event.code))?.data;
    const qualification = snapshot(qualificationKey(event))?.data.matches;
    const matches = (packet?.matches ?? []).map((match) => {
      const scoring = match.qual && publishedScoring(qualification, match);
      return scoring ? { ...match, scoring } : match;
    });
    const field = new Set(profiles.map(({ id }) => id));
    for (const { red, blue } of matches) {
      for (const id of [...red, ...blue]) field.add(id);
    }
    const ids = new Set(field);
    for (const { red, blue } of practice ?? []) {
      for (const id of [...red, ...blue]) ids.add(id);
    }
    const bonusHistory = ownEvents(event.season)
      .filter((prior) => prior.end < event.start && prior.type === event.type)
      .sort((a, b) => b.end.localeCompare(a.end))
      .slice(0, 4)
      .flatMap((prior) => {
        const details = snapshot(qualificationKey(prior))?.data.matches;
        if (!details) return [];
        const archived = fromRow(readPacket.get(prior.season, prior.code))?.data.matches ?? [];
        return archived.flatMap((match) => {
          const scoring = match.qual && publishedScoring(details, match);
          return scoring ? [{ ...match, scoring }] : [];
        });
      });
    const ratings = projectField(
      event,
      profiles,
      earlierHistory(event, [...ids]),
      matches,
      practice ?? [],
      field,
      { standings: packet?.ranks, scouting: snapshot(scoutingKey(event))?.data, bonusHistory },
    );
    const byTeam = new Map(ratings.map((row) => [row.id, row]));
    const recorded = practice ? practiceResults(event.season, event.code) : null;
    const fixtures = (practice ?? []).map((match) => {
      const manual = recorded?.get(match.key + '/' + practiceLineup(match));
      const score = match.score ?? manual?.score ?? null;
      return {
        ...match,
        score,
        scoreSource: match.score ? 'first' : manual?.score ? 'team' : null,
        scoreRevision: manual?.revision ?? 0,
        forecast: !score && match.reliable ? forecastMatch(match.red, match.blue, byTeam) : null,
      };
    });
    const standings = practiceStandings(fixtures);
    const completed = matches.filter((match) => match.qual && match.score && match.reliable);
    const sample = JSON.stringify(
      completed.map(({ key, red, blue, score, auto }) => [key, red, blue, score, auto]),
    );
    const metrics =
      previous?.sample === sample && previous.qualification === qualification
        ? previous.metrics
        : allianceRatings(completed);
    projections.set(key, {
      revision,
      practice,
      ratings,
      fixtures,
      standings,
      metrics,
      sample,
      qualification,
    });
    return previous?.practice !== practice || JSON.stringify(previous.ratings) !== JSON.stringify(ratings);
  }

  function earlierHistory(event, ids) {
    return new Map(
      ids.map((id) => [
        id,
        earlierRows.all(id, event.season - 2, event.season, event.start).map((row) => {
          const previous = JSON.parse(row.body);
          return { ...previous, end: findEvent(previous.season, previous.code)?.end };
        }),
      ]),
    );
  }

  async function refreshPractice() {
    const events = seasons().flatMap(ownEvents);
    const due = events.filter((event) => {
      const state = phase(event);
      const interval = state === 'today' ? matchDayInterval : state === 'upcoming' ? 5 * minute : archiveTTL;
      const key = practiceKey(event);
      return Date.now() - (starts.get(key) ?? snapshot(key)?.updated ?? 0) >= interval;
    });
    const active = due.filter((e) => phase(e) === 'today');
    const inactive = due.find((e) => phase(e) !== 'today');
    await Promise.all(
      [...active, ...(inactive ? [inactive] : [])].map(async (event) => {
        const key = practiceKey(event);
        const previous = snapshot(key);
        await job(key, async () => {
          starts.set(key, Date.now());
          const schedule = await get(
            event.season + '/schedule/' + event.code + '?tournamentLevel=practice',
            'schedule',
          );
          const matches = teamMatches(
            schedule.filter((match) => match.tournamentLevel === 'PRACTICE'),
            0,
          );
          if (previous?.data.length && !matches.length) throw Error('FIRST practice snapshot is incomplete');
          const unique = [...new Map(matches.map((match) => [match.key, match])).values()];
          const changed = JSON.stringify(previous?.data) !== JSON.stringify(unique);
          publish(key, changed ? unique : previous.data);
          rebuildProjection(event);
          if (changed) notify(event);
        });
      }),
    );
    rebuildProjections(events);
  }

  async function refreshCatalog() {
    for (const season of seasons()) {
      const key = 'calendar/' + season;
      if (Date.now() - (snapshot(key)?.updated ?? 0) < archiveTTL) continue;
      await job(key, async () =>
        publish(
          key,
          (await get(season + '/events', 'events'))
            .filter((e) => validCode(e.code) && e.dateStart && e.dateEnd && contest.has(String(e.type)))
            .map((e) => eventInfo(e, season)),
        ),
      );
    }
  }
  function archiveQueue() {
    const known = new Map(savedEvents.all().map((r) => [keyFor(r), r.updated]));
    const pinned = new Set(seasons().flatMap(ownEvents).map(keyFor));
    const regions = new Set(
      seasons()
        .flatMap(ownEvents)
        .map((e) => e.region)
        .filter(Boolean),
    );
    return seasons()
      .flatMap(calendar)
      .filter(
        (e) =>
          !pinned.has(keyFor(e)) &&
          phase(e) === 'finished' &&
          (errors.get(keyFor(e)) ?? 0) <= Date.now() &&
          (!known.has(keyFor(e)) ||
            (Date.now() - Date.parse(e.end) < 9 * 86400000 &&
              Date.now() - known.get(keyFor(e)) > archiveTTL)),
      )
      .sort(
        (a, b) => Number(regions.has(b.region)) - Number(regions.has(a.region)) || b.end.localeCompare(a.end),
      );
  }
  async function indexArchives() {
    await refreshCatalog();
    const queue = archiveQueue().slice(0, 25);
    for (const event of queue) {
      if (!running || heldUntil > Date.now()) break;
      await syncEvent(event, false);
      if (database !== ':memory:') await sleep(2400, undefined, { ref: false });
    }
    return queue.length;
  }
  const advancementKey = (e) => 'advancement/' + keyFor(e);
  function nationalTarget(event, official = snapshot(advancementKey(event))?.data) {
    if (stageOf(event) === 'national') return event.division || event.code;
    const target = official?.target;
    return entryEvents.has(String(event.type)) &&
      (target === 'CNCMP' || stageOf(findEvent(event.season, target)) === 'national')
      ? target
      : null;
  }

  const nationalSourceKey = (season, target) => 'national-source/' + season + '/' + target;
  async function refreshNationalSources() {
    const targets = new Map();
    for (const event of seasons().flatMap(ownEvents)) {
      const target = nationalTarget(event);
      if (!validCode(target)) continue;
      const key = nationalSourceKey(event.season, target);
      if (!targets.has(key)) targets.set(key, { season: event.season, target, events: [] });
      targets.get(key).events.push(event);
    }
    await Promise.all(
      [...targets].map(([key, { season, target, events }]) => {
        const championship = findEvent(season, target);
        const interval =
          events.some((event) => phase(event) === 'today') ||
          (championship && phase(championship) === 'today')
            ? matchDayInterval
            : championship && phase(championship) === 'finished'
              ? 6 * hour
              : 5 * minute;
        if (Date.now() - (starts.get(key) ?? snapshot(key)?.updated ?? 0) < interval) return;
        return job(key, async () => {
          starts.set(key, Date.now());
          const old = snapshot(key)?.data;
          const data = parseNationalSources(await get(season + '/advancement/' + target + '/source'));
          publish(key, data);
          if (JSON.stringify(old) === JSON.stringify(data)) return;
          advancementRevision++;
          for (const event of events) notify(event);
        });
      }),
    );
  }

  function updatePlayoffProjections(event, packet = fromRow(readPacket.get(event.season, event.code))) {
    const key = keyFor(event);
    const official = snapshot(advancementKey(event))?.data;
    const { data: body } = packet ?? {};
    if (event.season !== 2026 || !body?.alliances?.length) return;
    const ratings = projections.get(key)?.ratings;
    const qualification = snapshot(qualificationKey(event))?.data.matches;
    const pointRows = snapshot(eventExtrasKey(event))?.data.advancementPoints;
    const catalog = snapshot('calendar/' + event.season)?.data;
    const cached = playoffProjections.get(key);
    const sameInputs =
      cached?.ratings === ratings &&
      cached?.qualification === qualification &&
      cached?.catalog === catalog &&
      cached?.advancementRevision === advancementRevision;
    if (sameInputs && cached.packetUpdated === packet.updated && cached.pointRows === pointRows)
      return cached.result;
    const signature = JSON.stringify([
      body.ranks,
      body.matches,
      body.teams,
      body.alliances,
      body.awards,
      pointRows,
    ]);
    if (sameInputs && cached.signature === signature) {
      cached.packetUpdated = packet.updated;
      cached.pointRows = pointRows;
      return cached.result;
    }
    const playoffs = projectPlayoffs({
      alliances: body.alliances,
      matches: body.matches,
      ratings: ratings ?? [],
      focusTeam: team,
    });
    const nationals =
      entryEvents.has(String(event.type)) && official?.slots > 0 && nationalTarget(event, official);
    const forecast = nationals
      ? forecastEligibility(event, body, official, ratings, qualification, pointRows, catalog, playoffs)
      : undefined;
    const result = { playoffPath: playoffs.path, advancementForecast: forecast };
    playoffProjections.set(key, {
      signature,
      packetUpdated: packet.updated,
      pointRows,
      ratings,
      qualification,
      catalog,
      advancementRevision,
      result,
    });
    return result;
  }

  function forecastEligibility(event, body, official, ratings, qualification, pointRows, catalog, playoffs) {
    const previouslyAdvanced = new Set();
    const earlier = (catalog ?? []).filter(
      (entry) =>
        entry.code !== event.code &&
        entry.region === event.region &&
        entryEvents.has(String(entry.type)) &&
        entry.end <= event.start,
    );
    let eligibilityPending = !catalog;
    for (const source of earlier) {
      const prior = snapshot(advancementKey(source))?.data;
      if (!prior || (prior.target === official.target && prior.slots > 0 && !prior.published))
        eligibilityPending = true;
      if (prior?.target !== official.target) continue;
      for (const { id, status } of prior.entries)
        if (status === 'qualified' || status === 'already') previouslyAdvanced.add(id);
    }
    if (!official.published) {
      const sources = snapshot(nationalSourceKey(event.season, official.target))?.data;
      for (const { id, status } of sources?.additional ?? []) {
        if (status === 'qualified') previouslyAdvanced.add(id);
      }
    }
    const officialStatus = new Map(official.entries.map(({ id, status }) => [id, status]));
    const eligibility = new Map(
      body.teams.map(({ id, region }) => [
        id,
        region ? (region === event.region ? 'eligible' : 'ineligible') : 'unknown',
      ]),
    );
    for (const { id } of body.ranks) {
      const status = officialStatus.get(id);
      if (status === 'qualified') eligibility.set(id, 'eligible');
      else if (status === 'already' || previouslyAdvanced.has(id)) eligibility.set(id, 'already');
      else if (status === 'ineligible' || status === 'declined') eligibility.set(id, status);
      else if (!eligibility.has(id)) eligibility.set(id, 'unknown');
    }
    const data = projectAdvancement({
      ranks: body.ranks,
      alliances: body.alliances,
      matches: body.matches.map((match) => {
        const scoring = match.qual && publishedScoring(qualification, match);
        return scoring ? { ...match, scoring } : match;
      }),
      ratings: ratings ?? [],
      awards: body.awards,
      pointRows: pointRows ?? [],
      eligibility,
      slots: official.slots,
      playoffs,
    });
    return data
      ? {
          ...data,
          eligibilityPending: eligibilityPending || [...eligibility.values()].includes('unknown'),
          updated: Date.now(),
        }
      : undefined;
  }

  async function syncAdvancement(event) {
    const key = advancementKey(event);
    await job(key, async () => {
      starts.set(key, Date.now());
      const data = parseAdvancement(await get(event.season + '/advancement/' + event.code));
      const old = snapshot(key)?.data;
      if (!data.published && old?.published) throw Error('FIRST advancement list is incomplete');
      publish(key, data);
      if (JSON.stringify(old) !== JSON.stringify(data)) {
        advancementRevision++;
        notify(event);
        for (const own of ownEvents(event.season)) {
          if (own.code !== event.code && own.region === event.region) notify(own);
        }
      }
    });
  }
  async function refreshLiveAdvancements() {
    await Promise.all(
      seasons()
        .flatMap(ownEvents)
        .filter((event) => {
          const key = advancementKey(event);
          return (
            entryEvents.has(String(event.type)) &&
            phase(event) === 'today' &&
            Date.now() - (starts.get(key) ?? snapshot(key)?.updated ?? 0) >= matchDayInterval &&
            fromRow(readPacket.get(event.season, event.code))?.data.matches.some((match) => !match.qual)
          );
        })
        .map(syncAdvancement),
    );
  }
  async function indexAdvancements() {
    const own = seasons().flatMap(ownEvents);
    const pinned = new Set(own.map(keyFor));
    const regions = new Set(own.map((e) => e.region));
    const events = [...new Map([...seasons().flatMap(calendar), ...own].map((e) => [keyFor(e), e])).values()];
    const queue = events
      .filter((event) => {
        if (!['2', '3', '4', '7'].includes(String(event.type))) return false;
        const state = phase(event);
        if (state === 'upcoming') return false;
        const key = advancementKey(event);
        if ((errors.get(key) ?? 0) > Date.now()) return false;
        const saved = snapshot(key);
        const recent = Date.now() - Date.parse(event.end) < 9 * 86400000;
        return (
          !saved ||
          ((state === 'today' || recent) &&
            Date.now() - saved.updated > (state === 'today' ? 2 * minute : archiveTTL))
        );
      })
      .sort(
        (a, b) =>
          Number(pinned.has(keyFor(b))) - Number(pinned.has(keyFor(a))) ||
          Number(regions.has(b.region)) - Number(regions.has(a.region)) ||
          b.end.localeCompare(a.end),
      );
    for (const event of queue.slice(0, 20)) {
      if (!running || heldUntil > Date.now()) break;
      await syncAdvancement(event);
      if (database !== ':memory:') await sleep(1800, undefined, { ref: false });
    }
  }
  function repeat(fn, interval) {
    const run = async () => {
      try {
        await fn();
      } catch (error) {
        console.warn('[FIRST] worker', error.message);
      } finally {
        if (running) setTimeout(run, interval).unref();
      }
    };
    void run();
  }
  function start() {
    if (running) return;
    running = true;
    rebuildProjections(seasons().flatMap(ownEvents));
    repeat(refreshOwnCalendar, matchDayInterval);
    repeat(refreshTrackedEvents, 1000);
    repeat(refreshPractice, 1000);
    repeat(refreshQualificationDetails, 1000);
    repeat(() => refreshQualificationDetails(true), 1000);
    repeat(refreshEventExtras, 1000);
    repeat(refreshLiveAdvancements, 1000);
    repeat(refreshNationalSources, 1000);
    repeat(async () => {
      for (const season of seasons()) await directorySync(season);
    }, 30000);
    repeat(indexArchives, 3000);
    repeat(indexAdvancements, 5000);
    if (worldRequest) repeat(refreshWorldRankings, 1000);
  }
  function historyFor(id, season, limit) {
    return historyRows.all(id, season - 2, season, limit).map((r) => JSON.parse(r.body));
  }
  function feed(code, params = new URLSearchParams()) {
    const available = seasons();
    if (!available.length) return { syncing: true, events: [], available };
    const season = available.includes(Number(params.get('season')))
      ? Number(params.get('season'))
      : params.get('previous') === '1'
        ? available[1]
        : available[0];
    const events = ownEvents(season);
    if (params.has('search')) {
      const needle = params.get('search').trim().toLowerCase().slice(0, 80);
      const offset = Math.min(200000, Math.max(0, parseInt(params.get('offset'), 10) || 0));
      const index = snapshot('directory/' + season);
      return {
        teams: searchTeams.all(season, needle, Number(needle) || 0, offset).map((r) => JSON.parse(r.body)),
        count: countMatches.get(season, needle).count,
        total: index?.data.total ?? 0,
        loaded: index?.data.loaded ?? 0,
        busy: !index || pending.has('directory/' + season),
        updated: index?.updated ?? 0,
      };
    }
    if (params.has('history')) {
      const id = Number(params.get('history'));
      if (!Number.isSafeInteger(id) || id <= 0) return null;
      const self = findTeam.get(id, season - 2, season);
      const history = historyFor(id, season, -1);
      const eventTeams = events.some((e) =>
        fromRow(readPacket.get(season, e.code))?.data.teams.some((t) => t.id === id),
      );
      if (!self && !history.length && !eventTeams) return null;
      const { rows, progress } = teamProgress(
        id,
        history,
        findEvent,
        (year, eventCode) => snapshot('advancement/' + year + '/' + eventCode)?.data,
        phase,
      );
      return {
        team: self ? JSON.parse(self.body) : undefined,
        worldRanking: worldRanking(season, id, true),
        data: rows.filter((r) => r.played || r.awards.length > 0).slice(0, 30),
        progress,
        archive: {
          indexed: coverage.get(season - 2, season).count,
          scheduled: [season, season - 1, season - 2].flatMap(calendar).filter((e) => phase(e) === 'finished')
            .length,
        },
      };
    }
    if (params.has('awards')) {
      const data = historyFor(team, season, 30)
        .filter((r) => r.season === season)
        .flatMap((e) => e.awards.map((name) => ({ name, code: e.code })));
      return { data, stale: false };
    }
    const event =
      events.find((e) => e.code === code) ??
      events.find((e) => phase(e) === 'today') ??
      events.find((e) => phase(e) === 'upcoming') ??
      events.at(-1);
    if (!event) return { season, events, available, syncing: !snapshot('own/' + season) };
    const state = phase(event);
    const packet = fromRow(readPacket.get(season, event.code));
    const updated = packet?.updated ?? snapshot('own/' + season)?.updated ?? 0;
    const body = packet?.data;
    const scoredTeams =
      state === 'today'
        ? new Set(body?.matches.filter((m) => m.qual && m.score).flatMap((m) => [...m.red, ...m.blue]))
        : null;
    const ranks =
      state === 'upcoming'
        ? []
        : (body?.ranks.filter((r) => hasOfficialStanding(r) && (!scoredTeams || scoredTeams.has(r.id))) ??
          []);
    const result = {
      season,
      events,
      available,
      event,
      phase: state,
      refreshMs: state === 'today' ? matchDayInterval : 30000,
      updated,
      matches: body?.matches.filter((m) => m.red.includes(team) || m.blue.includes(team)),
      ranking: ranks.find((r) => r.id === team) ?? null,
      stale:
        errors.has(keyFor(event)) ||
        Date.now() - updated >
          (state === 'today' ? matchDayStale : state === 'upcoming' ? 12 * minute : 8 * hour),
      unavailable: !packet,
    };
    if (!params.has('full')) return result;
    const key = practiceKey(event);
    const practiceSource = snapshot(key);
    const projection = projections.get(keyFor(event));
    const practice = {
      matches: projection?.fixtures ?? practiceSource?.data ?? [],
      standings: projection?.standings ?? [],
      updated: practiceSource?.updated ?? null,
      stale:
        errors.has(key) ||
        (state === 'today' && !!practiceSource && Date.now() - practiceSource.updated > matchDayStale),
    };
    const ratings = projection?.ratings ?? [];
    if (!body) return { ...result, practice, ratings };
    const roster = new Map(body.ranks.map(({ id, name }) => [id, { id, name }]));
    for (const t of body.teams) roster.set(t.id, t);
    const qualification = snapshot(qualificationKey(event))?.data.matches;
    const playoff = snapshot(playoffKey(event))?.data.matches;
    const target = nationalTarget(event);
    const national = target ? snapshot(nationalSourceKey(season, target)) : null;
    return {
      ...result,
      practice,
      all: body.matches.map((match) => {
        const scoring = publishedScoring(match.qual ? qualification : playoff, match);
        return scoring ? { ...match, scoring } : match;
      }),
      ranks,
      teams: [...roster.values()],
      ratings,
      metrics: projection?.metrics ?? [],
      worldRankings: [...roster.keys()].flatMap((id) => worldRanking(season, id) ?? []),
      eventExtras: snapshot(eventExtrasKey(event))?.data,
      advancement: snapshot(advancementKey(event))?.data,
      nationalAdvancement: target
        ? {
            target,
            announcement: nationalAnnouncements.get(season + '/' + target),
            sources: national?.data ?? null,
          }
        : undefined,
      ...updatePlayoffProjections(event, packet),
      alliances: body.alliances,
      awards: body.awards,
      rosterStale: !body.rosterTime,
    };
  }
  return Object.assign(feed, {
    start,
    refreshLive,
    refreshPractice,
    refreshQualificationDetails,
    refreshNationalSources,
    refreshWorldRankings,
    refreshCatalog,
    directorySync,
    syncEvent,
    syncAdvancement,
    // Internal bridge for a trusted scouting producer. Replace the event snapshot to apply corrections.
    // Each item is {fixture, team, points, confidence}. Points are single-robot game points on the event's scale.
    replaceScoutingObservations(season, code, observations) {
      const event = ownEvents(season).find((entry) => entry.code === code);
      const matches = fromRow(readPacket.get(season, code))?.data.matches;
      if (!event || !matches) throw new RangeError('Scouting event schedule is unavailable');
      const participants = new Map(matches.map(({ key, red, blue }) => [key, new Set([...red, ...blue])]));
      const sample = new Map();
      for (const { fixture, team, points, confidence } of observations) {
        const key = `${fixture}/${team}`;
        if (
          !participants.get(fixture)?.has(team) ||
          !Number.isFinite(points) ||
          points < 0 ||
          !Number.isFinite(confidence) ||
          confidence <= 0 ||
          confidence > 1 ||
          sample.has(key)
        )
          throw new RangeError('Invalid or duplicate scouting observation');
        sample.set(key, { fixture, team, points, confidence });
      }
      const normalized = [...sample.values()].sort(
        (a, b) => a.fixture.localeCompare(b.fixture) || a.team - b.team,
      );
      const key = scoutingKey(event);
      if (JSON.stringify(snapshot(key)?.data ?? []) === JSON.stringify(normalized)) return false;
      publish(key, normalized);
      if (rebuildProjection(event, true)) notify(event);
      return true;
    },
    refreshPracticeResult(season, code) {
      const event = ownEvents(season).find((entry) => entry.code === code);
      if (!event) return;
      rebuildProjection(event, true);
      notify(event);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    close() {
      running = false;
      worldAbort.abort();
      db.close();
    },
  });
}
