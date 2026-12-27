export type MatchRating = {
  index: number | null;
  local: { games: number } | null;
};

export type MatchForecast = {
  redWin: number;
  tie: number;
  blueWin: number;
  known: number;
};

export function isTwoVsTwo(red: readonly number[], blue: readonly number[]) {
  const teams = [...red, ...blue];
  return (
    red.length === 2 &&
    blue.length === 2 &&
    new Set(teams).size === 4 &&
    teams.every((id) => Number.isSafeInteger(id) && id > 0)
  );
}

export function forecastMatch(
  red: readonly number[],
  blue: readonly number[],
  ratings: ReadonlyMap<number, MatchRating>,
): MatchForecast | null {
  if (!isTwoVsTwo(red, blue)) return null;
  const teams = [...red, ...blue].map((id) => ratings.get(id));
  if (!teams.slice(0, 2).some((t) => t?.index != null) || !teams.slice(2).some((t) => t?.index != null))
    return null;

  const known = teams.filter((t) => t?.index != null).length;
  const local = teams.filter((t) => (t?.local?.games ?? 0) >= 2).length;
  const [redOne, redTwo, blueOne, blueTwo] = teams.map((t) => t?.index ?? 50);
  // Calibrated on 2024–2025 qualification replays. Missing ratings widen the spread.
  const spread = 25.6 - 1.2 * local + 2.3 * (4 - known);
  const pairing = Math.abs(redOne - redTwo) - Math.abs(blueOne - blueTwo);
  const margin = (redOne + redTwo - blueOne - blueTwo + 0.35 * pairing) / spread;
  const tie = (2 * (0.0122 - 0.00013 * local)) / (1 + Math.exp(0.64 * Math.abs(margin)));
  const win = (lead: number) => (1 - tie) / (1 + Math.exp(-lead));
  return { redWin: win(margin), tie, blueWin: win(-margin), known };
}
