import { fitAlliancePoints } from './first-rating.mjs';

const round = (n) => (Number.isFinite(n) ? Math.round(n * 10) / 10 : null);

export function allianceRatings(matches) {
  const valid = new Map();
  for (const m of matches) if (m.qual && m.reliable && m.score) valid.set(m.key, m);
  const samples = [...valid.values()].flatMap((match) =>
    [match.red, match.blue].map((ids, side) => ({ ids, side, match })),
  );
  const counts = new Map();
  for (const { ids } of samples) for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
  const ids = [...counts.keys()];
  // The small regularizer also solves schedules where partners have not rotated yet.
  const fit = (points) =>
    fitAlliancePoints(
      ids,
      samples.flatMap((sample) => {
        const value = points(sample);
        return Number.isFinite(value) ? [[sample.ids, value, 1]] : [];
      }),
      1e-6,
    );
  const offense = fit(({ match, side }) => match.score[side]);
  const defense = fit(({ match, side }) => match.score[1 - side]);
  const auto = fit(({ match, side }) => match.scoring?.[side]?.auto ?? match.auto?.[side]);
  const teleop = fit(({ match, side }) => match.scoring?.[side]?.teleop);
  const endGame = fit(({ match, side }) => match.scoring?.[side]?.endGame);
  return ids.map((id, i) => ({
    id,
    games: counts.get(id),
    opr: round(offense[i]),
    dpr: round(defense[i]),
    ccwm: round(offense[i] - defense[i]),
    auto: round(auto[i]),
    teleop: round(teleop[i]),
    endGame: round(endGame[i]),
  }));
}
