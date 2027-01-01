import { forecastMatch } from './first-match-model.mts';
import { hasOfficialStanding } from './first-progress.mjs';

// BIOBUZZ manual §13.7.3–6. Each pair is red/blue; W and L refer to earlier matches.
const brackets = {
  2: { matches: [], final: [1, 2], eliminated: [] },
  4: {
    matches: [
      [1, 4],
      [2, 3],
      ['L1', 'L2'],
      ['W1', 'W2'],
      ['L4', 'W3'],
    ],
    final: ['W4', 'W5'],
    eliminated: [5, 3],
  },
  6: {
    matches: [
      [4, 5],
      [3, 6],
      [1, 'W1'],
      [2, 'W2'],
      ['L3', 'L2'],
      ['L4', 'L1'],
      ['W3', 'W4'],
      ['W6', 'W5'],
      ['L7', 'W8'],
    ],
    final: ['W7', 'W9'],
    eliminated: [9, 8],
  },
  8: {
    matches: [
      [1, 8],
      [4, 5],
      [2, 7],
      [3, 6],
      ['L1', 'L2'],
      ['L3', 'L4'],
      ['W1', 'W2'],
      ['W3', 'W4'],
      ['L7', 'W6'],
      ['L8', 'W5'],
      ['W7', 'W8'],
      ['W10', 'W9'],
      ['L11', 'W12'],
    ],
    final: ['W11', 'W13'],
    eliminated: [13, 12],
  },
};

function erf(x) {
  const t = 1 / (1 + 0.3275911 * x);
  const polynomial =
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t;
  return 1 - polynomial * Math.exp(-x * x);
}

function inverseErf(x) {
  if (x < 0) return -inverseErf(-x);
  let low = 0;
  let high = 4;
  for (let i = 0; i < 40; i++) {
    const middle = (low + high) / 2;
    if (erf(middle) < x) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

const alpha = 1.07;
const scale = 7 / inverseErf(1 / alpha);
export const qualificationPoints = (rank, total) =>
  Math.ceil(9 + scale * inverseErf((total - 2 * rank + 2) / (alpha * total)) - 1e-8);

function judgingPoints(awards) {
  const points = new Map();
  const counted = new Set();
  for (const { id, name, place } of awards) {
    const category = name?.match(
      /^(Inspire|Think|Connect|Reach|Sustain|Innovate|Control|Design|Judges['’] Choice) Award\b/i,
    )?.[1];
    if (!category) continue;
    const position = Number(name.match(/\b([123])(?:st|nd|rd) Place\b/i)?.[1] ?? place ?? 1);
    const value = (category.toLowerCase() === 'inspire' ? [60, 30, 15] : [12, 6, 3])[position - 1];
    const key = `${id}:${category.toLowerCase()}:${position}`;
    if (value && !counted.has(key)) {
      counted.add(key);
      points.set(id, (points.get(id) ?? 0) + value);
    }
  }
  return points;
}

function playoffScenarios(format, alliances, matches, ratings, focusTeam) {
  const bySeed = new Map(alliances.map((alliance) => [alliance.seed, alliance]));
  const teamSeeds = new Map(alliances.flatMap(({ seed, teams }) => teams.map((id) => [id, seed])));
  const seedOf = (ids) => {
    const seed = teamSeeds.get(ids[0]);
    return seed && ids.every((id) => teamSeeds.get(id) === seed) ? seed : null;
  };
  const fixtures = new Map();
  const finals = [];
  for (const match of matches) {
    const [, series, game] = match.key.split('-').map(Number);
    const red = seedOf(match.red);
    const blue = seedOf(match.blue);
    if (!red || !blue || red === blue) continue;
    const side = match.outcomes?.indexOf(1) ?? -1;
    const winner = match.score
      ? ([red, blue][side] ??
        (match.score[0] === match.score[1] ? null : match.score[0] > match.score[1] ? red : blue))
      : null;
    const fixture = { series: series || game, game, red, blue, match, winner };
    if (fixture.series > format.matches.length || /^final\b|^finals\b/i.test(match.label)) {
      finals.push(fixture);
    } else {
      const old = fixtures.get(fixture.series);
      if (!old || (winner && !old.winner)) fixtures.set(fixture.series, fixture);
    }
  }
  finals.sort((a, b) => a.series - b.series || a.game - b.game);
  const finalResults = finals.filter((fixture) => fixture.winner);
  const finalLineups = finals.find((fixture) => !fixture.match.score) ?? finals.at(-1);
  const starters = (seed) => {
    const { teams, backup, replaced } = bySeed.get(seed);
    return teams.filter((id) => id !== (replaced || backup)).slice(0, 2);
  };
  const byTeam = new Map(ratings.map((row) => [row.id, row]));
  const odds = new Map();
  const chances = (red, blue, fixture) => {
    const key = `${red}:${blue}:${fixture?.match.key ?? ''}`;
    if (!odds.has(key)) {
      const first = fixture ? (fixture.red === red ? fixture.match.red : fixture.match.blue) : starters(red);
      const second = fixture
        ? fixture.red === blue
          ? fixture.match.red
          : fixture.match.blue
        : starters(blue);
      const result = forecastMatch(first, second, byTeam);
      odds.set(key, result ? result.redWin + result.tie / 2 : 0.5);
    }
    return odds.get(key);
  };
  const winners = [];
  const losers = [];
  const resolve = (slot) =>
    typeof slot === 'number' ? slot : (slot[0] === 'W' ? winners : losers)[Number(slot.slice(1)) - 1];
  const matchesPair = (fixture, a, b) =>
    !fixture || (fixture.red === a && fixture.blue === b) || (fixture.red === b && fixture.blue === a);
  const outcomes = new Map();
  const seed = teamSeeds.get(focusTeam);
  const path = {};
  const steps = [];
  function recordPath(podium) {
    if (!seed) return;
    let node = path;
    for (const { match, opponent, won } of steps) {
      node.match = match;
      node.opponents ??= [];
      if (!node.opponents.includes(opponent)) node.opponents.push(opponent);
      const branch = won ? 'win' : 'loss';
      node = node[branch] ??= {};
    }
    const position = podium.indexOf(seed) + 1;
    const tiedSeventh = format.matches.length === 13 && (losers[4] === seed || losers[5] === seed);
    node.place = position || (tiedSeventh ? 7 : 5);
  }
  function routeGame(match, red, blue, winner, future, next) {
    const ours = future && (red === seed || blue === seed);
    if (ours) steps.push({ match, opponent: red === seed ? blue : red, won: winner === seed });
    next();
    if (ours) steps.pop();
  }
  function finish(winner, runnerUp, weight) {
    const podium = [winner, runnerUp, ...format.eliminated.map((match) => losers[match - 1])];
    recordPath(podium);
    const key = podium.join(',');
    const previous = outcomes.get(key);
    if (previous) previous.weight += weight;
    else outcomes.set(key, { podium, weight });
  }
  function projectFinal(weight) {
    const [upper, lower] = format.final.map(resolve);
    if (!finals.every((fixture) => matchesPair(fixture, upper, lower))) return;
    const upperNeeded = format.matches.length ? 1 : 2;
    const upperWins = finalResults.filter((fixture) => fixture.winner === upper).length;
    const lowerWins = finalResults.length - upperWins;
    const p = chances(upper, lower, finalLineups);
    function play(u, l, chance) {
      if (u >= upperNeeded) finish(upper, lower, chance);
      else if (l >= 2) finish(lower, upper, chance);
      else {
        const match = format.matches.length + 1 + u + l;
        routeGame(match, upper, lower, upper, true, () => play(u + 1, l, chance * p));
        routeGame(match, upper, lower, lower, true, () => play(u, l + 1, chance * (1 - p)));
      }
    }
    play(upperWins, lowerWins, weight);
  }
  function project(index, weight) {
    if (index === format.matches.length) return projectFinal(weight);
    const [red, blue] = format.matches[index].map(resolve);
    const fixture = fixtures.get(index + 1);
    if (!matchesPair(fixture, red, blue)) return;
    const probability = chances(red, blue, fixture);
    if (!fixture?.winner || fixture.winner === red) {
      winners[index] = red;
      losers[index] = blue;
      routeGame(index + 1, red, blue, red, !fixture?.winner, () =>
        project(index + 1, weight * (fixture?.winner ? 1 : probability)),
      );
    }
    if (!fixture?.winner || fixture.winner === blue) {
      winners[index] = blue;
      losers[index] = red;
      routeGame(index + 1, red, blue, blue, !fixture?.winner, () =>
        project(index + 1, weight * (fixture?.winner ? 1 : 1 - probability)),
      );
    }
  }
  project(0, 1);
  return {
    scenarios: [...outcomes.values()],
    path: seed && outcomes.size ? { seed, next: path } : undefined,
  };
}

export function projectPlayoffs({ alliances, matches, ratings, focusTeam }) {
  const format = brackets[alliances.length];
  if (
    !format ||
    new Set(alliances.map((a) => a.seed)).size !== alliances.length ||
    !alliances.every(
      ({ seed, teams, backup }) =>
        Number.isInteger(seed) &&
        seed >= 1 &&
        seed <= alliances.length &&
        teams.filter((id) => id !== backup).length === 2,
    ) ||
    new Set(alliances.flatMap(({ teams }) => teams)).size !==
      alliances.reduce((sum, alliance) => sum + alliance.teams.length, 0)
  )
    return { scenarios: [], path: undefined };
  return playoffScenarios(
    format,
    alliances,
    matches.filter((match) => !match.qual),
    ratings,
    focusTeam,
  );
}

const playoffPoints = [40, 20, 10, 5];
const canAdvance = (status) => status === 'eligible' || status === 'unknown';
const compare = (a, b) =>
  (Math.abs(b.points - a.points) > 1e-8 ? b.points - a.points : 0) ||
  b.judging - a.judging ||
  b.playoff - a.playoff ||
  b.selection - a.selection ||
  b.qualification - a.qualification ||
  a.stats.reduce((difference, value, i) => difference || b.stats[i] - value, 0);

export function projectAdvancement({
  ranks,
  alliances,
  matches,
  ratings,
  awards,
  pointRows,
  eligibility,
  slots,
  playoffs = projectPlayoffs({ alliances, matches, ratings }),
}) {
  if (
    !slots ||
    ranks.length < alliances.length * 2 ||
    !ranks.every((rank) => hasOfficialStanding(rank) && rank.rank <= ranks.length)
  )
    return null;

  const posted = new Map(
    pointRows.flatMap(({ team, points }) =>
      points.length >= 5 && points.slice(0, 5).every(Number.isFinite) ? [[team, points]] : [],
    ),
  );
  // The official points report replaces the simulation once every team's points are published.
  const officialPoints = ranks.every(({ id }) => posted.has(id));
  const scenarios = officialPoints ? [{ podium: [], weight: 1 }] : playoffs.scenarios;
  if (!scenarios.length) return null;

  const memberships = new Map(
    alliances.flatMap(({ seed, teams, backup }) => teams.map((id) => [id, { seed, backup }])),
  );
  const judging = judgingPoints(awards);
  const rows = ranks.map((rank) => {
    const { id } = rank;
    const known = posted.get(id);
    const alliance = memberships.get(id);
    const qualification = known?.[4] ?? qualificationPoints(rank.rank, ranks.length);
    const selection = known?.[3] ?? (alliance && id !== alliance.backup ? 21 - alliance.seed : 0);
    const judge = officialPoints ? known[1] : Math.max(known?.[1] ?? 0, judging.get(id) ?? 0);
    const qualificationScores = matches
      .filter((match) => match.qual && match.score && !match.exceptions?.[id])
      .flatMap((match) => {
        const side = match.red.includes(id) ? 0 : match.blue.includes(id) ? 1 : null;
        if (side === null) return [];
        const own = match.scoring?.[side];
        const score =
          own?.components?.preFoulTotal ?? match.score[side] - (match.scoring?.[1 - side]?.fouls ?? 0);
        return [{ score, auto: match.auto?.[side] ?? 0 }];
      })
      .sort((a, b) => b.score - a.score);
    const average = (field) =>
      qualificationScores.length
        ? qualificationScores.reduce((sum, game) => sum + game[field], 0) / qualificationScores.length
        : 0;
    const stats =
      known?.length >= 9
        ? known.slice(5, 9)
        : [
            average('score'),
            average('auto'),
            qualificationScores[0]?.score ?? 0,
            qualificationScores[1]?.score ?? 0,
          ];
    return {
      id,
      seed: alliance?.seed,
      status: eligibility.get(id) ?? 'eligible',
      qualification,
      selection,
      judging: judge,
      stats,
      posted: known,
    };
  });
  const totals = new Map(
    rows.map(({ id }) => [
      id,
      { minimum: Infinity, expected: 0, best: Infinity, worst: 0, qualified: 0, possible: 0, gap: Infinity },
    ]),
  );
  const weight = scenarios.reduce((sum, scenario) => sum + scenario.weight, 0);
  for (const scenario of scenarios) {
    const results = rows
      .map((row) => {
        const playoff = officialPoints
          ? row.posted[2]
          : (playoffPoints[scenario.podium.indexOf(row.seed)] ?? 0);
        const points = officialPoints
          ? row.posted[0]
          : row.qualification + row.selection + row.judging + playoff;
        const total = totals.get(row.id);
        total.minimum = Math.min(total.minimum, playoff);
        total.expected += (points * scenario.weight) / weight;
        return { ...row, points, playoff };
      })
      .filter((row) => canAdvance(row.status))
      .sort(compare);
    const cut = results[slots - 1];
    for (let i = 0; i < results.length;) {
      let end = i + 1;
      while (end < results.length && !compare(results[i], results[end])) end++;
      for (let j = i; j < end; j++) {
        const row = results[j];
        const total = totals.get(row.id);
        total.best = Math.min(total.best, i + 1);
        total.worst = Math.max(total.worst, end);
        // When a tie straddles the cut, the remaining tiebreaker has no assigned probability.
        if (i < slots) total.possible += scenario.weight;
        if (end <= slots) total.qualified += scenario.weight;
        const gap = end <= slots || !cut ? 0 : cut.points - row.points + 1;
        total.gap = Math.min(total.gap, gap);
      }
      i = end;
    }
  }
  const sorted = rows
    .map(({ id, status, qualification, selection, judging, stats }) => {
      const { minimum, expected, best, worst, qualified, possible, gap } = totals.get(id);
      return {
        id,
        status,
        qualification,
        selection,
        judging,
        playoff: minimum,
        points: expected,
        stats,
        best: Number.isFinite(best) ? best : null,
        worst: worst || null,
        directChance: !officialPoints && worst ? [qualified / weight, possible / weight] : null,
        pointsToCut: !officialPoints && Number.isFinite(gap) ? gap : null,
      };
    })
    .sort(compare);
  let rank = 0;
  let previous;
  let position = 0;
  let scoreRank = 0;
  let previousScore;
  return {
    slots,
    officialPoints,
    rows: sorted.map(({ stats, ...row }, index) => {
      if (!previousScore || compare({ ...row, stats }, previousScore)) scoreRank = index + 1;
      previousScore = { ...row, stats };
      if (!canAdvance(row.status)) return { ...row, scoreRank, rank: null };
      position++;
      if (!previous || compare({ ...row, stats }, previous)) rank = position;
      previous = { ...row, stats };
      return { ...row, scoreRank, rank };
    }),
  };
}
