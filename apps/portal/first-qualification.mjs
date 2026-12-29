const numeric = (value) => (Number.isFinite(value) ? value : null);

export function officialRank(row) {
  const averageRP = numeric(row.sortOrder1);
  const counted = numeric(row.matchesCounted);
  const sum = counted > 0 && averageRP !== null ? counted * averageRP : null;
  const totalRP =
    sum !== null && Math.abs(sum - Math.round(sum)) <= counted * 0.00006 ? Math.round(sum) : null;
  return {
    id: row.teamNumber,
    name: row.teamName,
    rank: row.rank,
    wins: row.wins,
    losses: row.losses,
    ties: row.ties,
    averageRP,
    totalRP,
    played: numeric(row.matchesPlayed),
    counted,
    dq: numeric(row.dq),
    tiebreaks: [row.sortOrder2, row.sortOrder3, row.sortOrder4].map(numeric),
  };
}

const rules = {
  2024: { win: 2, bonus: [] },
  2025: { win: 3, bonus: ['movementRP', 'goalRP', 'patternRP'] },
  2026: { win: 3, bonus: ['swarmRP', 'pollinator1RP', 'pollinator2RP'] },
};
export const rankingPointRules = (season) => rules[season];

function scoringSide(season, row) {
  const names = rankingPointRules(season)?.bonus;
  const bonus = names?.every((name) => typeof row[name] === 'boolean')
    ? Object.fromEntries(names.map((name) => [name, row[name]]))
    : null;
  return {
    total: row.totalPoints,
    auto: numeric(row.autoPoints),
    teleop: numeric(row.teleopPoints),
    endGame: numeric(row.endGamePoints),
    fouls: numeric(row.foulPointsCommitted),
    minorFouls: numeric(row.minorFouls),
    majorFouls: numeric(row.majorFouls),
    bonus,
    components: Object.fromEntries(
      Object.entries(row).filter(
        ([key, value]) =>
          ![
            'alliance',
            'team',
            'totalPoints',
            'autoPoints',
            'teleopPoints',
            'endGamePoints',
            'foulPointsCommitted',
            'minorFouls',
            'majorFouls',
          ].includes(key) &&
          !names?.includes(key) &&
          (typeof value === 'number' ||
            typeof value === 'boolean' ||
            typeof value === 'string' ||
            (Array.isArray(value) && value.some((item) => typeof item !== 'object'))),
      ),
    ),
  };
}

export function postedQualificationDetails(season, rows, playoff = false) {
  const matches = {};
  for (const row of rows) {
    if (row.matchLevel !== (playoff ? 'PLAYOFF' : 'QUALIFICATION') || !Number.isInteger(row.matchNumber))
      continue;
    const red = row.alliances?.find((side) => side.alliance === 'Red');
    const blue = row.alliances?.find((side) => side.alliance === 'Blue');
    if (red && blue && Number.isFinite(red.totalPoints) && Number.isFinite(blue.totalPoints))
      matches[`${playoff ? 'P' : 'Q'}-${row.matchSeries ?? 0}-${row.matchNumber}`] = [
        scoringSide(season, red),
        scoringSide(season, blue),
      ];
  }
  return matches;
}

export function publishedScoring(stats, match) {
  const scores = stats?.[match.key];
  return match.score && scores?.every(({ total }, side) => total === match.score[side]) ? scores : null;
}
