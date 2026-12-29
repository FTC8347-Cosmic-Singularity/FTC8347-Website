import { hasOfficialStanding } from './first-progress.mjs';
import { forecastMatch } from './first-match-model.mts';
import { projectRankingPoints } from './first-ranking-points.mjs';

function recentWeights(rows) {
  const laterGames = new Map();
  const weights = new Map();
  for (const match of [...rows].reverse()) {
    const lineup = [...match.red, ...match.blue];
    let later = 0;
    for (const id of lineup) {
      later += laterGames.get(id) ?? 0;
      laterGames.set(id, (laterGames.get(id) ?? 0) + 1);
    }
    const typeWeight = match.qual ? 1 : match.key?.startsWith('R-') ? 0.5 : 0.7;
    // Measure recency by appearances of the four teams. Keep older lineups to help separate partners.
    weights.set(match, typeWeight * (0.35 + 0.65 * 2 ** (-later / 13)));
  }
  return weights;
}

// Estimate contributions that sum to each observed alliance score.
export function fitAlliancePoints(ids, observations, regularization) {
  const index = new Map(ids.map((id, i) => [id, i]));
  if (!observations.length) return [];
  const center =
    observations.reduce((sum, [, points, weight]) => sum + points * weight, 0) /
    observations.reduce((sum, [alliance, , weight]) => sum + alliance.length * weight, 0);
  const matrix = ids.map((_, i) =>
    Float64Array.from({ length: ids.length + 1 }, (_, j) => (i === j ? regularization : 0)),
  );
  const counts = ids.map(() => 0);
  for (const [alliance, points, weight] of observations) {
    for (const id of alliance) {
      const i = index.get(id);
      counts[i]++;
      for (const partner of alliance) matrix[i][index.get(partner)] += weight;
      matrix[i][ids.length] += weight * (points - alliance.length * center);
    }
  }
  for (let i = 0; i < ids.length; i++) {
    const pivot = matrix[i][i];
    for (let j = i; j <= ids.length; j++) matrix[i][j] /= pivot;
    for (let k = i + 1; k < ids.length; k++) {
      const ratio = matrix[k][i];
      for (let j = i; j <= ids.length; j++) matrix[k][j] -= ratio * matrix[i][j];
    }
  }
  const values = ids.map(() => 0);
  for (let i = ids.length - 1; i >= 0; i--) {
    values[i] = matrix[i][ids.length];
    for (let j = i + 1; j < ids.length; j++) values[i] -= matrix[i][j] * values[j];
  }
  return values.map((value, i) => (counts[i] ? value + center : null));
}

// Ridge regression estimates each team's contribution from different alliance combinations.
export function rateEvent(matches, recent = false, scouting = []) {
  const rows = matches.filter((m) => (m.qual || recent) && m.score && m.reliable);
  if (recent) {
    rows.sort((a, b) => (a.posted ?? a.time ?? '').localeCompare(b.posted ?? b.time ?? ''));
  }
  const weights = recent ? recentWeights(rows) : null;
  const ids = [...new Set(rows.flatMap((m) => [...m.red, ...m.blue]))];
  const byFixture = new Map(scouting.length ? rows.map((match) => [match.key, match]) : []);
  const individual =
    recent && scouting.length
      ? scouting.flatMap(({ fixture, team, points, confidence }) => {
          const match = byFixture.get(fixture);
          const side = match?.red.includes(team) ? 0 : match?.blue.includes(team) ? 1 : -1;
          if (side < 0) return [];
          return [
            [[team], Math.min(points, Math.max(0, match.score[side])), 0.7 * confidence * weights.get(match)],
          ];
        })
      : [];

  function fit(scores, supplemental = []) {
    const observations = rows.flatMap((m) => {
      const points = scores(m);
      if (!points) return [];
      const weight = weights?.get(m) ?? 1;
      return [
        [m.red, points[0], weight],
        [m.blue, points[1], weight],
      ];
    });
    return fitAlliancePoints(ids, [...observations, ...supplemental], 3).map((value) =>
      value === null ? null : Math.round(value * 10) / 10,
    );
  }
  const points = fit((m) => m.score, individual);
  const auto = recent ? [] : fit((m) => m.auto);
  const counts = new Map();
  for (const m of rows) for (const id of [...m.red, ...m.blue]) counts.set(id, (counts.get(id) ?? 0) + 1);
  const comparable = points.filter((_, i) => counts.get(ids[i]) >= 3);
  return new Map(
    ids.map((id, i) => {
      const games = counts.get(id);
      const percentile =
        comparable.length >= 4 && games >= 3
          ? (100 *
              comparable.reduce(
                (sum, value) => sum + (value < points[i] ? 1 : value === points[i] ? 0.5 : 0),
                0,
              )) /
            comparable.length
          : null;
      return [id, { games, points: points[i], auto: auto[i] ?? null, percentile }];
    }),
  );
}

export function eventProfiles(event, matches, ranks, awards, teams = []) {
  const model = rateEvent(matches);
  const ids = new Set([...teams.map((t) => t.id), ...ranks.map((r) => r.id), ...awards.map((a) => a.id)]);
  const games = new Map();
  for (const m of matches) {
    for (const [side, alliance] of [m.red, m.blue].entries()) {
      for (const id of alliance) {
        ids.add(id);
        if (!m.score) continue;
        if (!games.has(id)) games.set(id, []);
        games.get(id).push({
          key: m.key,
          label: m.label,
          qual: m.qual,
          for: m.score[side],
          against: m.score[1 - side],
          auto: m.auto?.[side] ?? null,
          partner: alliance.filter((n) => n !== id),
          opponent: side ? m.red : m.blue,
        });
      }
    }
  }
  const standings = new Map(ranks.filter(hasOfficialStanding).map((r) => [r.id, r]));
  return [...ids].map((id) => {
    const rank = standings.get(id);
    const played = games.get(id) ?? [];
    const quals = played.filter((m) => m.qual);
    const auto = quals.map((m) => m.auto).filter(Number.isFinite);
    const average = (values) =>
      values.length ? Math.round((10 * values.reduce((a, b) => a + b, 0)) / values.length) / 10 : null;
    return {
      id,
      season: event.season,
      code: event.code,
      name: event.name,
      start: event.start,
      rank: rank?.rank ?? null,
      field: rank ? ranks.length : 0,
      wins: rank?.wins ?? null,
      losses: rank?.losses ?? null,
      ties: rank?.ties ?? null,
      games: played,
      average: average(quals.map((m) => m.for)),
      auto: average(auto),
      best: quals.length ? Math.max(...quals.map((m) => m.for)) : null,
      model: model.get(id) ?? null,
      awards: awards.filter((a) => a.id === id).map((a) => a.name),
    };
  });
}

const day = 86400000;
const seasonWeights = [1, 0.4, 0.14];

function historicalEvidence(event, rows) {
  let signal = 0,
    evidence = 0,
    games = 0,
    sources = 0;
  const points = [
    { sum: 0, weight: 0 },
    { sum: 0, weight: 0 },
  ];
  for (const row of rows) {
    const seasonsAgo = event.season - row.season;
    const age = (Date.parse(event.start) - Date.parse(row.end ?? row.start)) / day;
    const model = row.model;
    if (!(age > 0) || !seasonWeights[seasonsAgo] || model?.percentile == null) continue;
    const halfLife = seasonsAgo ? 430 : 65;
    const weight = Math.min(model.games, 8) * seasonWeights[seasonsAgo] * 2 ** (-age / halfLife);
    const hasFinish = hasOfficialStanding(row) && row.field >= 8 && row.rank <= row.field;
    const finish = hasFinish ? (100 * (row.field - row.rank + 0.5)) / row.field : model.percentile;
    const finishWeight = seasonsAgo === 0 ? 0.75 : 0.3;
    signal += weight * ((1 - finishWeight) * model.percentile + finishWeight * finish - 50);
    evidence += weight;
    games += model.games;
    sources++;
    if (points[seasonsAgo] && model.points > 0) {
      points[seasonsAgo].sum += weight * Math.log(model.points);
      points[seasonsAgo].weight += weight;
    }
  }
  return {
    power: signal / (3 + evidence),
    evidence,
    games,
    sources,
    points: points.map(({ sum, weight }) => ({ score: weight ? sum / weight : null, weight })),
  };
}

function scoreScale(values, minSpread) {
  const ordered = [...values].sort((a, b) => a - b);
  const at = (quantile) => ordered[Math.floor(ordered.length * quantile)];
  const center = at(0.5);
  const spread = Math.max(minSpread(center), (at(0.75) - at(0.25)) / 1.35);
  return (value) => Math.max(-47, Math.min(47, (22 * (value - center)) / spread));
}

function expectedResults(matches, ratings) {
  const results = new Map();
  const seen = new Set();
  const fixtures = matches.filter((match) => {
    if (!match.qual || !match.reliable || seen.has(match.key)) return false;
    seen.add(match.key);
    return true;
  });
  const scores = fixtures.flatMap((m) => m.score ?? []);
  const scaleScore = scores.length ? scoreScale(scores, (center) => Math.max(16, center * 0.28)) : null;
  for (const { red, blue, score, outcomes, exceptions } of fixtures) {
    const forecast = score ? null : forecastMatch(red, blue, ratings);
    const redWin = score
      ? 0.5 + 0.5 * (outcomes?.[0] ?? Math.sign(score[0] - score[1]))
      : forecast
        ? forecast.redWin + forecast.tie / 2
        : 0.5;
    for (const [side, alliance] of [red, blue].entries()) {
      const win = side ? 1 - redWin : redWin;
      // Use alliance scoring potential for unplayed fixtures and actual points once posted.
      const scoring = score
        ? scaleScore(score[side])
        : alliance.reduce((sum, id) => sum + ((ratings.get(id)?.index ?? 50) - 50), 0) / 1.4;
      for (const id of alliance) {
        if (exceptions?.[id] === 'surrogate') continue;
        const row = results.get(id) ?? { wins: 0, scoring: 0, games: 0, remaining: 0, remainingWins: 0 };
        row.wins += win;
        row.scoring += scoring;
        row.games++;
        if (forecast) {
          row.remaining++;
          row.remainingWins += alliance === red ? forecast.redWin : forecast.blueWin;
        }
        results.set(id, row);
      }
    }
  }
  return results;
}

export function projectField(
  event,
  profiles,
  history,
  matches = [],
  extraResults = [],
  field = null,
  { standings = [], scouting = [], bonusHistory = [] } = {},
) {
  const byTeam = new Map(profiles.map((row) => [row.id, row.model]));
  const scored = new Map();
  for (const match of [...matches, ...extraResults]) {
    if (match.score && match.reliable) scored.set(match.key, match);
  }
  const recent = rateEvent([...scored.values()], true, scouting);
  const teams = [...new Set([...byTeam.keys(), ...history.keys(), ...recent.keys()])].map((id) => ({
    id,
    local: byTeam.get(id) ?? null,
    form: recent.get(id) ?? byTeam.get(id) ?? null,
    ...historicalEvidence(event, history.get(id) ?? []),
  }));
  const [sameSeasonScale, previousSeasonScale] = [0, 1].map((year) => {
    const scores = teams.map((row) => row.points[year].score).filter(Number.isFinite);
    return scores.length >= 5 ? scoreScale(scores, () => 0.24) : null;
  });
  const liveScores = teams.filter((row) => row.form?.games).map((row) => row.form.points);
  const liveScale =
    liveScores.length >= 4 ? scoreScale(liveScores, (center) => Math.max(center * 0.28, 8)) : null;
  for (const row of teams) {
    const [sameSeason, previousSeason] = row.points;
    // Compare scoring only within the same rule set. Current-season evidence reduces the older adjustment.
    if (previousSeasonScale && previousSeason.weight) {
      const weight = (0.4 * previousSeason.weight) / (previousSeason.weight + 1.5 + sameSeason.weight);
      row.power += weight * (previousSeasonScale(previousSeason.score) - row.power);
    }
    if (sameSeasonScale && sameSeason.weight) {
      const weight = (0.35 * sameSeason.weight) / (sameSeason.weight + 3);
      row.power += weight * (sameSeasonScale(sameSeason.score) - row.power);
    }
    if (liveScale && row.form?.games) {
      const prior = 3 + Math.min(row.evidence, 14);
      const weight = row.form.games === 1 ? 1.5 : 3.5 * row.form.games;
      row.power = (row.power * prior + liveScale(row.form.points) * weight) / (prior + weight);
      row.evidence += weight;
      row.games += row.form.games;
      row.sources++;
    }
  }
  const inputs = new Map(
    teams.map(({ id, local, evidence, power }) => [
      id,
      { local, index: evidence ? Math.round(50 + power) : null },
    ]),
  );
  const results = expectedResults(matches, inputs);
  const points = projectRankingPoints(event.season, matches, standings, inputs, bonusHistory);
  const byPower = teams
    .filter((row) => row.evidence)
    .map(({ id, power }) => [id, Math.round(power * 10)])
    .sort((a, b) => b[1] - a[1]);
  const strengthRanks = new Map();
  let lastIndex = null;
  let strengthRank = 0;
  for (const [position, [id, score]] of byPower.entries()) {
    if (score !== lastIndex) strengthRank = position + 1;
    lastIndex = score;
    strengthRanks.set(id, strengthRank);
  }
  const ratings = teams.map(({ id, local, games, sources, power, evidence }) => {
    const result = results.get(id);
    const rankScore = result
      ? 0.31 * power +
        0.45 * (100 * (result.wins / result.games) - 50) +
        0.24 * (result.scoring / result.games)
      : power;
    return {
      id,
      index: inputs.get(id).index,
      strengthRank: strengthRanks.get(id) ?? null,
      remaining: result?.remaining ?? 0,
      remainingWins: result?.remaining ? Math.round(result.remainingWins * 100) / 100 : null,
      rankScore: evidence ? Math.round(rankScore * 10) / 10 : null,
      rankingPoints: points.get(id) ?? null,
      games,
      sources,
      local,
      confidence: games >= 12 && evidence >= 6 ? 'high' : games >= 4 && evidence >= 4 ? 'medium' : 'low',
    };
  });
  const compare = (a, b) => {
    const rpA = a.rankingPoints;
    const rpB = b.rankingPoints;
    if (rpA && rpB) {
      const tiebreak = rpA.officialRank && rpB.officialRank ? rpA.officialRank - rpB.officialRank : 0;
      return rpB.average - rpA.average || tiebreak || (b.rankScore ?? 0) - (a.rankScore ?? 0);
    }
    return (
      Number(Boolean(rpB)) - Number(Boolean(rpA)) || (b.rankScore ?? -Infinity) - (a.rankScore ?? -Infinity)
    );
  };
  ratings.sort((a, b) => compare(a, b) || b.games - a.games || a.id - b.id);
  let rank = 0,
    previous = null,
    place = 0;
  return ratings.map(({ rankScore, ...row }) => {
    if ((rankScore == null && !row.rankingPoints) || (field && !field.has(row.id)))
      return { ...row, rank: null };
    place++;
    const current = { ...row, rankScore };
    if (!previous || compare(previous, current)) rank = place;
    previous = current;
    return { ...row, rank };
  });
}
