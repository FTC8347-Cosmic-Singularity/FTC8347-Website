import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { firstFeed, teamMatches } from './first.mjs';
import { eventProfiles, projectField } from './first-rating.mjs';
import { forecastMatch } from './first-match-model.mts';
import { practiceStandings } from './first-practice-standings.mjs';
import { parseAdvancement, parseNationalSources, teamProgress } from './first-progress.mjs';
import { openScouting } from './scouting.mjs';
import { openPractice } from './practice.mjs';
import { officialRank, postedQualificationDetails, publishedScoring } from './first-qualification.mjs';
import { allianceRatings } from './first-alliance-ratings.mjs';
import { projectAdvancement, projectPlayoffs, qualificationPoints } from './first-advancement-forecast.mjs';
import { projectRankingPoints } from './first-ranking-points.mjs';

const fixture = {
  tournamentLevel: 'QUALIFICATION',
  matchNumber: 1,
  series: 0,
  teams: [8347, 12, 42, 43].map((teamNumber, i) => ({
    teamNumber,
    station: (i < 2 ? 'Red' : 'Blue') + ((i % 2) + 1),
  })),
  scoreRedFinal: 0,
  scoreBlueFinal: 30,
  scoreRedAuto: 0,
  scoreBlueAuto: 10,
};
const events = [{ code: 'CN', name: 'Example', dateStart: '2026-12-27', dateEnd: '2026-12-27', type: '2' }];
function example(url) {
  const path = new URL(url).pathname;
  if (path.endsWith('/v2.0/')) return { currentSeason: 2026 };
  if (path.endsWith('/events')) return { events: path.includes('/2026/') ? events : [] };
  if (path.includes('/rankings/'))
    return { rankings: [{ teamNumber: 8347, rank: 13, wins: 2, losses: 1, ties: 0 }] };
  if (path.includes('/awards/'))
    return {
      awards: [
        { teamNumber: 42, name: 'Design', eventCode: 'CN' },
        { teamNumber: 42, name: 'Personal', person: 'private', eventCode: 'CN' },
      ],
    };
  if (path.includes('/alliances/')) return { alliances: [{ number: 1, captain: { teamNumber: 42 } }] };
  if (path.includes('/advancement/'))
    return {
      advancesTo: 'CMP',
      slots: 1,
      advancement: [{ team: 8347, status: 'FIRST', slot: 1 }],
    };
  if (path.endsWith('/teams'))
    return {
      teams: [{ teamNumber: 42, nameShort: 'Demo' }, { teamNumber: 8347 }],
      pageCurrent: 1,
      pageTotal: 1,
      teamCountTotal: 2,
    };
  return { schedule: path.endsWith('/qual/hybrid') ? [{ ...fixture, postResultTime: '12:00' }] : [] };
}

test('only on-field 8347 matches and posted scores, including zero', () => {
  const matches = teamMatches([
    { teams: [] },
    { teams: [{ teamNumber: 8347, onField: false }] },
    fixture,
    { ...fixture, postResultTime: '12:00' },
  ]);
  assert.deepEqual(
    matches.map((m) => m.score),
    [null, [0, 30]],
  );
  assert.deepEqual(matches[0].red, [8347, 12]);
  assert.equal(matches[1].posted, '12:00');
  const unassigned = teamMatches([{ tournamentLevel: 'PLAYOFF', matchNumber: 9, teams: [] }], 0);
  assert.equal(unassigned.length, 1);
  assert.deepEqual(unassigned[0].red, []);
});
test('unconfigured portal makes no requests', () => {
  assert.deepEqual(firstFeed()(), { disabled: true });
});

const bracketSeeds = [
  [19612, 30066],
  [36101, 19603],
  [12527, 8347],
  [38310, 34088],
  [19965, 28660],
  [31971, 27501],
];
const bracketRanks = [
  19612,
  30066,
  36101,
  12527,
  38310,
  19965,
  19603,
  34088,
  31971,
  27501,
  8347,
  28660,
  ...Array.from({ length: 12 }, (_, index) => 40000 + index),
];
const settledPlayoff = (series, red, blue, winner, outcomes) => ({
  key: `P-${series}-1`,
  label: `Playoff Match ${series}`,
  qual: false,
  red: bracketSeeds[red - 1],
  blue: bracketSeeds[blue - 1],
  score: winner === red ? [200, 100] : [100, 200],
  outcomes,
});
const forecastFixture = {
  ranks: bracketRanks.map((id, index) => ({ id, rank: index + 1, wins: 1 })),
  alliances: bracketSeeds.map((teams, index) => ({ seed: index + 1, teams })),
  ratings: [],
  awards: [],
  pointRows: [],
  slots: 6,
  matches: [settledPlayoff(1, 4, 5, 5), settledPlayoff(2, 3, 6, 3)],
  eligibility: new Map([
    [19612, 'already'],
    [30066, 'already'],
    [36101, 'already'],
    [19603, 'already'],
    [28660, 'already'],
    [27501, 'already'],
    [34088, 'ineligible'],
  ]),
};

test('national forecasts apply FIRST qualification points, skips, bracket updates and awards', () => {
  assert.deepEqual(
    [1, 2, 3, 4, 12, 13, 14, 25, 26, 27, 28].map((rank) => qualificationPoints(rank, 28)),
    [16, 15, 14, 14, 10, 10, 10, 6, 5, 5, 4],
  );
  const predict = (updates = {}) => projectAdvancement({ ...forecastFixture, ...updates });
  const find = (data, team = 8347) => data.rows.find(({ id }) => id === team);
  const start = predict();
  assert.equal(find(start, 19612).rank, null);
  assert.equal(find(start, 34088).status, 'ineligible');
  assert.equal(find(start).qualification, 10);
  assert.equal(find(start).selection, 18);
  assert.equal(find(start).playoff, 0);
  assert.deepEqual([find(start).best, find(start).worst], [2, 5]);
  const atCut = predict({ slots: 3 });
  assert.ok(find(atCut).directChance[0] > 0 && find(atCut).directChance[1] < 1);
  assert.equal(find(atCut).pointsToCut, 0);
  const outside = predict({ slots: 1 });
  assert.deepEqual(find(outside).directChance, [0, 0]);
  assert.ok(find(outside).pointsToCut > 0);

  const m4 = settledPlayoff(4, 2, 3, 2, [-1, 1]);
  const matches = [...forecastFixture.matches, m4];
  const live = predict({ matches });
  assert.equal(find(live).playoff, 10, 'FIRST winner flags override raw scores');
  assert.ok(find(live).points > find(start).points);
  const afterAward = predict({
    matches,
    awards: [
      { id: 40001, name: 'Inspire Award' },
      { id: 40001, name: 'Inspire Award' },
      { id: 40001, name: 'Winning Alliance - Captain' },
    ],
  });
  assert.equal(find(afterAward, 40001).judging, 60);
  assert.ok(find(afterAward, 40001).points >= 60);
  assert.ok(find(afterAward, 19612).scoreRank > 0);
  assert.equal(find(afterAward, 19612).rank, null);
  assert.equal(find(afterAward, 40001).best, 1);
  assert.ok(find(afterAward).best > find(live).best);
  const judgesChoice = predict({ matches, awards: [{ id: 8347, name: "Judges' Choice Award", place: 1 }] });
  assert.equal(find(judgesChoice).judging, 12);
  const official = predict({
    matches,
    pointRows: bracketRanks.map((team) => ({
      team,
      points: [team === 8347 ? 42 : 16, 0, 0, 0, team === 8347 ? 42 : 16],
    })),
  });
  assert.equal(official.officialPoints, true);
  assert.equal(find(official).directChance, null);
  assert.deepEqual(
    [find(official).rank, find(official).best, find(official).worst, find(official).points],
    [1, 1, 1, 42],
  );
});

test('live advancement feeds apply a prior event cutoff and update the selected team after play', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-27T08:39:00Z') });
  const current = { ...events[0], code: 'CNQ', regionCode: 'CN' };
  const prior = { ...current, code: 'CNOLD', dateStart: '2026-12-26', dateEnd: '2026-12-26' };
  let stage = 0;
  const request = async (url) => {
    const { pathname, searchParams } = new URL(url);
    const path = pathname.split('/').slice(2).join('/');
    if (!path) return Response.json({ currentSeason: 2026 });
    if (path.endsWith('/events'))
      return Response.json({
        events: !path.startsWith('2026/')
          ? []
          : searchParams.has('teamNumber')
            ? [current]
            : [prior, current],
      });
    if (path === '2026/advancement/CNQ')
      return Response.json({ advancesTo: 'CNCMP', slots: 6, advancement: [] });
    if (path === '2026/advancement/CNCMP/source')
      return Response.json(
        stage
          ? [
              {
                advancedFrom: null,
                advancedFromRegion: null,
                slots: 1,
                advancement: [{ team: 40001, criteria: 'Manual Advancement', status: 'FIRST' }],
              },
            ]
          : [],
      );
    if (path === '2026/advancement/CNOLD')
      return Response.json({
        advancesTo: 'CNCMP',
        slots: 2,
        advancement: [
          { team: 19612, slot: 1, status: 'FIRST' },
          { team: 30066, slot: 2, status: 'FIRST', declined: true },
        ],
      });
    if (path === '2026/rankings/CNQ')
      return Response.json({
        rankings: bracketRanks.map((teamNumber, index) => ({ teamNumber, rank: index + 1, wins: 1 })),
      });
    if (path === '2026/teams')
      return Response.json({
        teams: bracketRanks.map((teamNumber) => ({ teamNumber, homeRegion: 'CN' })),
        pageCurrent: 1,
        pageTotal: 1,
      });
    if (path === '2026/awards/CNQ')
      return Response.json({ awards: stage ? [{ teamNumber: 8347, name: 'Design Award', series: 1 }] : [] });
    if (path === '2026/alliances/CNQ')
      return Response.json({
        alliances: bracketSeeds.map(([captain, partner], index) => ({
          number: index + 1,
          captain: { teamNumber: captain },
          round1: { teamNumber: partner },
        })),
      });
    if (path.endsWith('/qual/hybrid'))
      return Response.json({
        schedule: bracketRanks.map((id, index) => ({
          ...fixture,
          matchNumber: index + 1,
          postResultTime: '15:30',
          teams: [{ teamNumber: id, station: 'Red1' }],
        })),
      });
    if (path.endsWith('/playoff/hybrid'))
      return Response.json({
        schedule: forecastFixture.matches.map((match, index) => ({
          tournamentLevel: 'PLAYOFF',
          series: index + 1,
          matchNumber: 1,
          description: match.label,
          postResultTime: '16:20',
          scoreRedFinal: match.score[0],
          scoreBlueFinal: match.score[1],
          teams: [...match.red, ...match.blue].map((teamNumber, i) => ({
            teamNumber,
            station: i < 2 ? 'Red' : 'Blue',
          })),
        })),
      });
    throw Error('Unexpected FIRST path ' + path);
  };
  const read = firstFeed('user', 'token', { request });
  const params = new URLSearchParams('season=2026&event=CNQ&full');
  await read.refreshLive();
  await read.refreshCatalog();
  await read.syncAdvancement({ ...prior, season: 2026 });
  await read.syncAdvancement({ ...current, season: 2026 });
  await read.refreshNationalSources();
  const first = read('CNQ', params).advancementForecast;
  assert.equal(first.rows.find((row) => row.id === 19612).status, 'already');
  assert.equal(first.rows.find((row) => row.id === 30066).status, 'eligible');
  assert.equal(first.rows.find((row) => row.id === 8347).judging, 0);
  assert.equal(read('CNQ', params).nationalAdvancement.sources.additionalSlots, null);
  const announcement = read('CNQ', params).nationalAdvancement.announcement;
  assert.equal(announcement.count, 20);
  assert.equal(announcement.championshipSize, 80);
  assert.equal(announcement.teams.length, announcement.count);
  assert.equal(new Set(announcement.teams.map(({ id }) => id)).size, announcement.count);
  assert.deepEqual(announcement.teams[0], { id: 34088, location: '新加坡' });
  assert.deepEqual(announcement.teams.at(-1), { id: 19877, location: '重庆' });
  assert.equal(read('CNQ', params).advancementForecast.updated, first.updated);
  stage++;
  t.mock.timers.setTime(Date.now() + 10000);
  await read.refreshLive();
  await read.refreshNationalSources();
  const next = read('CNQ', params).advancementForecast;
  assert.equal(next.slots, 6);
  assert.equal(next.rows.find((row) => row.id === 40001).status, 'already');
  assert.equal(next.rows.find((row) => row.id === 40001).rank, null);
  assert.equal(read('CNQ', params).nationalAdvancement.sources.additionalSlots, 1);
  assert.equal(next.rows.find((row) => row.id === 8347).judging, 12);
  assert.equal(next.updated - first.updated, 10000);
  assert.ok(
    next.rows.find((row) => row.id === 8347).points > first.rows.find((row) => row.id === 8347).points,
  );
});

test('national sources keep manual advancement separate and count unique accepted teams', () => {
  const points = (team) => ({ team, status: 'FIRST', criteria: 'Points' });
  const manual = (team, fields = {}) => ({
    team,
    status: 'FIRST',
    criteria: 'Manual Advancement',
    ...fields,
  });
  const sources = parseNationalSources([
    { advancedFrom: 'CNQ1', slots: 6, advancement: [points(8347)] },
    { advancedFrom: 'CNQ2', slots: 6, advancement: [points(8347), points(12), manual(13)] },
    {
      advancedFrom: null,
      slots: 5,
      advancement: [manual(8347), manual(13), manual(14), manual(14), manual(15, { declined: true })],
    },
  ]);
  assert.deepEqual(sources, {
    directSlots: 12,
    directTeams: 2,
    additionalSlots: 5,
    additional: [
      { id: 13, status: 'qualified' },
      { id: 14, status: 'qualified' },
      { id: 15, status: 'declined' },
    ],
  });
});

test('8347 follows the official win and loss branches, including a bracket reset', () => {
  const plan = (matches) => projectPlayoffs({ ...forecastFixture, matches, focusTeam: 8347 }).path.next;
  const first = plan(forecastFixture.matches);
  assert.equal(first.match, 4);
  assert.deepEqual(first.opponents, [2]);
  assert.equal(first.win.match, 7);
  assert.equal(first.loss.match, 6);
  assert.equal(first.loss.loss.place, 5);
  assert.equal(first.win.win.match, 10);
  assert.equal(first.win.win.win.place, 1);
  assert.equal(first.win.win.loss.match, 11);
  assert.equal(first.win.win.loss.loss.place, 2);
  const post = plan([...forecastFixture.matches, settledPlayoff(4, 2, 3, 2)]);
  assert.equal(post.match, 6);
  assert.deepEqual(post.opponents, [4]);
});

test('world ranks stay separate from official ranks and survive an upstream failure and restart', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-27T02:00:00Z') });
  const path = mkdtempSync(join(tmpdir(), 'ftc-world-'));
  const database = join(path, 'first.sqlite');
  const request = async (url) => Response.json(example(url));
  let calls = 0;
  let offline = false;
  const worldRequest = async (url, options) => {
    assert.equal(url, 'https://api.ftcscout.org/graphql');
    assert.equal(options.headers.Authorization, undefined);
    calls++;
    if (offline) return new Response('', { status: 503 });
    const { query } = JSON.parse(options.body);
    const data = Object.fromEntries(
      [...query.matchAll(/(s(\d+)t(\d+)): teamByNumber/g)].map(([, key, season, id]) => [
        key,
        Number(id) === 8347 && Number(season) === 2026
          ? {
              quickStats: {
                season: Number(season),
                number: Number(id),
                count: 6398,
                tot: { value: 97.58, rank: 188 },
                auto: { value: 19.55, rank: 882 },
                dc: { value: 82.39, rank: 116 },
                eg: { value: 3.92, rank: 4536 },
              },
            }
          : { quickStats: null },
      ]),
    );
    return Response.json({ data });
  };
  let feed = firstFeed('example', 'private', { database, request, worldRequest });
  const field = new URLSearchParams('full&season=2026');
  const team = new URLSearchParams('history=8347&season=2026');
  try {
    await feed.refreshLive();
    assert.equal(feed('CN', field).ranking.rank, 13);
    assert.equal(feed('CN', field).worldRankings.length, 0);
    assert.equal(feed(null, team).worldRanking, undefined);
    assert.equal(calls, 0);
    await feed.refreshWorldRankings();
    assert.equal(calls, 1);
    const world = feed(null, team).worldRanking;
    assert.equal(world.count, 6398);
    assert.equal(world.total.rank, 188);
    assert.equal(world.teleop.rank, 116);
    assert.deepEqual(feed('CN', field).worldRankings, [world]);
    assert.equal(feed(null, new URLSearchParams('history=42&season=2026')).worldRanking, null);
    t.mock.timers.tick(9999);
    await feed.refreshWorldRankings();
    assert.equal(calls, 1);
    t.mock.timers.tick(1);
    offline = true;
    await feed.refreshWorldRankings();
    assert.equal(calls, 2);
    assert.deepEqual(feed(null, team).worldRanking, world);
    offline = false;
    t.mock.timers.tick(9999);
    await feed.refreshWorldRankings();
    assert.equal(calls, 2);
    t.mock.timers.tick(1);
    await feed.refreshWorldRankings();
    assert.equal(calls, 3);
    const recovered = feed(null, team).worldRanking;
    assert.equal(recovered.total.rank, world.total.rank);
    assert.ok(recovered.updated > world.updated);
    feed.close();
    feed = firstFeed('example', 'private', { database, request, worldRequest });
    assert.deepEqual(feed(null, team).worldRanking, recovered);
    assert.equal(calls, 3);
  } finally {
    feed.close();
    rmSync(path, { recursive: true, force: true });
  }
});

test('OPR and DPR recover known alliance contributions without counting repeats or playoffs', () => {
  const make = (key, red, blue) => ({
    key,
    qual: true,
    reliable: true,
    red,
    blue,
    score: [red, blue].map((alliance) => alliance.reduce((sum, id) => sum + id * 10, 0)),
    auto: [red, blue].map((alliance) => alliance.reduce((sum, id) => sum + id * 3, 0)),
  });
  const matches = [make('Q1', [1, 2], [3, 4]), make('Q2', [1, 3], [2, 4]), make('Q3', [1, 4], [2, 3])];
  const ratings = allianceRatings([...matches, matches[0], { ...matches[0], key: 'P1', qual: false }]);
  const team = ratings.find(({ id }) => id === 1);
  assert.deepEqual(team, {
    id: 1,
    games: 3,
    opr: 10,
    dpr: 40,
    ccwm: -30,
    auto: 3,
    teleop: null,
    endGame: null,
  });
  assert.equal(ratings.find(({ id }) => id === 4).ccwm, 30);
  assert.equal(allianceRatings([matches[0]])[0].opr, 15);
  assert.deepEqual(allianceRatings([{ ...matches[0], reliable: false }]), []);
});

test('qualification standings keep official averages separately from game-by-game scoring', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-27T02:00:00Z') });
  let redTotal = 0;
  let detailedTotal = 0;
  let scoreRequests = 0;
  const request = async (url) => {
    const path = new URL(url).pathname;
    if (path.endsWith('/qual/hybrid'))
      return Response.json({
        schedule: [
          { ...fixture, scoreRedFinal: redTotal, postResultTime: '12:00', redWins: false, blueWins: true },
        ],
      });
    if (path.includes('/rankings/'))
      return Response.json({
        rankings: [
          {
            ...example(url).rankings[0],
            matchesPlayed: 6,
            matchesCounted: 6,
            sortOrder1: 3.3333,
            sortOrder2: 116.8333,
            sortOrder3: 4.5,
            sortOrder4: 37.8333,
            dq: 0,
          },
        ],
      });
    if (path.includes('/scores/')) {
      scoreRequests++;
      return Response.json({
        matchScores: [
          {
            matchLevel: 'QUALIFICATION',
            matchSeries: 0,
            matchNumber: 1,
            alliances: [
              {
                alliance: 'Blue',
                totalPoints: 30,
                autoPoints: 10,
                swarmRP: true,
                pollinator1RP: false,
                pollinator2RP: false,
              },
              {
                alliance: 'Red',
                totalPoints: detailedTotal,
                autoPoints: 0,
                swarmRP: false,
                pollinator1RP: false,
                pollinator2RP: false,
              },
            ],
          },
        ],
      });
    }
    return Response.json(example(url));
  };
  const feed = firstFeed('user', 'token', { request });
  t.after(() => feed.close());
  const read = () => feed('CN', new URLSearchParams('full'));
  await feed.refreshLive();
  const { ranking } = read();
  assert.equal(ranking.averageRP, 3.3333);
  assert.equal(ranking.totalRP, 20);
  assert.equal(ranking.dq, 0);
  assert.deepEqual(ranking.tiebreaks, [116.8333, 4.5, 37.8333]);
  assert.equal(read().all[0].scoring, undefined);
  assert.equal(scoreRequests, 0, 'page requests never fetch upstream');
  await feed.refreshQualificationDetails();
  assert.equal(scoreRequests, 1);
  assert.deepEqual(read().all[0].outcomes, [-1, 1]);
  assert.equal(read().all[0].scoring[0].auto, 0);
  assert.equal(read().all[0].scoring[1].bonus.swarmRP, true);
  t.mock.timers.tick(10000);
  redTotal = 5;
  await feed.refreshLive();
  assert.equal(
    read().all[0].scoring,
    undefined,
    'details from the previous score are suppressed after a correction',
  );
  detailedTotal = 5;
  await feed.refreshQualificationDetails();
  assert.equal(read().all[0].scoring[0].total, 5);
  assert.equal(officialRank({ sortOrder1: 2.25, matchesCounted: 3 }).totalRP, null);
  assert.equal(publishedScoring(postedQualificationDetails(2026, []), { key: 'Q-0-1', score: [0, 0] }), null);
});
test('public reads use durable snapshots and never cause upstream reads', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-27T02:00:00Z') });
  const path = mkdtempSync(join(tmpdir(), 'ftc-first-'));
  const database = join(path, 'first.sqlite');
  t.after(() => rmSync(path, { recursive: true, force: true }));
  let calls = 0;
  let offline = false;
  const request = async (url) => {
    calls++;
    if (offline) throw Error('offline');
    return Response.json(example(url));
  };
  let feed = firstFeed('example', 'private', { database, request });
  assert.equal(feed().syncing, true);
  assert.equal(calls, 0);
  await feed.refreshLive();
  await feed.directorySync(2026);
  await feed.syncAdvancement({ season: 2026, code: 'CN' });
  const warmed = calls;
  const a = feed('../bad');
  assert.equal(a.event.code, 'CN');
  assert.equal(a.ranking.rank, 13);
  assert.deepEqual(a.matches[0].score, [0, 30]);
  assert.equal(JSON.stringify(a).includes('private'), false);
  assert.equal(feed('CN', new URLSearchParams('full')).teams.length, 2);
  assert.deepEqual(feed('CN', new URLSearchParams('history=42')).data[0].awards, ['Design']);
  assert.equal(feed('CN', new URLSearchParams('history=8347')).progress[0].routes[0].state, 'qualified');
  assert.equal(feed('CN', new URLSearchParams('history=999')), null);
  assert.equal(feed('CN', new URLSearchParams('search=demo')).teams[0].id, 42);
  assert.equal(calls, warmed);
  feed.close();
  feed = firstFeed('example', 'private', { database, request });
  try {
    assert.equal(feed().updated, a.updated);
    assert.equal(calls, warmed);
    offline = true;
    t.mock.timers.tick(31000);
    await feed.refreshLive();
    const cached = feed();
    assert.equal(cached.stale, true);
    assert.deepEqual(cached.matches[0].score, [0, 30]);
    assert.equal(cached.updated, a.updated);
  } finally {
    feed.close();
  }
});
test('seed ranks do not enter standings or history, even in an existing SQLite snapshot', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-26T09:00:00Z') });
  const path = mkdtempSync(join(tmpdir(), 'ftc-first-standings-'));
  const database = join(path, 'first.sqlite');
  t.after(() => rmSync(path, { recursive: true, force: true }));
  let results = false;
  const request = async (url) => {
    const endpoint = new URL(url).pathname;
    if (endpoint.endsWith('/qual/hybrid'))
      return Response.json({ schedule: [results ? { ...fixture, postResultTime: '12:00' } : fixture] });
    if (endpoint.includes('/rankings/'))
      return Response.json({
        rankings: [
          { teamNumber: 8347, rank: 15, wins: 0, losses: Number(results), ties: 0 },
          { teamNumber: 99, teamName: 'Pending', rank: 7, wins: 0, losses: 0, ties: 0 },
        ],
      });
    return Response.json(example(url));
  };
  const feed = firstFeed('example', 'private', { database, request });
  try {
    await feed.refreshLive();
    const legacy = new DatabaseSync(database);
    const row = JSON.parse(legacy.prepare('SELECT body FROM history WHERE id=8347').get().body);
    assert.equal(row.rank, null);
    legacy.prepare('UPDATE history SET body=? WHERE id=8347').run(
      JSON.stringify({
        ...row,
        rank: 15,
        field: 24,
        wins: 0,
        losses: 0,
        ties: 0,
      }),
    );
    legacy.close();

    const event = () => feed('CN', new URLSearchParams('full'));
    const history = () => feed('CN', new URLSearchParams('history=8347'));
    assert.equal(event().ranking, null);
    assert.deepEqual(event().ranks, []);
    assert.ok(
      event().teams.some((r) => r.id === 99),
      'registered teams remain discoverable',
    );
    assert.deepEqual(history().data, []);
    assert.equal(history().progress[0].qualifiers, 0);

    t.mock.timers.tick(86400000);
    results = true;
    await feed.refreshLive();
    assert.deepEqual(
      event().ranks.map((r) => r.id),
      [8347],
    );
    assert.equal(history().data[0].rank, 15);
    assert.equal(history().progress[0].qualifiers, 1);
    assert.equal(history().progress[0].qualifying, 1);
  } finally {
    feed.close();
  }
});
test('advancement and championship division results remain separate from downstream participation', () => {
  assert.equal(
    parseAdvancement({ advancesTo: null, slots: 2, advancement: [{ team: 12, status: 'FIRST' }] }).published,
    true,
  );
  const events = {
    Q: { code: 'Q', name: 'Qual', type: '2', start: '2026-01-11' },
    N: { code: 'N', name: 'China Championship', type: '4', region: 'CN', start: '2026-02-15' },
    N1: { code: 'N1', name: 'Luban Division', type: '4', region: 'CN', division: 'N', start: '2026-02-15' },
  };
  const lists = {
    Q: parseAdvancement({
      advancesTo: 'N',
      slots: 1,
      advancement: [
        { team: 12, status: 'ALREADY_ADVANCING', slot: 1 },
        { team: 8347, status: 'FIRST', slot: 2 },
      ],
    }),
    N: parseAdvancement({
      advancesTo: 'FIRST Championship & Premier Events',
      slots: 1,
      advancement: [
        { team: 8347, status: 'FIRST', slot: 1, declined: true },
        { team: 42, status: 'FIRST', slot: 2 },
      ],
    }),
  };
  const row = (code, fields = {}) => ({
    ...events[code],
    season: 2025,
    rank: null,
    field: 0,
    wins: null,
    losses: null,
    ties: null,
    games: [],
    awards: [],
    ...fields,
  });
  const records = [
    row('Q', { rank: 9, wins: 1, games: [{ qual: true }] }),
    row('N'),
    row('N1', {
      rank: 26,
      field: 38,
      losses: 1,
      games: [{ qual: true }, { qual: false }],
    }),
  ];
  const result = teamProgress(
    8347,
    records,
    (_, code) => events[code],
    (_, code) => lists[code],
    () => 'finished',
  );
  const season = result.progress[0];
  assert.equal(season.qualifying, 2);
  assert.equal(season.playoffs, 1);
  assert.equal(season.finals.length, 1);
  assert.equal(season.finals[0].advanced, true);
  assert.equal(season.finals[0].results.find((r) => r.division).rank, 26);
  assert.equal(result.rows[0].advancement.slot, 2);
  assert.equal(result.rows[1].advancement.state, 'declined');
  assert.equal(season.routes.find((r) => r.source === 'N').state, 'declined');
  const qualificationOnly = teamProgress(
    8347,
    records.slice(0, 1),
    (_, code) => events[code],
    (_, code) => lists[code],
    () => 'upcoming',
  );
  assert.equal(qualificationOnly.progress[0].finals[0].advanced, true);
  assert.deepEqual(qualificationOnly.progress[0].finals[0].results, []);
});
test('ratings use valid samples and earlier event percentiles with no synthetic history', () => {
  const teams = [8347, 12, 42, 43, 45].map((id) => ({ id }));
  const past = { ...events[0], start: '2026-10-01', season: 2026 };
  const next = { ...past, code: 'UP', start: '2026-12-27' };
  const matches = teamMatches(
    Array.from({ length: 6 }, (_, i) => ({ ...fixture, matchNumber: i, postResultTime: '12:00' })),
    0,
  );
  const archive = eventProfiles(past, matches, [], [], teams);
  const input = new Map(archive.map((r) => [r.id, [r]]));
  const rows = projectField(next, [], input);
  assert.equal(rows[0].rank, 1);
  assert.ok(rows[0].index > 50);
  assert.equal(rows.find((r) => r.id === 8347).games, 6);
  assert.equal(rows.find((r) => r.id === 45).index, null);
  assert.ok(projectField({ ...next, start: '2026-09-01' }, [], input).every((r) => r.index === null));
});
test('historical finishes inform projections and overlapping events are excluded', () => {
  const event = { season: 2026, code: 'Q2', start: '2026-11-22' };
  const earlier = {
    season: 2026,
    code: 'Q1',
    start: '2026-11-14',
    end: '2026-11-16',
    field: 24,
    wins: 4,
    model: { games: 6, percentile: 60, points: 80 },
  };
  const history = new Map([
    [1, [{ ...earlier, rank: 5 }]],
    [2, [{ ...earlier, rank: 20 }]],
    [3, [{ ...earlier, rank: 1, end: event.start }]],
    [4, [{ ...earlier, rank: 1, season: 2027 }]],
  ]);
  const rows = projectField(event, [], history);
  assert.deepEqual(
    rows.map((r) => [r.id, r.rank]),
    [
      [1, 1],
      [2, 2],
      [3, null],
      [4, null],
    ],
  );
});
test('previous-season scoring is compared within that season and requires enough comparable teams', () => {
  const event = { season: 2026, code: 'Q2', start: '2026-11-22' };
  const predict = (scale, count) =>
    projectField(
      event,
      [],
      new Map(
        [20, 37, 58, 76, 99].slice(0, count).map((points, id) => [
          id + 1,
          [
            {
              season: 2025,
              code: 'Q1',
              start: '2025-11-14',
              field: 24,
              rank: 12,
              wins: 3,
              model: { games: 6, percentile: 50, points: points * scale },
            },
          ],
        ]),
      ),
    );
  const comparable = predict(1, 5);
  assert.equal(comparable[0].id, 5);
  assert.deepEqual(predict(10, 5), comparable);
  assert.ok(predict(1, 4).every((r) => r.rank === 1));
});
test('venue power stays separate from projected rank and published results replace expected wins', () => {
  const event = { season: 2026, code: 'Q2', start: '2026-11-22' };
  const history = new Map(
    [60, 60, 97, 92, 25, 16].map((percentile, i) => [
      i + 1,
      [
        {
          season: 2026,
          code: 'Q1',
          start: '2026-11-14',
          model: { games: 6, percentile, points: 70 },
        },
      ],
    ]),
  );
  const board = [
    { key: 'Q1', qual: true, reliable: true, red: [1, 6], blue: [3, 4] },
    { key: 'Q2', qual: true, reliable: true, red: [2, 3], blue: [5, 6] },
  ];
  const pair = (matches) => {
    const rows = projectField(event, [], history, matches);
    return [rows.find((r) => r.id === 1), rows.find((r) => r.id === 2)];
  };
  const [hard, easy] = pair(board);
  assert.equal(hard.index, easy.index);
  assert.equal(hard.strengthRank, easy.strengthRank);
  assert.ok(hard.rank > easy.rank);
  assert.equal(hard.remaining, 1);
  assert.ok(hard.remainingWins < easy.remainingWins);
  const final = board.map((match, index) => ({ ...match, score: index === 0 ? [80, 30] : [30, 80] }));
  const [won, lost] = pair(final);
  assert.ok(won.rank < lost.rank);
  assert.equal(won.remainingWins, null);
  assert.deepEqual(pair([...final, final[0]]), [won, lost]);
  const [withPlayoff] = pair([...final, { ...final[0], key: 'P1', qual: false }]);
  assert.equal(withPlayoff.games, won.games + 1);
  assert.equal(withPlayoff.remaining, 0);
  const [officialLoser, officialWinner] = pair(
    final.map((match, index) => ({ ...match, outcomes: index ? [1, -1] : [-1, 1] })),
  );
  assert.ok(officialLoser.rank > officialWinner.rank);
  const [surrogate, regular] = pair([{ ...board[0], exceptions: { 1: 'surrogate' } }, board[1]]);
  assert.equal(surrogate.remaining, 0);
  assert.equal(regular.remaining, 1);
});
test('live odds respond to sustained changes across partners and cool after an isolated spike', () => {
  const event = { season: 2026, code: 'Q2', start: '2026-11-24' };
  const teams = Array.from({ length: 8 }, (_, index) => ({ id: index + 1 }));
  const rounds = [
    [
      [1, 2],
      [3, 4],
      [5, 6],
      [7, 8],
    ],
    [
      [1, 3],
      [5, 7],
      [2, 4],
      [6, 8],
    ],
    [
      [1, 5],
      [2, 6],
      [3, 7],
      [4, 8],
    ],
    [
      [1, 4],
      [5, 8],
      [2, 3],
      [6, 7],
    ],
    [
      [1, 6],
      [3, 8],
      [2, 5],
      [4, 7],
    ],
    [
      [1, 7],
      [2, 8],
      [3, 5],
      [4, 6],
    ],
    [
      [1, 8],
      [4, 5],
      [2, 7],
      [3, 6],
    ],
  ];
  const probability = (changes) => {
    const matches = changes.flatMap((delta, round) => {
      const [red, blue, otherRed, otherBlue] = rounds[round % rounds.length];
      return [
        { key: `Q-${round}-0`, red, blue, score: [100 + delta, 100] },
        { key: `Q-${round}-1`, red: otherRed, blue: otherBlue, score: [100, 100] },
      ].map((match) => ({ ...match, qual: true, reliable: true, time: String(round).padStart(2, '0') }));
    });
    const scores = new Map(projectField(event, teams, new Map(), matches).map((row) => [row.id, row]));
    return forecastMatch([1, 2], [3, 4], scores).redWin;
  };
  const steady = [0, 0, 0, 0, 0];
  const before = probability(steady);
  const spike = probability([...steady, 72]);
  const sustained = probability([...steady, 72, 72, 72, 72]);
  const reverted = probability([...steady, 72, 0, 0, 0]);
  const decline = probability([...steady, -72, -72, -72, -72]);
  assert.ok(spike > before);
  assert.ok(sustained > spike + 0.1);
  assert.ok(reverted < spike);
  assert.ok(decline < before - 0.1);
});
test('2v2 probabilities respond to partner changes, preserve symmetry and identify sparse lineups', () => {
  const ratings = new Map([77, 28, 54, 52, 65, 50].map((index, i) => [i + 1, { index, local: null }]));
  const weak = forecastMatch([1, 2], [3, 4], ratings);
  const strong = forecastMatch([1, 5], [3, 4], ratings);
  const reversed = forecastMatch([3, 4], [1, 2], ratings);
  assert.ok(strong.redWin > weak.redWin);
  assert.equal(weak.redWin, reversed.blueWin);
  assert.equal(weak.tie, reversed.tie);
  assert.ok(Math.abs(weak.redWin + weak.blueWin + weak.tie - 1) < 1e-12);
  const neutral = forecastMatch([1, 6], [3, 4], ratings);
  const missing = forecastMatch([1, 99], [3, 4], ratings);
  assert.equal(missing.known, 3);
  assert.ok(Math.abs(missing.redWin - missing.blueWin) < Math.abs(neutral.redWin - neutral.blueWin));
  assert.equal(forecastMatch([1, 2], [2, 4], ratings), null);
  assert.equal(forecastMatch([1, 2], [98, 99], ratings), null);
});
test('RP projections reconcile official totals, estimate each bonus and exclude surrogate appearances', () => {
  const bonus = (swarmRP, pollinator1RP, pollinator2RP) => ({
    bonus: { swarmRP, pollinator1RP, pollinator2RP },
  });
  const posted = {
    key: 'Q-0-1',
    qual: true,
    reliable: true,
    red: [1, 2],
    blue: [3, 4],
    score: [120, 100],
    scoring: [bonus(true, true, false), bonus(false, false, false)],
  };
  const upcoming = { ...posted, key: 'Q-0-2', score: null, scoring: null, exceptions: { 2: 'surrogate' } };
  const standings = [{ id: 1, rank: 1, counted: 1, averageRP: 5, totalRP: 5 }];
  const ratings = new Map([1, 2, 3, 4].map((id) => [id, { index: 50, local: null }]));
  const estimated = projectRankingPoints(2026, [posted, upcoming], standings, ratings);
  assert.equal(estimated.get(1).remaining, 1);
  assert.equal(estimated.get(2).remaining, 0);
  assert.ok(estimated.get(1).remainingBonus.swarmRP > estimated.get(3).remainingBonus.swarmRP);
  assert.ok(estimated.get(1).remainingBonus.swarmRP > estimated.get(1).remainingBonus.pollinator2RP);
  assert.equal(estimated.get(2).total, 5);
  assert.equal(projectRankingPoints(2026, [upcoming], [], ratings).size, 0);
  assert.ok(projectRankingPoints(2026, [upcoming], [], ratings, [posted]).get(1).estimated);

  const corrected = { ...posted, score: [120, 100], scoring: undefined, outcomes: [-1, 1] };
  const final = projectRankingPoints(2026, [corrected], standings, ratings);
  assert.deepEqual([final.get(1).total, final.get(1).estimated, final.get(1).officialRank], [5, false, 1]);
  assert.equal(final.has(2), false);
});
test('alliance scoring distinguishes teams with equal qualification records', () => {
  const event = { season: 2026, code: 'Q2', start: '2026-11-22' };
  const history = new Map(
    [1, 2, 3, 4, 5, 6, 7, 8].map((id) => [
      id,
      [{ season: 2026, start: '2026-11-14', model: { games: 6, percentile: 50, points: 70 } }],
    ]),
  );
  const fixtures = [
    { key: 'Q1', qual: true, reliable: true, red: [1, 2], blue: [3, 4], score: [105, 64] },
    { key: 'Q2', qual: true, reliable: true, red: [5, 6], blue: [7, 8], score: [50, 40] },
  ];
  const ratings = new Map(projectField(event, [], history, fixtures).map((row) => [row.id, row]));
  const higherScoring = ratings.get(1);
  const lowerScoring = ratings.get(5);
  assert.ok(higherScoring.index > lowerScoring.index);
  assert.ok(higherScoring.rank < lowerScoring.rank);
  assert.equal(higherScoring.remainingWins, null);
});
test('the match-day sync publishes a non-8347 fixture result after ten seconds', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-27T02:00:00Z') });
  const outsiders = {
    ...fixture,
    teams: fixture.teams.map((r, i) => ({ ...r, teamNumber: 200 + i })),
  };
  let published = false;
  const request = async (url) =>
    Response.json(
      url.endsWith('/qual/hybrid')
        ? { schedule: [published ? { ...outsiders, postResultTime: '12:00' } : outsiders] }
        : example(url),
    );
  const feed = firstFeed('example', 'private', { request });
  try {
    const read = () => feed('CN', new URLSearchParams('full'));
    await feed.refreshLive();
    assert.equal(read().refreshMs, 10000);
    assert.equal(read().all[0].score, null);
    assert.equal(read().matches.length, 0);
    published = true;
    t.mock.timers.tick(9999);
    await feed.refreshLive();
    assert.equal(read().all[0].score, null);
    t.mock.timers.tick(1);
    await feed.refreshLive();
    assert.deepEqual(read().all[0].score, [0, 30]);
    assert.equal(read().matches.length, 0);
  } finally {
    feed.close();
  }
});
test('official practice and qualification scores update upcoming odds before notifying browsers', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-27T02:00:00Z') });
  const path = mkdtempSync(join(tmpdir(), 'ftc-official-practice-'));
  const database = join(path, 'first.sqlite');
  t.after(() => rmSync(path, { recursive: true, force: true }));
  let checks = 0;
  let publishScore = false;
  let qualify = false;
  let feed;
  const request = async (url) => {
    const endpoint = new URL(url);
    if (
      endpoint.pathname.endsWith('/schedule/CN') &&
      endpoint.searchParams.get('tournamentLevel') === 'practice'
    ) {
      checks++;
      return Response.json({
        schedule: [
          {
            ...fixture,
            tournamentLevel: 'PRACTICE',
            field: '1',
            ...(publishScore && { postResultTime: '12:00' }),
          },
          { ...fixture, tournamentLevel: 'PRACTICE', matchNumber: 2, field: '1' },
          fixture,
        ],
      });
    }
    if (endpoint.pathname.endsWith('/qual/hybrid'))
      return Response.json({
        schedule: [
          { ...fixture, postResultTime: '12:00' },
          { ...fixture, matchNumber: 2, scoreRedFinal: 200, ...(qualify && { postResultTime: '13:00' }) },
        ],
      });
    return Response.json(example(url));
  };
  try {
    feed = firstFeed('example', 'private', { database, request });
    await feed.refreshLive();
    const archive = new DatabaseSync(database);
    const insert = archive.prepare('INSERT INTO history VALUES (?,?,?,?,?)');
    for (const [id, percentile] of [
      [8347, 85],
      [12, 80],
      [42, 30],
      [43, 25],
    ]) {
      insert.run(
        2026,
        'EARLIER',
        id,
        '2026-11-22',
        JSON.stringify({
          id,
          season: 2026,
          code: 'EARLIER',
          start: '2026-11-22',
          model: { games: 6, points: 80, percentile },
        }),
      );
    }
    archive.close();
    const read = () => feed('CN', new URLSearchParams('full'));
    assert.equal(read().practice.updated, null);
    await feed.refreshPractice();
    const [row] = read().practice.matches;
    assert.equal(read().practice.matches.length, 2);
    assert.equal(row.key, 'R-0-1-1');
    assert.equal(row.score, null);
    assert.ok(row.forecast.redWin > row.forecast.blueWin);
    assert.equal(read().practice.standings.find(({ id }) => id === 8347).projected, 1);
    assert.equal(read().practice.standings.find(({ id }) => id === 8347).actual, null);
    assert.equal(read().all.length, 2);
    assert.equal(read().all[0].key, 'Q-0-1');
    assert.equal(checks, 1, 'public reads do not request practice data');
    t.mock.timers.tick(9999);
    await feed.refreshPractice();
    assert.equal(checks, 1);
    t.mock.timers.tick(1);
    const updates = [];
    const unsubscribe = feed.subscribe((event) => updates.push([event, read()]));
    publishScore = true;
    await feed.refreshPractice();
    assert.equal(checks, 2);
    assert.deepEqual(read().practice.matches[0].score, [0, 30]);
    assert.equal(read().practice.matches[0].forecast, null);
    const followup = read().practice.matches[1].forecast;
    assert.ok(followup.redWin < row.forecast.redWin);
    assert.equal(updates.length, 1);
    assert.deepEqual(updates[0][0], { season: 2026, code: 'CN' });
    assert.deepEqual(updates[0][1].practice.matches[1].forecast, followup);
    assert.equal(read().practice.standings.find(({ id }) => id === 42).projected, 1);
    assert.equal(read().practice.standings.find(({ id }) => id === 42).actual, 1);
    assert.equal(read().practice.standings.find(({ id }) => id === 8347).actual, 3);
    qualify = true;
    await feed.refreshLive();
    const revised = read().practice.matches[1].forecast;
    assert.ok(revised.redWin > followup.redWin);
    assert.equal(updates.length, 2);
    assert.deepEqual(updates[1][1].practice.matches[1].forecast, revised);
    assert.equal(read().practice.standings.find(({ id }) => id === 8347).actual, 3);
    unsubscribe();
    feed.close();
    feed = firstFeed('example', 'private', { database, request });
    await feed.refreshPractice();
    assert.equal(checks, 2, 'reopening the durable cache does not need a refresh');
    assert.equal(read().practice.matches[0].forecast, null);
    assert.deepEqual(read().practice.matches[1].forecast, revised);
  } finally {
    feed?.close();
  }
});
test('practice standings use per-match points, share tied places and exclude unreliable results', () => {
  const matches = [
    { red: [1, 2], blue: [3, 4], reliable: true, forecast: { redWin: 0.8, tie: 0.04 } },
    { red: [1, 2], blue: [5, 6], reliable: true, score: [20, 20] },
    { red: [3, 4], blue: [5, 6], reliable: true, score: [80, 40] },
    { red: [1, 8], blue: [9, 10], reliable: false, score: [0, 999] },
  ];
  const rows = new Map(practiceStandings(matches).map((row) => [row.id, row]));
  assert.deepEqual(rows.get(1), {
    id: 1,
    scheduled: 3,
    projectedGames: 2,
    scored: 1,
    projected: 1,
    actual: 3,
    pointsPerMatch: 1.32,
  });
  assert.equal(rows.get(2).projected, 1);
  assert.equal(rows.get(3).projected, 3);
  assert.equal(rows.get(3).actual, 1);
  assert.equal(rows.get(5).actual, 5);
  assert.equal(rows.get(9).actual, null);
  assert.equal(rows.get(9).projected, null);
});

test('member-reported practice results are public, lineup-specific, and superseded by FIRST', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-27T02:00:00Z') });
  let official = false;
  const request = async (url) =>
    Response.json(
      new URL(url).searchParams.get('tournamentLevel') === 'practice'
        ? {
            schedule: [
              {
                ...fixture,
                field: '1',
                tournamentLevel: 'PRACTICE',
                ...(official && { postResultTime: '13:00' }),
              },
            ],
          }
        : example(url),
    );
  const feed = firstFeed('example', 'private', {
    request,
    practiceResults: (...args) => practice.eventResults(...args),
  });
  const practice = openPractice(':memory:', feed);
  t.after(() => {
    practice.close();
    feed.close();
  });
  await feed.refreshLive();
  await feed.refreshPractice();
  const read = () => feed('CN', new URLSearchParams('full')).practice;
  const [match] = read().matches;
  const actor = { id: 'private-member', label: 'Private member name' };
  const input = {
    season: 2026,
    event: 'CN',
    fixture: match.key,
    red: match.red,
    blue: match.blue,
    score: [77, 0],
    revision: 0,
  };
  assert.throws(() => practice.saveResult(undefined, input), { status: 401 });
  assert.throws(() => practice.saveResult(actor, { ...input, red: match.blue, blue: match.red }), {
    status: 409,
  });
  assert.throws(() => practice.saveResult(actor, { ...input, score: [77, null] }), { status: 400 });
  const pushed = [];
  const unsubscribe = feed.subscribe(() => pushed.push(read().matches[0].score));
  practice.saveResult(actor, input);
  assert.deepEqual(pushed, [[77, 0]]);
  assert.deepEqual(read().matches[0].score, [77, 0]);
  assert.equal(read().matches[0].scoreSource, 'team');
  assert.equal(read().matches[0].forecast, null);
  assert.equal(read().standings.find(({ id }) => id === 8347).actual, 1);
  assert.equal(JSON.stringify(read()).includes(actor.label), false);
  assert.throws(() => practice.saveResult(actor, input), { status: 409 });
  practice.saveResult(actor, { ...input, score: null, revision: 1 });
  assert.equal(read().matches[0].score, null);
  assert.equal(read().matches[0].scoreRevision, 2);
  assert.equal(read().standings.find(({ id }) => id === 8347).actual, null);
  practice.saveResult(actor, { ...input, score: [0, 0], revision: 2 });
  assert.deepEqual(read().matches[0].score, [0, 0]);
  official = true;
  t.mock.timers.tick(10000);
  await feed.refreshPractice();
  assert.deepEqual(read().matches[0].score, [0, 30]);
  assert.equal(read().matches[0].scoreSource, 'first');
  assert.equal(read().standings.find(({ id }) => id === 42).actual, 1);
  assert.throws(() => practice.saveResult(actor, { ...input, revision: 3 }), { status: 409 });
  unsubscribe();
});
test('trusted scouting snapshots update live ratings and support corrections without exposing records', async (t) => {
  const feed = firstFeed('example', 'private', { request: async (url) => Response.json(example(url)) });
  t.after(() => feed.close());
  await feed.refreshLive();
  const read = () => feed('CN', new URLSearchParams('full'));
  const [match] = read().all.filter((row) => row.score && row.reliable);
  const observation = { fixture: match.key, team: match.blue[0], points: match.score[1], confidence: 1 };
  const index = () => read().ratings.find((rating) => rating.id === observation.team).index;
  const original = index();
  const notifications = [];
  feed.subscribe(() => notifications.push(index()));
  assert.throws(
    () => feed.replaceScoutingObservations(2026, 'CN', [{ ...observation, team: 999 }]),
    RangeError,
  );
  assert.throws(() => feed.replaceScoutingObservations(2026, 'CN', [observation, observation]), RangeError);
  assert.equal(feed.replaceScoutingObservations(2026, 'CN', [observation]), true);
  assert.ok(index() > original);
  assert.equal(feed.replaceScoutingObservations(2026, 'CN', [observation]), false);
  assert.equal(Object.hasOwn(read(), 'scoutingObservations'), false);
  assert.equal(feed.replaceScoutingObservations(2026, 'CN', []), true);
  assert.deepEqual(notifications, [notifications[0], original]);
});

test('scouting records are member-only, team and fixture checked, own edits versioned', async () => {
  const feed = firstFeed('example', 'private', { request: async (url) => Response.json(example(url)) });
  await feed.refreshLive();
  const scout = openScouting(':memory:', feed);
  const alice = { id: 'alice', label: 'Alice' };
  const bob = { id: 'bob', label: 'Bob' };
  const input = {
    season: 2026,
    event: 'CN',
    team: 8347,
    fixture: 'Q-0-1',
    revision: 0,
    auto: 0,
    teleop: 27,
    endgame: null,
    reliability: 'stable',
    note: 'Stable route',
  };
  assert.throws(() => scout.list(undefined, 2026, 'CN'), { status: 401 });
  assert.throws(() => scout.save(alice, { ...input, team: 999 }), { status: 400 });
  const saved = scout.save(alice, input).record;
  assert.equal(saved.auto, 0);
  assert.equal(saved.revision, 1);
  assert.equal(scout.save(alice, input).record.revision, 1);
  assert.equal(scout.list(bob, 2026, 'CN').records[0].mine, false);
  assert.throws(() => scout.save(bob, { ...input, revision: 1 }), { status: 409 });
  assert.throws(() => scout.save(alice, { ...input, note: 'later' }), { status: 409 });
  assert.equal(scout.save(alice, { ...input, revision: 1, note: 'later' }).record.revision, 2);
  scout.save(alice, { ...input, revision: 2, remove: true });
  assert.equal(scout.list(bob, 2026, 'CN').records.length, 0);
  feed.close();
});
