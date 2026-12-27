export function stageOf(event) {
  const type = String(event?.type);
  if (type === '6') return 'world';
  if (type === '17') return 'premier';
  if (type === '4') return event.region === 'CN' ? 'national' : 'championship';
  if (['2', '3', '7'].includes(type)) return 'qualifier';
  return 'other';
}

export function hasOfficialStanding(row) {
  // FIRST can assign a rank to every registered team before publishing any results.
  return (
    Number.isInteger(row?.rank) &&
    row.rank > 0 &&
    [row.wins, row.losses, row.ties, row.counted].some((n) => n > 0)
  );
}

export function parseAdvancement(body) {
  if (
    !body ||
    (body.advancesTo !== null && typeof body.advancesTo !== 'string') ||
    !Number.isInteger(body.slots) ||
    (body.advancement !== null && !Array.isArray(body.advancement))
  )
    throw Error('Invalid FIRST advancement');
  const statuses = new Map([
    ['FIRST', 'qualified'],
    ['ALREADY_ADVANCING', 'already'],
    ['INELIGIBLE', 'ineligible'],
  ]);
  const entries = (body.advancement ?? [])
    .filter((r) => Number.isInteger(r.team) && r.team > 0)
    .map((r) => ({
      id: r.team,
      slot: Number.isInteger(r.slot) && r.slot > 0 ? r.slot : null,
      status: r.declined ? 'declined' : (statuses.get(r.status) ?? 'listed'),
    }));
  return {
    target: body.advancesTo && body.advancesTo !== '/dev/null' ? body.advancesTo : null,
    slots: body.slots,
    published: entries.length > 0,
    entries,
  };
}

export function teamProgress(id, events, getEvent, getAdvancement, phase) {
  function routeFor(season, code) {
    const advancement = getAdvancement(season, code);
    if (!advancement || !(advancement.target || advancement.slots || advancement.published)) return null;
    const target = advancement.target ? getEvent(season, advancement.target) : null;
    const entry = advancement.entries.find((x) => x.id === id);
    return {
      target: target?.name ?? advancement.target ?? '后续赛事（名称待确认）',
      code: target?.code ?? null,
      stage: stageOf(target),
      state: entry?.status ?? (advancement.published ? 'not-listed' : 'pending'),
      slot: entry?.slot ?? null,
    };
  }
  const rows = events.map((row) => {
    const event = getEvent(row.season, row.code);
    const state = event ? phase(event) : 'finished';
    const qualifying = row.games.filter((m) => m.qual).length;
    const ranked =
      state !== 'upcoming' && (state === 'finished' || qualifying > 0) && hasOfficialStanding(row);
    const playoffGames = row.games.filter((m) => !m.qual);
    return {
      ...row,
      rank: ranked ? row.rank : null,
      field: ranked ? row.field : 0,
      wins: ranked ? row.wins : null,
      losses: ranked ? row.losses : null,
      ties: ranked ? row.ties : null,
      stage: stageOf(event),
      division: event?.division ?? null,
      phase: state,
      played: ranked || row.games.length > 0,
      advancement: routeFor(row.season, row.code),
      qualifying,
      playoffs: playoffGames.length,
      lastPlayoff: playoffGames.at(-1)?.label ?? null,
    };
  });

  const seasons = new Map();
  for (const row of rows) {
    if (!seasons.has(row.season)) seasons.set(row.season, []);
    seasons.get(row.season).push(row);
  }
  const progress = [...seasons]
    .sort(([a], [b]) => b - a)
    .map(([season, records]) => {
      const finals = new Map();
      for (const row of records) {
        if (!['national', 'championship', 'world', 'premier'].includes(row.stage)) continue;
        const code = row.division || row.code;
        const event = getEvent(season, code);
        if (!finals.has(code))
          finals.set(code, {
            code,
            name: event?.name ?? row.name,
            stage: row.stage,
            start: event?.start ?? row.start,
            phase: event ? phase(event) : row.phase,
            results: [],
            advanced: false,
          });
        const final = finals.get(code);
        final.results.push({
          code: row.code,
          name: row.name,
          division: !!row.division,
          played: row.played,
          rank: row.rank,
          field: row.field,
          qualifying: row.qualifying,
          playoffs: row.playoffs,
          lastPlayoff: row.lastPlayoff,
          wins: row.wins,
          losses: row.losses,
          ties: row.ties,
          awards: row.awards,
        });
      }
      const routes = records
        .filter(
          (r) =>
            r.advancement &&
            (r.played || r.advancement.state === 'qualified' || r.advancement.state === 'already'),
        )
        .map((r) => ({ ...r.advancement, from: r.name, source: r.code }));
      // A championship can publish one advancement list for all of its divisions.
      for (const final of finals.values()) {
        if (!final.results.some((r) => r.played) || routes.some((r) => r.source === final.code)) continue;
        const route = routeFor(season, final.code);
        if (route) routes.push({ ...route, from: final.name, source: final.code });
      }
      for (const route of routes) {
        if (!['qualified', 'already'].includes(route.state) || !route.code) continue;
        const target = getEvent(season, route.code);
        const stage = stageOf(target);
        if (!['national', 'championship', 'world', 'premier'].includes(stage)) continue;
        const code = target.division || target.code;
        if (!finals.has(code))
          finals.set(code, {
            code,
            name: target.name,
            stage,
            start: target.start,
            phase: phase(target),
            results: [],
            advanced: true,
          });
        else finals.get(code).advanced = true;
      }
      return {
        season,
        qualifiers: records.filter((r) => r.stage === 'qualifier' && r.played).length,
        qualifying: records.reduce((sum, r) => sum + r.qualifying, 0),
        playoffs: records.reduce((sum, r) => sum + r.playoffs, 0),
        finals: [...finals.values()].sort((a, b) => a.start.localeCompare(b.start)),
        routes,
      };
    });
  return { rows, progress };
}
