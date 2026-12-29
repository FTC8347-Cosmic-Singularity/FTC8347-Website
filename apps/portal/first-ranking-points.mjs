import { forecastMatch, isTwoVsTwo } from './first-match-model.mts';
import { hasOfficialStanding } from './first-progress.mjs';
import { rankingPointRules } from './first-qualification.mjs';

const rounded = (value) => Math.round(value * 10000) / 10000;
const lineup = (ids) => [...ids].sort((a, b) => a - b).join('/');

export function projectRankingPoints(season, matches, standings, ratings, earlier = []) {
  const rule = rankingPointRules(season);
  if (!rule) return new Map();
  const names = rule.bonus;
  const fixtures = [
    ...new Map(matches.filter((match) => match.qual).map((match) => [match.key, match])).values(),
  ];
  const fresh = () => ({ n: 0, earned: names.map(() => 0) });
  const field = fresh();
  const priorField = fresh();
  const teams = new Map();
  const priorTeams = new Map();
  const pairs = new Map();
  const add = (row, bonus) => {
    row.n++;
    for (const [i, name] of names.entries()) row.earned[i] += Number(bonus[name]);
  };
  const get = (map, key, initialize) => {
    if (!map.has(key)) map.set(key, initialize());
    return map.get(key);
  };

  function collect(rows, field, teams, pairs) {
    for (const { score, scoring, reliable, red, blue } of rows) {
      if (!names.length || !score || !reliable) continue;
      for (const [side, ids] of [red, blue].entries()) {
        const bonus = scoring?.[side]?.bonus;
        if (!bonus || !names.every((name) => typeof bonus[name] === 'boolean')) continue;
        add(field, bonus);
        if (pairs) add(get(pairs, lineup(ids), fresh), bonus);
        for (const id of ids) add(get(teams, id, fresh), bonus);
      }
    }
  }
  collect(fixtures, field, teams, pairs);
  collect(earlier, priorField, priorTeams);
  const hasBonusEvidence = field.n || priorField.n;

  const expectedBonuses = (ids) => {
    const pair = pairs.get(lineup(ids));
    return names.map((_, i) => {
      const fieldPrior = priorField.n ? (8 * (priorField.earned[i] + 0.5)) / (priorField.n + 1) : 0.5;
      const prior = (field.earned[i] + fieldPrior) / (field.n + (priorField.n ? 8 : 1));
      const estimate =
        ids.reduce((sum, id) => {
          const team = teams.get(id);
          const previous = priorTeams.get(id);
          const weight = Math.min(previous?.n ?? 0, 3);
          const historical = previous ? (weight * previous.earned[i]) / previous.n : 0;
          return sum + ((team?.earned[i] ?? 0) + 4 * prior + historical) / ((team?.n ?? 0) + 4 + weight);
        }, 0) / Math.max(1, ids.length);
      return pair ? (pair.earned[i] + 6 * estimate) / (pair.n + 6) : estimate;
    });
  };
  const totals = new Map();
  const recorded = new Map(standings.filter(hasOfficialStanding).map((row) => [row.id, row]));
  for (const { red, blue, score, scoring, outcomes, reliable, exceptions, absent } of fixtures) {
    if (!score && !isTwoVsTwo(red, blue)) continue;
    const forecast = score || !reliable ? null : forecastMatch(red, blue, ratings);
    for (const [side, ids] of [red, blue].entries()) {
      const outcome = score ? (outcomes?.[side] ?? Math.sign(score[side] - score[1 - side])) : null;
      const predicted = expectedBonuses(ids);
      const winPoints = score
        ? outcome > 0
          ? rule.win
          : outcome === 0
            ? 1
            : 0
        : forecast
          ? (side ? forecast.blueWin : forecast.redWin) * rule.win + forecast.tie
          : rule.win / 2;
      const published = scoring?.[side]?.bonus;
      const known = names.every((name) => typeof published?.[name] === 'boolean');
      const gained = known ? names.map((name) => Number(published[name])) : predicted;
      for (const id of new Set([...ids, ...(absent?.[side] ?? [])])) {
        if (exceptions?.[id] === 'surrogate') continue;
        const row = get(totals, id, () => ({
          played: 0,
          remaining: 0,
          actual: 0,
          future: 0,
          incomplete: false,
          modelled: false,
          bonus: names.map(() => 0),
        }));
        if (score) {
          row.played++;
          if (exceptions?.[id] === 'dq' || exceptions?.[id] === 'noShow' || absent?.[side]?.includes(id))
            continue;
          row.actual += winPoints + gained.reduce((sum, value) => sum + value, 0);
          row.incomplete ||= !known;
        } else {
          row.remaining++;
          row.modelled ||= Boolean(forecast);
          row.future += winPoints;
          for (const [i, value] of predicted.entries()) row.bonus[i] += value;
        }
      }
    }
  }

  const result = new Map();
  for (const [id, row] of totals) {
    const official = recorded.get(id);
    const actual =
      official?.counted === row.played && Number.isFinite(official.averageRP)
        ? (official.totalRP ?? official.averageRP * row.played)
        : null;
    if (!row.played && !row.modelled && !hasBonusEvidence) continue;
    const estimated = row.remaining > 0 || actual === null;
    if ((row.remaining || (row.incomplete && actual === null)) && names.length && !hasBonusEvidence) continue;
    const total = (actual ?? row.actual) + row.future + row.bonus.reduce((sum, value) => sum + value, 0);
    const games = row.played + row.remaining;
    result.set(id, {
      average: rounded(total / games),
      total: rounded(total),
      remaining: row.remaining,
      estimated,
      officialRank: estimated ? null : official.rank,
      remainingBonus: Object.fromEntries(names.map((name, i) => [name, rounded(row.bonus[i])])),
    });
  }
  return result;
}
