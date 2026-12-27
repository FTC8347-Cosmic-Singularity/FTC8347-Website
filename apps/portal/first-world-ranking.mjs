const statFields = [
  ['total', 'tot'],
  ['auto', 'auto'],
  ['teleop', 'dc'],
  ['endgame', 'eg'],
];

const alias = ({ season, id }) => 's' + season + 't' + id;

export async function fetchWorldRankings(request, teams, signal) {
  const fields = 'season number count ' + statFields.map(([, name]) => name + ' { value rank }').join(' ');
  const selections = teams.map(
    (team) =>
      alias(team) +
      ': teamByNumber(number: ' +
      team.id +
      ') { quickStats(season: ' +
      team.season +
      ') { ' +
      fields +
      ' } }',
  );
  const response = await request('https://api.ftcscout.org/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: 'query WorldRankings { ' + selections.join('\n') + ' }' }),
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(9000)]),
  });
  if (!response.ok) {
    const error = Error('FTCScout status ' + response.status);
    const retryAfter = response.headers.get('Retry-After');
    const retryAt =
      retryAfter && /^\d+$/.test(retryAfter)
        ? Date.now() + Number(retryAfter) * 1000
        : Date.parse(retryAfter ?? '');
    error.retryAt = Number.isFinite(retryAt) ? retryAt : 0;
    if (response.status >= 400 && response.status < 500)
      error.retryAt = Math.max(error.retryAt, Date.now() + 120000);
    throw error;
  }
  const body = await response.json();
  if (!body?.data || body.errors?.length) throw Error('FTCScout ranking response incomplete');
  return teams.map((team) => {
    const entry = body.data[alias(team)];
    if (entry === null || entry?.quickStats === null) return null;
    const stats = entry?.quickStats;
    if (
      stats?.season !== team.season ||
      stats.number !== team.id ||
      !Number.isSafeInteger(stats.count) ||
      stats.count <= 0
    )
      throw Error('FTCScout ranking identity or count invalid');
    const phases = Object.fromEntries(
      statFields.map(([name, field]) => {
        const metric = stats[field];
        if (!Number.isFinite(metric?.value) || !Number.isSafeInteger(metric?.rank) || metric.rank < 1)
          throw Error('FTCScout ranking metric invalid');
        return [name, { value: metric.value, rank: metric.rank }];
      }),
    );
    return { ...team, count: stats.count, ...phases, updated: Date.now() };
  });
}
