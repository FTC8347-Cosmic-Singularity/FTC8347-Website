import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { rateEvent } from '../apps/portal/first-rating.mjs';
import { isTwoVsTwo } from '../apps/portal/first-match-model.mts';
import { hasOfficialStanding } from '../apps/portal/first-progress.mjs';

const byEventKey = ({ season, code }) => season + '/' + code;
const replayOrder = (a, b) =>
  (a.posted ?? a.actualStart ?? a.time ?? '').localeCompare(b.posted ?? b.actualStart ?? b.time ?? '') ||
  Number(a.key.split('-').at(-1)) - Number(b.key.split('-').at(-1)) ||
  a.key.localeCompare(b.key);

function readArchive(path) {
  if (path.endsWith('.jsonl.gz')) {
    return gunzipSync(readFileSync(path))
      .toString()
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
  }
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    db.exec('BEGIN');
    const metadata = db.prepare(
      "SELECT body FROM snapshots WHERE key LIKE 'calendar/%' OR key LIKE 'own/%' ORDER BY key",
    );
    const packets = db.prepare('SELECT season,code,body FROM packets ORDER BY season,code');
    return [
      ...metadata.all().flatMap(({ body }) => JSON.parse(body).map((event) => ({ event }))),
      ...packets.all().map(({ season, code, body }) => ({ season, code, ...JSON.parse(body) })),
    ];
  } finally {
    db.close();
  }
}

export function loadReplay(path) {
  const records = readArchive(path);
  const metadata = new Map(
    records.filter(({ event }) => event).map(({ event }) => [byEventKey(event), event]),
  );
  const data = new Map();
  const archived = new Map();
  const events = [];
  for (const packet of records) {
    if (packet.event) continue;
    const { season, code, matches, ranks, teams } = packet;
    const event = metadata.get(byEventKey(packet));
    const stats = data.get(season) ?? {
      packets: 0,
      scored: 0,
      quals: 0,
      unscored: 0,
      duplicates: 0,
      flagged: 0,
      missingDates: 0,
    };
    data.set(season, stats);
    stats.packets++;
    if (!event?.start || !event?.end) stats.missingDates++;
    const unique = new Map();
    for (const match of matches) {
      if (unique.has(match.key)) stats.duplicates++;
      if (!unique.get(match.key)?.score || match.score) unique.set(match.key, match);
      if (match.score) {
        stats.scored++;
        stats.quals += Number(match.qual);
        stats.flagged += Number(!match.reliable || !isTwoVsTwo(match.red, match.blue));
      } else stats.unscored++;
    }
    if (!event?.start || !event?.end) continue;
    const schedule = [...unique.values()].sort(replayOrder);
    const roster = new Map([...teams, ...ranks].map(({ id }) => [id, { id }]));
    for (const { red, blue } of schedule) for (const id of [...red, ...blue]) roster.set(id, { id });
    if (!schedule.some((m) => m.score) && !roster.size) continue;
    const official = new Map(ranks.filter(hasOfficialStanding).map((row) => [row.id, row]));
    const contributions = rateEvent(schedule);
    for (const { id } of roster.values()) {
      const standing = official.get(id);
      const row = {
        id,
        season,
        code,
        start: event.start,
        end: event.end,
        ...standing,
        field: standing ? ranks.length : 0,
        model: contributions.get(id) ?? null,
      };
      if (!archived.has(row.id)) archived.set(row.id, []);
      archived.get(row.id).push(row);
    }
    const qualifiers = schedule.filter((m) => m.qual);
    const played = qualifiers.filter((m) => m.score);
    const finalRanks = new Map(ranks.filter(hasOfficialStanding).map(({ id, rank }) => [id, rank]));
    const playedTeams = new Set(played.flatMap(({ red, blue }) => [...red, ...blue]));
    const hasFinalRanks =
      finalRanks.size >= 8 &&
      played.length > 0 &&
      !qualifiers.some((m) => !m.score && isTwoVsTwo(m.red, m.blue)) &&
      [...finalRanks.keys()].filter((id) => playedTeams.has(id)).length >= finalRanks.size * 0.8;
    events.push({
      event,
      code,
      schedule,
      roster: [...roster.values()],
      qualifiers,
      played,
      finalRanks: hasFinalRanks ? finalRanks : null,
    });
  }
  for (const rows of archived.values())
    rows.sort((a, b) => b.start.localeCompare(a.start) || a.code.localeCompare(b.code));
  return { events, data, archived };
}

function unseenMatch(match) {
  return {
    ...match,
    score: null,
    auto: null,
    reliable: isTwoVsTwo(match.red, match.blue),
  };
}

export function* replayEvents(archive, seasons) {
  for (const details of archive.events) {
    const { event, schedule, roster, qualifiers, played, finalRanks } = details;
    if (!seasons.has(event.season) || !schedule.some((m) => m.score)) continue;
    const history = new Map(
      roster.map(({ id }) => [
        id,
        (archive.archived.get(id) ?? [])
          .filter(
            (row) => row.start < event.start && row.season >= event.season - 2 && row.season <= event.season,
          )
          .slice(0, 30),
      ]),
    );
    const unscored = qualifiers.map(unseenMatch);
    const qualIndex = new Map(qualifiers.map(({ key }, i) => [key, i]));
    const revealed = new Set();
    const knownQualifiers = [];
    const frame = () => {
      const contributions = rateEvent(knownQualifiers);
      return {
        profiles: roster.map(({ id }) => ({ id, model: contributions.get(id) ?? null })),
        fixtures: unscored.map((match, i) => (revealed.has(match.key) ? qualifiers[i] : match)),
      };
    };
    const stages = [
      ['pre-schedule', 0],
      ['pre-match', 0],
      ['1/3', Math.floor(played.length / 3)],
      ['2/3', Math.floor((2 * played.length) / 3)],
    ];
    const writeRanks = (onRank) => {
      if (!finalRanks) return;
      for (const [stage, count] of stages) {
        if (count !== knownQualifiers.length) continue;
        const { profiles, fixtures } = frame();
        onRank(stage, profiles, stage === 'pre-schedule' ? [] : fixtures);
      }
    };
    yield {
      ...details,
      history,
      run(onMatch, onRank) {
        writeRanks(onRank);
        let latest;
        const knownPlayoffs = [];
        for (const target of schedule) {
          if (!target.score) continue;
          if (!latest) latest = frame();
          onMatch(target, latest.profiles, latest.fixtures, knownQualifiers, knownPlayoffs);
          latest = null;
          if (!target.qual) knownPlayoffs.push(target);
          if (!target.qual) continue;
          knownQualifiers.push(qualifiers[qualIndex.get(target.key)]);
          revealed.add(target.key);
          writeRanks(onRank);
        }
      },
    };
  }
}

function statsFor(map, key, init) {
  if (!map.has(key)) map.set(key, init());
  return map.get(key);
}

function evaluateMatch(stats, forecasts, outcome) {
  stats.total++;
  for (const [i, forecast] of forecasts.entries()) stats.covered[i] += Number(!!forecast);
  if (forecasts.some((f) => !f)) return;
  stats.common++;
  for (const [i, { redWin, tie, blueWin }] of forecasts.entries()) {
    const probabilities = [blueWin, tie, redWin];
    const best = Math.max(...probabilities);
    const actual = probabilities[outcome + 1];
    stats.accuracy[i] += actual === best ? 1 / probabilities.filter((p) => p === best).length : 0;
    stats.loss[i] -= Math.log(Math.max(1e-12, actual));
    stats.brier[i] += probabilities.reduce((sum, p, n) => sum + (p - Number(n === outcome + 1)) ** 2, 0);
    stats.ties[i] += tie;
  }
  stats.actualTies += Number(outcome === 0);
}

function evaluateRanks(stats, ranks, actual) {
  stats.events++;
  stats.total += actual.size;
  for (const id of actual.keys()) {
    for (const [i, model] of ranks.entries()) stats.covered[i] += Number(model.get(id) != null);
  }
  const common = [...actual.keys()].filter((id) => ranks.every((model) => model.get(id) != null));
  for (const [i, id] of common.entries()) {
    for (const other of common.slice(i + 1)) {
      const finalOrder = Math.sign(actual.get(id) - actual.get(other));
      if (!finalOrder) continue;
      stats.pairs++;
      for (const [n, model] of ranks.entries()) {
        const predicted = Math.sign(model.get(id) - model.get(other));
        stats.agreement[n] += predicted ? Number(predicted === finalOrder) : 0.5;
      }
    }
  }
}

async function main() {
  const [path, years, baselinePath] = process.argv.slice(2);
  if (!path || !years)
    throw Error(
      'Usage: node scripts/first-backtest.mjs <first.sqlite or export.jsonl.gz> <2024,2025 or 2026> [baseline-portal-directory]',
    );
  const models = [await import('../apps/portal/first-rating.mjs')];
  const odds = [await import('../apps/portal/first-match-model.mts')];
  const names = ['current'];
  if (baselinePath) {
    models.unshift(await import(pathToFileURL(resolve(baselinePath, 'first-rating.mjs'))));
    odds.unshift(await import(pathToFileURL(resolve(baselinePath, 'first-match-model.mts'))));
    names.unshift('baseline');
  }
  const zeros = () => names.map(() => 0);
  const matchStats = new Map();
  const rankStats = new Map();
  const archive = loadReplay(path);
  console.table(Object.fromEntries(archive.data));
  for (const { event, history, finalRanks, run } of replayEvents(
    archive,
    new Set(years.split(',').map(Number)),
  )) {
    const groups = [event.season, ...(event.region === 'CN' ? [event.season + '/CN'] : [])];
    let previousProfiles;
    let inputs;
    run(
      (target, profiles, fixtures, _knownQualifiers, knownPlayoffs) => {
        if (!target.reliable || !isTwoVsTwo(target.red, target.blue)) return;
        if (profiles !== previousProfiles) {
          inputs = models.map(
            (model) =>
              new Map(
                model
                  .projectField(event, profiles, history, fixtures, knownPlayoffs)
                  .map((rating) => [rating.id, rating]),
              ),
          );
          previousProfiles = profiles;
        }
        const forecasts = odds.map((model, i) => model.forecastMatch(target.red, target.blue, inputs[i]));
        for (const group of groups) {
          const key = group + (target.qual ? '/qualification' : '/playoff');
          const stats = statsFor(matchStats, key, () => ({
            total: 0,
            common: 0,
            covered: zeros(),
            accuracy: zeros(),
            loss: zeros(),
            brier: zeros(),
            ties: zeros(),
            actualTies: 0,
          }));
          evaluateMatch(
            stats,
            forecasts,
            target.outcomes?.[0] ?? Math.sign(target.score[0] - target.score[1]),
          );
        }
      },
      (stage, profiles, fixtures) => {
        const ranks = models.map(
          (model) =>
            new Map(model.projectField(event, profiles, history, fixtures).map(({ id, rank }) => [id, rank])),
        );
        for (const group of groups) {
          const stats = statsFor(rankStats, group + '/' + stage, () => ({
            total: 0,
            events: 0,
            pairs: 0,
            covered: zeros(),
            agreement: zeros(),
          }));
          evaluateRanks(stats, ranks, finalRanks);
        }
      },
    );
  }
  const decimal = (num, denom) => (denom ? Number((num / denom).toFixed(5)) : null);
  const matchReport = Array.from(matchStats)
    .sort()
    .flatMap(([group, s]) =>
      names.map((model, i) => ({
        group,
        model,
        eligible: s.total,
        compared: s.common,
        coverage: decimal(s.covered[i], s.total),
        accuracy: decimal(s.accuracy[i], s.common),
        logLoss: decimal(s.loss[i], s.common),
        brier: decimal(s.brier[i], s.common),
        tieForecast: decimal(s.ties[i], s.common),
        tieActual: decimal(s.actualTies, s.common),
      })),
    );
  const rankReport = Array.from(rankStats)
    .sort()
    .flatMap(([group, s]) =>
      names.map((model, i) => ({
        group,
        model,
        events: s.events,
        teams: s.total,
        comparedPairs: s.pairs,
        coverage: decimal(s.covered[i], s.total),
        agreement: decimal(s.agreement[i], s.pairs),
      })),
    );
  console.table(matchReport);
  console.table(rankReport);
  console.log(JSON.stringify({ matchReport, rankReport }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main();
