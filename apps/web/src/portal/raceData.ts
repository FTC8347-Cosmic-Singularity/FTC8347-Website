import { useEffect, useReducer, useRef, useState } from 'react';
import type { MatchForecast } from '../../../portal/first-match-model.mjs';

export type Team = {
  id: number;
  name?: string;
  school?: string;
  location?: string;
  robot?: string;
  rookie?: number;
  website?: string;
};
export type Rank = {
  id: number;
  name?: string;
  rank: number;
  wins: number;
  losses: number;
  ties: number;
  averageRP?: number | null;
  totalRP?: number | null;
  played?: number | null;
  counted?: number | null;
  dq?: number | null;
  tiebreaks?: (number | null)[];
};
export type QualificationScoring = {
  auto: number | null;
  teleop: number | null;
  endGame: number | null;
  fouls: number | null;
  minorFouls: number | null;
  majorFouls: number | null;
  bonus: { [name: string]: boolean } | null;
  components?: { [name: string]: number | boolean | string | (number | boolean | string)[] };
};
export type Match = {
  key: string;
  label: string;
  time?: string;
  actualStart?: string;
  posted?: string;
  qual: boolean;
  started: boolean;
  red: number[];
  blue: number[];
  score: [number, number] | null;
  auto: [number, number] | null;
  reliable?: boolean;
  outcomes?: [number, number];
  absent?: [number[], number[]];
  exceptions?: { [id: number]: 'surrogate' | 'dq' | 'noShow' };
  scoring?: [QualificationScoring, QualificationScoring];
  video?: string;
};
export type OfficialPractice = {
  matches: PracticeMatch[];
  standings: PracticeStanding[];
  updated: number | null;
  stale: boolean;
};
export type PracticeMatch = Match & {
  field?: string;
  forecast?: MatchForecast | null;
  scoreSource?: 'first' | 'team' | null;
  scoreRevision?: number;
};
export type PracticeStanding = {
  id: number;
  scheduled: number;
  projectedGames: number;
  scored: number;
  projected: number | null;
  actual: number | null;
  pointsPerMatch: number | null;
};
export type Meet = {
  season: number;
  code: string;
  name: string;
  start: string;
  end: string;
  venue?: string;
  zone?: string;
  stream?: string;
  fields?: number | null;
  league?: string | null;
  address?: string | null;
  city?: string | null;
  website?: string | null;
  eventType?: string | null;
};
export type Model = { games: number; points: number | null; auto: number | null; percentile: number | null };
export type RankingPointProjection = {
  average: number;
  total: number;
  remaining: number;
  estimated: boolean;
  remainingBonus: { [name: string]: number };
};
export type Rating = {
  id: number;
  rank: number | null;
  index: number | null;
  strengthRank?: number | null;
  remaining?: number;
  remainingWins?: number | null;
  rankingPoints?: RankingPointProjection | null;
  games: number;
  sources: number;
  local: Model | null;
  confidence: 'high' | 'medium' | 'low';
};
export type Award = { id: number; name: string; code: string; place?: number };
export type AllianceRating = {
  id: number;
  games: number;
  opr: number | null;
  dpr: number | null;
  ccwm: number | null;
  auto: number | null;
  teleop: number | null;
  endGame: number | null;
};
type WorldMetric = { rank: number; value: number };
export type WorldRanking = {
  id: number;
  season: number;
  count: number;
  total: WorldMetric;
  auto: WorldMetric;
  teleop: WorldMetric;
  endgame: WorldMetric;
  updated: number;
};
export type AdvancementProjection = {
  slots: number;
  updated: number;
  officialPoints: boolean;
  eligibilityPending: boolean;
  rows: {
    id: number;
    status: 'eligible' | 'unknown' | 'already' | 'ineligible' | 'declined';
    rank: number | null;
    scoreRank: number;
    best: number | null;
    worst: number | null;
    directChance: [number, number] | null;
    pointsToCut: number | null;
    points: number;
    qualification: number;
    selection: number;
    judging: number;
    playoff: number;
  }[];
};
export type PlayoffPathNode =
  { place: number } | { match: number; opponents: number[]; win?: PlayoffPathNode; loss?: PlayoffPathNode };
export type Feed = {
  season: number;
  available: number[];
  events: Meet[];
  event?: Meet;
  phase: 'today' | 'upcoming' | 'finished';
  refreshMs?: number;
  updated: number;
  stale: boolean;
  unavailable: boolean;
  disabled?: boolean;
  syncing?: boolean;
  rosterStale?: boolean;
  matches?: Match[];
  all?: Match[];
  practice?: OfficialPractice;
  teams?: Team[];
  ranks?: Rank[];
  ratings?: Rating[];
  ranking?: Rank;
  awards?: Award[];
  alliances?: {
    seed: number;
    teams: number[];
    name?: string | null;
    backup?: number | null;
    replaced?: number | null;
  }[];
  metrics?: AllianceRating[];
  worldRankings?: WorldRanking[];
  eventExtras?: {
    selections: { index: number; team: number; result: string }[];
    advancementPoints: { team: number; points: number[] }[];
    sources: { code: string; slots: number; teams: number[] }[];
    leagueRanks: Rank[];
  };
  advancementForecast?: AdvancementProjection;
  nationalAdvancement?: {
    target: string;
    announcement?: {
      source: string;
      count: number;
      championshipSize: number;
      teams: { id: number; location: string }[];
      replay: string;
      timestamp: string;
    };
    sources: {
      directSlots: number;
      directTeams: number;
      additionalSlots: number | null;
      additional: { id: number; status: string }[];
    } | null;
  };
  playoffPath?: { seed: number; next: PlayoffPathNode };
  advancement?: {
    target?: string | null;
    slots?: number;
    entries: { id: number; slot: number | null; status: string }[];
  };
};
export type Directory = { teams: Team[]; count: number; loaded: number; total: number; busy: boolean };
export type Game = {
  key: string;
  label: string;
  qual: boolean;
  for: number;
  against: number;
  auto: number | null;
  partner: number[];
  opponent: number[];
};
export type Stage = 'qualifier' | 'national' | 'championship' | 'world' | 'premier' | 'other';
export type Advancement = {
  target: string;
  code: string | null;
  stage: Stage;
  slot: number | null;
  state: 'qualified' | 'already' | 'declined' | 'ineligible' | 'listed' | 'not-listed' | 'pending';
};
export type FinalResult = {
  code: string;
  name: string;
  division: boolean;
  played: boolean;
  rank: number | null;
  field: number;
  qualifying: number;
  playoffs: number;
  lastPlayoff: string | null;
  wins: number | null;
  losses: number | null;
  ties: number | null;
  awards: string[];
};
export type SeasonProgress = {
  season: number;
  qualifying: number;
  qualifiers: number;
  playoffs: number;
  finals: {
    code: string;
    name: string;
    stage: Stage;
    phase: Feed['phase'];
    start: string;
    results: FinalResult[];
    advanced: boolean;
  }[];
  routes: (Advancement & { from: string; source: string })[];
};
export type Record = {
  id: number;
  season: number;
  code: string;
  name: string;
  start: string;
  field: number;
  rank: number | null;
  wins: number | null;
  losses: number | null;
  ties: number | null;
  games: Game[];
  auto: number | null;
  average: number | null;
  best: number | null;
  model: Model | null;
  awards: string[];
  stage?: Stage;
  division?: string | null;
  phase?: Feed['phase'];
  qualifying?: number;
  playoffs?: number;
  lastPlayoff?: string | null;
  advancement?: Advancement | null;
};
export type Profile = {
  team?: Team;
  worldRanking?: WorldRanking | null;
  data: Record[];
  progress?: SeasonProgress[];
  archive: { indexed: number; scheduled: number };
};

const entries = new Map<string, { value: unknown; time: number }>();
export function useFirst<T>(
  query: string | null,
  refreshInterval: number | ((cached?: T) => number),
  delay = 0,
  live = false,
) {
  const [, rerender] = useReducer((i: number) => i + 1, 0);
  const retry = useRef<(() => void) | undefined>(undefined);
  const [failure, fail] = useState<{ key: string; status: number }>();
  const path = query === null ? '' : '/portal/first?' + query;
  const data = entries.get(path)?.value as T | undefined;
  const interval = typeof refreshInterval === 'function' ? refreshInterval(data) : refreshInterval;
  useEffect(() => {
    if (!path) return;
    const abort = new AbortController();
    let busy = false;
    let refreshQueued = false;
    async function refresh(force = false) {
      if (document.hidden || abort.signal.aborted) return;
      if (busy) {
        refreshQueued ||= force;
        return;
      }
      const current = entries.get(path);
      if (!force && current && Date.now() - current.time < interval - 200) {
        rerender();
        return;
      }
      busy = true;
      const started = Date.now();
      try {
        const response = await fetch(path, { signal: abort.signal });
        if (!response.ok) throw response.status;
        const value = await response.json();
        if (abort.signal.aborted) return;
        // Bound search and profile snapshots kept in the browser.
        entries.delete(path);
        entries.set(path, { value, time: started });
        if (entries.size > 100) entries.delete(entries.keys().next().value!);
        fail(undefined);
        rerender();
      } catch (error) {
        if (!abort.signal.aborted) fail({ key: path, status: Number(error) || 503 });
      } finally {
        busy = false;
        if (refreshQueued) {
          refreshQueued = false;
          void refresh(true);
        }
      }
    }
    const read = () => void refresh();
    const sync = () => void refresh(true);
    retry.current = sync;
    const opening = setTimeout(read, delay);
    const refreshTimer = setInterval(read, interval);
    const stream =
      live && typeof EventSource !== 'undefined' ? new EventSource('/portal/first/live?' + query) : null;
    if (stream) {
      stream.onopen = sync;
      stream.onmessage = sync;
    }
    const resume = live ? sync : read;
    document.addEventListener('visibilitychange', resume);
    return () => {
      abort.abort();
      clearTimeout(opening);
      clearInterval(refreshTimer);
      stream?.close();
      document.removeEventListener('visibilitychange', resume);
      retry.current = undefined;
    };
  }, [path, query, interval, delay, live]);
  return {
    retry: () => retry.current?.(),
    data,
    error: failure?.key === path ? failure.status : undefined,
  };
}

export function hasQualificationResults(feed: Feed) {
  return (
    (feed.all ?? feed.matches)?.some((match) => match.qual && match.score !== null) ||
    (feed.ranks ?? (feed.ranking ? [feed.ranking] : [])).some(
      (rank) => rank.wins || rank.losses || rank.ties || rank.counted,
    )
  );
}

export function labelTime(time?: string) {
  return time?.length && time.length >= 16 ? time.slice(11, 16) : '待定';
}
export function confidence(r: Rating) {
  return { high: '样本充足', medium: '样本一般', low: '样本较少' }[r.confidence];
}
export const number = (v?: number | null) => (v == null ? '—' : v.toLocaleString('zh-CN'));
export function record(v: { wins: number | null; losses: number | null; ties: number | null } | undefined) {
  return v?.wins == null ? '—' : `${v.wins} 胜 ${v.losses} 负 ${v.ties} 平`;
}
