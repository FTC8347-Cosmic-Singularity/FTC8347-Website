function assignPlaces(rows, column, available, compare) {
  const ordered = rows.filter(available).sort((a, b) => compare(a, b) || a.id - b.id);
  let place = 0;
  for (const [index, row] of ordered.entries()) {
    if (!index || compare(ordered[index - 1], row)) place = index + 1;
    row[column] = place;
  }
}

export function practiceStandings(matches) {
  const teams = new Map();
  for (const { red, blue, reliable, score, forecast } of matches) {
    const redPoints = !reliable
      ? null
      : score
        ? 1 + Math.sign(score[0] - score[1])
        : forecast
          ? 2 * forecast.redWin + forecast.tie
          : null;
    for (const id of new Set([...red, ...blue])) {
      const row = teams.get(id) ?? {
        id,
        scheduled: 0,
        projectedGames: 0,
        scored: 0,
        expectedPoints: 0,
        actualPoints: 0,
        margin: 0,
      };
      row.scheduled++;
      if (redPoints !== null) {
        const side = red.includes(id) ? 0 : 1;
        const points = side ? 2 - redPoints : redPoints;
        row.projectedGames++;
        row.expectedPoints += points;
        if (score) {
          row.scored++;
          row.actualPoints += points;
          row.margin += score[side] - score[1 - side];
        }
      }
      teams.set(id, row);
    }
  }
  const rows = [...teams.values()].map((row) => ({
    ...row,
    projected: null,
    actual: null,
    projectedRate: row.projectedGames ? Math.round((1000 * row.expectedPoints) / row.projectedGames) : null,
  }));
  assignPlaces(
    rows,
    'projected',
    (row) => row.projectedRate !== null,
    (a, b) => b.projectedRate - a.projectedRate,
  );
  // Compare per-game results so a team scheduled for more practice matches has no automatic advantage.
  assignPlaces(
    rows,
    'actual',
    (row) => row.scored > 0,
    (a, b) =>
      b.actualPoints * a.scored - a.actualPoints * b.scored || b.margin * a.scored - a.margin * b.scored,
  );
  return rows.map(({ id, scheduled, projectedGames, scored, projected, actual, projectedRate }) => ({
    id,
    scheduled,
    projectedGames,
    scored,
    projected,
    actual,
    pointsPerMatch: projectedRate === null ? null : projectedRate / 1000,
  }));
}
