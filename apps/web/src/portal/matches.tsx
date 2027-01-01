import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Bell,
  BarChart3,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Check,
  ClipboardList,
  Clock,
  FlaskConical,
  Flag,
  Maximize,
  Plus,
  Search,
  Star,
  Trophy,
  Swords,
  Users,
  X,
} from 'lucide-react';
import {
  hasQualificationResults,
  labelTime,
  number,
  useFirst,
  type Directory,
  type Feed,
  type Match,
  type PlayoffPathNode,
  type Profile,
  type Rank,
  type Rating,
  type Team,
} from './raceData';
import { Scouting, useScouting, type ScoutDrafts, type Target } from './raceScouting';
import { Compare, Dossier, Fixture, Past, RankPair, type Pick } from './raceProfiles';
import { TeamProgress } from './raceProgress';
import { MatchSimulation } from './raceSimulation';
import { Practice } from './racePractice';
import { RankPoints } from './raceQualification';
import { AdvancementPointsBoard, Analytics, EventResults } from './raceAnalytics';
import { StandingsControls, StandingsHelp, StandingsTeam } from './raceStandingsUi';
import './matches.css';
import './raceMaterial.css';
import './raceStandings.css';

const racePages = [
  ['schedule', '赛程与赛果', CalendarDays],
  ['ratings', '排名与表现', BarChart3],
  ['teams', '队伍档案', Users],
  ['alliances', '淘汰赛联盟', Flag],
] as const;
const raceTools = [
  ['practice', '练习赛分析', FlaskConical],
  ['simulate', '2 对 2 模拟', Swords],
  ['scout', '队内侦察', ClipboardList],
] as const;
const fmt = new Intl.DateTimeFormat('zh-CN', {
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});
const phaseLabel = { today: '比赛日', upcoming: '即将开赛', finished: '已结束' };
type Update = (changes: Record<string, string | null>, replace?: boolean) => void;
function RaceNavigation({ mode, open }: { mode: string; open: (view: string) => void }) {
  const tools = useRef<HTMLDetailsElement>(null);
  const active = mode === 'analytics' ? 'ratings' : mode === 'season' ? 'teams' : mode;
  const activeTool = raceTools.find(([key]) => mode === key);
  return (
    <nav className="race-nav" aria-label="赛事栏目">
      {racePages.map(([key, name, Icon]) => (
        <button key={key} aria-current={active === key ? 'page' : undefined} onClick={() => open(key)}>
          <Icon size={17} aria-hidden /> {name}
        </button>
      ))}
      <details
        className="race-tools"
        ref={tools}
        onBlur={(e) => {
          if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false;
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Escape' || !tools.current?.open) return;
          tools.current.open = false;
          tools.current.querySelector('summary')?.focus();
        }}
      >
        <summary data-current={activeTool ? true : undefined}>
          {activeTool?.[1] ?? '训练与侦察'} <ChevronDown size={16} aria-hidden />
        </summary>
        <div>
          {raceTools.map(([key, name, Icon]) => (
            <button
              key={key}
              aria-current={active === key ? 'page' : undefined}
              onClick={() => {
                open(key);
                if (tools.current) tools.current.open = false;
                tools.current?.querySelector('summary')?.focus();
              }}
            >
              <Icon size={17} aria-hidden /> {name}
            </button>
          ))}
        </div>
      </details>
    </nav>
  );
}
const matchScopes = [
  ['all', '全部'],
  ['followed', '关注队伍'],
  ['qual', '资格赛'],
  ['playoff', '淘汰赛'],
] as const;
type MatchScope = (typeof matchScopes)[number][0] | 'ours';
const highlightKey = 'ftc8347.followedTeams';
const defaultHighlights = [8347];

function savedHighlights() {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(highlightKey) ?? 'null');
    if (Array.isArray(ids) && ids.every((id) => Number.isSafeInteger(id) && id > 0))
      return [...new Set<number>(ids)];
  } catch {
    // The selection still works for this visit when local storage is unavailable.
  }
  return defaultHighlights;
}

function FollowTeams({
  teams,
  selected,
  change,
  compact = false,
}: {
  teams: Map<number, Team>;
  selected: readonly number[];
  change: (ids: number[]) => void;
  compact?: boolean;
}) {
  const [filter, setFilter] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const summary = useRef<HTMLElement>(null);
  const choices = [...teams.values()].filter(({ id, name }) =>
    (id + ' ' + (name ?? '')).toLowerCase().includes(filter.trim().replace(/^#/, '').toLowerCase()),
  );
  function toggle(id: number) {
    change(selected.includes(id) ? selected.filter((value) => value !== id) : [...selected, id]);
  }
  if (compact)
    return (
      <details
        className="standings-follow"
        onToggle={(event) => {
          if (event.currentTarget.open) input.current?.focus();
        }}
        onBlur={(event) => {
          if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget))
            event.currentTarget.open = false;
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Escape' || event.nativeEvent.isComposing || !event.currentTarget.open) return;
          event.preventDefault();
          event.currentTarget.open = false;
          summary.current?.focus();
        }}
      >
        <summary ref={summary}>
          <Star size={17} aria-hidden />
          <span className={selected.length ? 'standings-follow-label' : undefined}>关注</span>
          {selected.length > 0 && <b>{selected.length === 1 ? `#${selected[0]}` : selected.length}</b>}
          <ChevronDown size={15} aria-hidden />
        </summary>
        <div className="standings-follow-panel">
          <input
            ref={input}
            type="search"
            aria-label="查找关注队伍"
            placeholder="队号或队名"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          />
          <div className="standings-follow-options" role="group" aria-label="本站参赛队">
            {choices.map(({ id, name }) => (
              <button key={id} type="button" aria-pressed={selected.includes(id)} onClick={() => toggle(id)}>
                <b>#{id}</b>
                <span>{name}</span>
                {selected.includes(id) && <Check size={17} aria-hidden />}
              </button>
            ))}
            {!choices.length && <p>没有匹配的队伍。</p>}
          </div>
          <button type="button" onClick={() => change(defaultHighlights)}>
            恢复默认 #8347
          </button>
        </div>
      </details>
    );
  return (
    <section className="race-follow" aria-label="高亮关注队伍">
      <div className="race-follow-current">
        <span>关注队伍</span>
        {selected.length === 0 && <span className="race-follow-empty">未选择</span>}
        {selected.map((id) => (
          <button
            key={id}
            type="button"
            aria-label={'取消关注 ' + id}
            title={teams.get(id)?.name}
            onClick={() => {
              summary.current?.focus();
              toggle(id);
            }}
          >
            #{id} <X size={14} aria-hidden />
          </button>
        ))}
      </div>
      <details
        onToggle={(e) => {
          if (e.currentTarget.open) input.current?.focus();
        }}
      >
        <summary ref={summary}>选择队伍</summary>
        <div className="race-follow-picker">
          <input
            ref={input}
            type="search"
            aria-label="查找关注队伍"
            placeholder="输入队号或队名"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          {choices.length > 0 ? (
            <div className="race-follow-options" role="group" aria-label="本站参赛队">
              {choices.map(({ id, name }) => (
                <label key={id}>
                  <input type="checkbox" checked={selected.includes(id)} onChange={() => toggle(id)} />
                  <b>#{id}</b>
                  {name && <span>{name}</span>}
                </label>
              ))}
            </div>
          ) : (
            <p>没有匹配的队伍。</p>
          )}
          <button type="button" onClick={() => change(defaultHighlights)}>
            恢复默认 #8347
          </button>
        </div>
      </details>
    </section>
  );
}

function Schedule({
  feed,
  scope,
  setScope,
  pick,
  scout,
  simulate,
  ratings,
  highlights,
  openAlliances,
  fallback,
  retry,
}: {
  feed: Feed;
  scope: MatchScope;
  setScope: (scope: MatchScope) => void;
  pick: Pick;
  scout?: (target: Target) => void;
  simulate?: (match: Match) => void;
  ratings: Map<number, Rating>;
  highlights: ReadonlySet<number>;
  openAlliances?: () => void;
  fallback?: () => void;
  retry: () => void;
}) {
  const [status, setStatus] = useState('all');
  const all = feed.all ?? [];
  const phaseOf = (match: Match) => (match.score ? 'scored' : match.started ? 'begun' : 'upcoming');
  const matches = all.filter(
    (match) =>
      scope === 'all' ||
      (scope === 'ours' && [...match.red, ...match.blue].includes(8347)) ||
      (scope === 'followed' && [...match.red, ...match.blue].some((id) => highlights.has(id))) ||
      (scope === 'qual' && match.qual) ||
      (scope === 'playoff' && !match.qual),
  );
  const visible = matches.filter((match) => status === 'all' || phaseOf(match) === status);
  const groups = new Map<string, Match[]>();
  for (const match of [...visible].sort((a, b) => (a.time ?? '9999').localeCompare(b.time ?? '9999'))) {
    const day = match.time?.slice(0, 10) ?? '';
    if (!groups.has(day)) groups.set(day, []);
    groups.get(day)!.push(match);
  }
  if (!all.length)
    return (
      <section className="race-view race-live-board" id="race-schedule">
        <h2>官方对阵表</h2>
        <div className="race-empty race-schedule-state">
          <p role="status">
            {feed.unavailable
              ? '后台正在同步本站赛程。'
              : feed.stale
                ? '上次同步时尚无对阵表，请稍后刷新。'
                : 'FIRST 尚未发布本站对阵表。'}
          </p>
          {feed.unavailable || feed.stale ? (
            <button onClick={retry}>重新读取</button>
          ) : fallback ? (
            <button onClick={fallback}>浏览本站队伍</button>
          ) : null}
        </div>
      </section>
    );
  const counts = matches.reduce(
    (out, match) => {
      out[phaseOf(match)]++;
      return out;
    },
    { upcoming: 0, begun: 0, scored: 0 },
  );
  return (
    <section className="race-view race-live-board" id="race-schedule">
      <div className="race-section-title">
        <h2>官方对阵表</h2>
        <span role="status">
          {status === 'all' ? visible.length + ' 场' : visible.length + ' / ' + matches.length + ' 场'}
        </span>
      </div>
      <div className="race-live-filters">
        <div className="race-scope race-fixture-filter" aria-label="场次筛选">
          {matchScopes.map(([key, label]) => (
            <button key={key} aria-pressed={scope === key} onClick={() => setScope(key)}>
              {label}
            </button>
          ))}
          {scope === 'ours' && <span className="race-scope-label">仅 8347</span>}
        </div>
        <label>
          场次状态
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="all">全部状态</option>
            <option value="upcoming">待开赛 ({counts.upcoming})</option>
            <option value="begun">已开赛、待出分 ({counts.begun})</option>
            <option value="scored">已出分 ({counts.scored})</option>
          </select>
        </label>
      </div>
      {groups.size > 0 ? (
        [...groups].map(([day, rows]) => (
          <section key={day} className="race-live-day">
            <h3>
              {day ? <time dateTime={day}>{day}</time> : '时间待定'}
              {groups.size > 1 && <span>{rows.length} 场</span>}
            </h3>
            <div className="race-fixtures">
              {rows.map((m) => (
                <Fixture
                  key={m.key}
                  match={m}
                  pick={pick}
                  ratings={ratings}
                  highlights={highlights}
                  scout={scout}
                  simulate={simulate}
                />
              ))}
            </div>
          </section>
        ))
      ) : (
        <div className="race-empty race-schedule-state">
          <p>当前筛选没有场次。</p>
          <button
            onClick={() => {
              setStatus('all');
              setScope('all');
            }}
          >
            清除筛选
          </button>
        </div>
      )}
      {scope === 'playoff' && openAlliances && (
        <button className="race-alliance-link" onClick={openAlliances}>
          查看淘汰赛联盟 <ArrowRight size={17} />
        </button>
      )}
    </section>
  );
}

function Countdown({ time, zone }: { time: string; zone?: string }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const tick = setInterval(() => {
      if (!document.hidden) setNow(Date.now());
    }, 1000);
    return () => clearInterval(tick);
  }, []);
  let start: number;
  try {
    const naive = Date.parse(time + 'Z');
    const offset =
      new Intl.DateTimeFormat('en', { timeZone: zone || 'Asia/Shanghai', timeZoneName: 'longOffset' })
        .formatToParts(naive)
        .find((p) => p.type === 'timeZoneName')
        ?.value.slice(3) || '+00:00';
    start = /Z$|[+-]\d\d:\d\d$/.test(time) ? Date.parse(time) : Date.parse(time + offset);
  } catch {
    return null;
  }
  const left = Math.ceil((start - now) / 1000);
  if (!(left > 0 && left < 86400)) return null;
  return (
    <time dateTime={time}>
      距开赛{' '}
      {[Math.floor(left / 3600), Math.floor(left / 60) % 60, left % 60]
        .map((n) => String(n).padStart(2, '0'))
        .join(':')}
    </time>
  );
}

function fieldTeams(feed: Feed) {
  const map = new Map<number, Team>();
  for (const t of feed.ranks ?? []) map.set(t.id, t);
  for (const m of feed.all ?? [])
    for (const id of [...m.red, ...m.blue]) if (!map.has(id)) map.set(id, { id });
  for (const m of feed.practice?.matches ?? [])
    for (const id of [...m.red, ...m.blue]) if (!map.has(id)) map.set(id, { id });
  for (const t of feed.teams ?? []) map.set(t.id, t);
  return [...map.values()].sort((a, b) => a.id - b.id);
}
function Ratings({
  feed,
  teams,
  ranks,
  ratings,
  pick,
  pinned,
  toggle,
  selected,
  highlights,
  scout,
  simulate,
  scoutRows,
  filter,
  setFilter,
}: {
  feed: Feed;
  teams: Map<number, Team>;
  ranks: Map<number, Rank>;
  ratings: Map<number, Rating>;
  pick: Pick;
  pinned: number[];
  toggle: Pick;
  selected: number;
  highlights: ReadonlySet<number>;
  scout: (t: Target) => void;
  simulate: (match: Match) => void;
  scoutRows?: ReturnType<typeof useScouting>['rows'];
  filter: string;
  setFilter: (text: string) => void;
}) {
  const [selectedSort, order] = useState(ranks.size ? 'official' : 'model');
  const [expanded, expand] = useState<number>();
  const hasResults = hasQualificationResults(feed);
  const showPrediction =
    feed.phase !== 'finished' && (!hasResults || feed.all?.some((match) => match.qual && !match.score));
  const sort = selectedSort === 'model' && !showPrediction ? 'official' : selectedSort;
  const metrics = useMemo(() => new Map(feed.metrics?.map((row) => [row.id, row])), [feed.metrics]);
  const worldRanks = useMemo(
    () => new Map(feed.worldRankings?.map((row) => [row.id, row])),
    [feed.worldRankings],
  );
  const predictionLabel = hasResults ? '模型预估名次' : '赛前预测名次';
  const rows = [...teams.values()].filter((t) =>
    [t.id, t.name].some((v) =>
      String(v ?? '')
        .toLowerCase()
        .includes(filter.trim().toLowerCase().replace(/^#/, '')),
    ),
  );
  rows.sort((a, b) => {
    const official = (ranks.get(a.id)?.rank ?? Infinity) - (ranks.get(b.id)?.rank ?? Infinity);
    let order;
    switch (sort) {
      case 'official':
        order = official;
        break;
      case 'world':
        order =
          (worldRanks.get(a.id)?.total.rank ?? Infinity) - (worldRanks.get(b.id)?.total.rank ?? Infinity);
        break;
      case 'rp':
        order =
          (ranks.get(b.id)?.averageRP ?? ratings.get(b.id)?.rankingPoints?.average ?? -Infinity) -
            (ranks.get(a.id)?.averageRP ?? ratings.get(a.id)?.rankingPoints?.average ?? -Infinity) ||
          official;
        break;
      case 'total-rp':
        order =
          (ranks.get(b.id)?.totalRP ?? ratings.get(b.id)?.rankingPoints?.total ?? -Infinity) -
            (ranks.get(a.id)?.totalRP ?? ratings.get(a.id)?.rankingPoints?.total ?? -Infinity) || official;
        break;
      case 'opr':
        order = (metrics.get(b.id)?.opr ?? -Infinity) - (metrics.get(a.id)?.opr ?? -Infinity);
        break;
      default:
        order =
          (ratings.get(a.id)?.rank ?? Infinity) - (ratings.get(b.id)?.rank ?? Infinity) ||
          (ratings.get(b.id)?.games ?? 0) - (ratings.get(a.id)?.games ?? 0);
    }
    return order || a.id - b.id;
  });
  return (
    <section className="race-view standings-panel" aria-label="资格赛排名与 RP">
      <StandingsControls
        query={filter}
        filter={setFilter}
        sort={sort}
        order={order}
        options={[
          ['official', '官方名次'],
          ...(showPrediction ? [['model', predictionLabel] as const] : []),
          ['rp', '场均 RP'],
          ['total-rp', '累计 RP'],
          ['opr', 'OPR'],
          ['world', '世界排名'],
        ]}
      >
        <StandingsHelp>
          <p>预计名次按完赛场均 RP 排列。预估结合已取得的 RP、剩余对阵的胜平负概率和奖励 RP。</p>
          <p>奖励样本不足时，按赛程和实力估计名次。</p>
        </StandingsHelp>
      </StandingsControls>
      {pinned.length > 0 && (
        <details className="standings-compare">
          <summary>
            队伍对比 <b>{pinned.length}</b>
            <ChevronDown size={16} aria-hidden />
          </summary>
          <Compare
            ids={pinned}
            teams={teams}
            feed={feed}
            ranks={ranks}
            ratings={ratings}
            toggle={toggle}
            pick={pick}
          />
        </details>
      )}
      <div className="race-ranking" role="table" aria-label="资格赛名次与 RP" data-sort={sort}>
        <div role="row" className="race-ranking-head">
          <span role="columnheader">队伍</span>
          <span
            role="columnheader"
            aria-sort={['official', 'model'].includes(sort) ? 'ascending' : undefined}
          >
            名次
          </span>
          <span role="columnheader" aria-sort={sort === 'world' ? 'ascending' : undefined}>
            世界排名
          </span>
          <span role="columnheader" aria-sort={['rp', 'total-rp'].includes(sort) ? 'descending' : undefined}>
            场均 RP
          </span>
          <span role="columnheader">胜–负–平</span>
          <span role="columnheader" aria-sort={sort === 'opr' ? 'descending' : undefined}>
            OPR
          </span>
          <span role="columnheader">对比</span>
        </div>
        {rows.map((t) => {
          const r = ratings.get(t.id);
          const rank = ranks.get(t.id);
          const official = rank?.rank;
          const predicted = showPrediction ? r?.rank : null;
          const world = worldRanks.get(t.id);
          return (
            <Fragment key={t.id}>
              <div
                role="row"
                className="race-ranking-row"
                data-home-team={highlights.has(t.id) || undefined}
                data-current-team={t.id === selected || undefined}
              >
                <span role="cell">
                  <StandingsTeam
                    id={t.id}
                    name={t.name}
                    expanded={expanded === t.id}
                    controls={'rank-team-' + t.id}
                    toggle={() => expand(expanded === t.id ? undefined : t.id)}
                  />
                </span>
                <span
                  role="cell"
                  className="race-rank-cell race-rank-official"
                  data-leading={official === 1 || undefined}
                >
                  <span className="race-mobile-label">名次</span>
                  {official == null ? (
                    <span>待公布</span>
                  ) : (
                    <b>
                      {official}
                      <span className="race-rank-unit"> 名</span>
                    </b>
                  )}
                  {predicted != null && <small className="race-rank-estimate">预计 {predicted}</small>}
                </span>
                <span role="cell" className="race-rank-world">
                  <span className="race-mobile-label">世界排名</span>
                  {world ? <b>#{number(world.total.rank)}</b> : '—'}
                </span>
                <span role="cell" className="race-rp-cell">
                  <span className="race-mobile-label">场均 RP</span>
                  <RankPoints rank={rank} />
                  {showPrediction && r?.rankingPoints?.estimated && (
                    <div className="standings-rp-forecast">
                      <small>
                        预计 <strong>{r.rankingPoints.average.toFixed(2)}</strong>
                      </small>
                      <small>累计 {r.rankingPoints.total.toFixed(1)}</small>
                    </div>
                  )}
                </span>
                <span role="cell" className="race-wlt-cell">
                  <span className="race-mobile-label">胜–负–平</span>
                  {rank ? (
                    <b>
                      {rank.wins}–{rank.losses}–{rank.ties}
                    </b>
                  ) : (
                    '—'
                  )}
                  {rank?.played != null && <small>{rank.played} 场已打</small>}
                </span>
                <span role="cell" className="race-index-cell">
                  <span className="race-mobile-label">OPR</span>
                  <b>{number(metrics.get(t.id)?.opr)}</b>
                  {r?.index != null && <small>指数 {number(r.index)}</small>}
                </span>
                <span role="cell" className="race-ranking-actions">
                  <button
                    aria-pressed={pinned.includes(t.id)}
                    disabled={pinned.length >= 3 && !pinned.includes(t.id)}
                    aria-label={pinned.includes(t.id) ? '移出对比 ' + t.id : '加入对比 ' + t.id}
                    onClick={() => toggle(t.id)}
                  >
                    {pinned.includes(t.id) ? <Check size={18} aria-hidden /> : <Plus size={18} aria-hidden />}
                  </button>
                </span>
              </div>
              {expanded === t.id && (
                <div role="row" className="race-qualification-row">
                  <div role="cell" aria-colspan={7} id={'rank-team-' + t.id}>
                    <Dossier
                      team={t}
                      feed={feed}
                      rank={rank}
                      rating={r}
                      ratings={ratings}
                      pick={pick}
                      scout={scout}
                      scoutRows={scoutRows?.filter((row) => row.team === t.id)}
                      simulate={simulate}
                      openProfile={() => pick(t.id)}
                    />
                  </div>
                </div>
              )}
            </Fragment>
          );
        })}
      </div>
      {rows.length === 0 && <p>没有匹配的队伍。</p>}
    </section>
  );
}

function PlayoffPathBranch({ node, next }: { node: PlayoffPathNode; next?: boolean }) {
  if ('place' in node) {
    return (
      <strong className="race-path-place">
        {['冠军', '亚军', '季军', '第 4 名'][node.place - 1] ?? `并列第 ${node.place} 名`}
      </strong>
    );
  }
  const opponents = [...node.opponents].sort((a, b) => a - b);
  return (
    <>
      <div className="race-path-match">
        <strong>
          {next && '下一场 '}M{node.match}
        </strong>
        <span>
          {opponents.length === 1 ? `对 ${opponents[0]} 号联盟` : `可能对 ${opponents.join('、')} 号联盟`}
        </span>
      </div>
      <ul className="race-path-branches">
        {node.win && (
          <li data-result="win">
            <span>赢</span>
            <PlayoffPathBranch node={node.win} />
          </li>
        )}
        {node.loss && (
          <li data-result="loss">
            <span>输</span>
            <PlayoffPathBranch node={node.loss} />
          </li>
        )}
      </ul>
    </>
  );
}

function PlayoffAlliances({
  feed,
  teams,
  selected,
  pick,
  openSchedule,
  highlights,
}: {
  feed: Feed;
  teams: Map<number, Team>;
  selected: number;
  pick: Pick;
  openSchedule: () => void;
  highlights: ReadonlySet<number>;
}) {
  const alliances = [...(feed.alliances ?? [])].sort((a, b) => a.seed - b.seed);
  const path = feed.playoffPath;
  const playoffMatches = (feed.all ?? []).filter((match) => !match.qual);
  const selections = feed.eventExtras?.selections ?? [];
  const selectionLabels: Record<string, string> = {
    CAPTAIN: '成为队长',
    ACCEPT: '接受邀请',
    DECLINE: '谢绝邀请',
    REMOVE: '移出联盟',
  };
  return (
    <section className="race-view race-alliance-view">
      <div className="race-section-title">
        <h2>淘汰赛联盟</h2>
        <button onClick={openSchedule}>
          查看淘汰赛对阵 <ArrowRight size={17} />
        </button>
      </div>
      {path && (
        <section className="race-playoff-path" aria-labelledby="race-playoff-path-title">
          <header>
            <h3 id="race-playoff-path-title">8347 淘汰赛路径</h3>
            <span>
              {path.seed} 号联盟 {'place' in path.next && '· 已完赛'}
            </span>
          </header>
          <PlayoffPathBranch node={path.next} next />
        </section>
      )}
      {alliances.length === 0 ? (
        <p className="race-empty">{feed.unavailable ? '正在同步赛事。' : 'FIRST 尚未公布淘汰赛联盟。'}</p>
      ) : (
        <div className="race-alliance-grid">
          {alliances.map((alliance) => {
            const games = playoffMatches.flatMap((match) => {
              const side = match.red.some((id) => alliance.teams.includes(id))
                ? 0
                : match.blue.some((id) => alliance.teams.includes(id))
                  ? 1
                  : null;
              if (side === null || (!match.score && !match.started)) return [];
              const score = match.score && [match.score[side], match.score[1 - side]];
              const outcome =
                score &&
                (match.outcomes?.includes(1) ? match.outcomes[side] : Math.sign(score[0] - score[1]));
              return [{ label: match.label, score, outcome }];
            });
            const last = games.at(-1);
            const wins = games.filter(({ outcome }) => outcome === 1).length;
            const losses = games.filter(({ outcome }) => outcome === -1).length;
            return (
              <article
                key={alliance.seed}
                data-leading={alliance.seed === 1 || undefined}
                data-home-team={alliance.teams.some((id) => highlights.has(id)) || undefined}
                data-current-team={alliance.teams.includes(selected) || undefined}
              >
                <h3>
                  <strong>{alliance.seed}</strong> 号种子
                  {alliance.name && ' · ' + alliance.name}
                </h3>
                <ul>
                  {alliance.teams.map((id, index) => (
                    <li key={id}>
                      <button
                        onClick={() => pick(id)}
                        data-captain={index === 0 || undefined}
                        data-home-team={highlights.has(id) || undefined}
                        data-current-team={id === selected || undefined}
                      >
                        <span>{index === 0 ? '队长' : id === alliance.backup ? '替补' : '队员'}</span>
                        <b>#{id}</b>
                        <span>{teams.get(id)?.name}</span>
                        <ArrowUpRight size={16} aria-hidden />
                      </button>
                    </li>
                  ))}
                </ul>
                <p className="race-alliance-form">
                  {last?.score
                    ? `${wins} 胜 ${losses} 负 · 最近 ${last.score.join(':')}`
                    : last
                      ? `${wins} 胜 ${losses} 负 · 正在比赛`
                      : '暂无淘汰赛赛果'}
                </p>
              </article>
            );
          })}
        </div>
      )}
      {selections.length > 0 && (
        <details className="race-selection-history">
          <summary>联盟选择过程</summary>
          <ol>
            {selections.map((entry, index) => (
              <li key={index}>
                <button onClick={() => pick(entry.team)}>
                  #{entry.team} {teams.get(entry.team)?.name}
                </button>
                <span>{selectionLabels[entry.result] ?? entry.result}</span>
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}
function Season({
  feed,
  pick,
  changeEvent,
}: {
  feed: Feed;
  pick: Pick;
  changeEvent: (code: string) => void;
}) {
  const history = useFirst<Profile>('season=' + feed.season + '&history=8347', 30000);
  return (
    <section className="race-view">
      <h2>8347 赛季记录</h2>
      <div className="race-season-routes">
        {feed.events.map((event) => (
          <button key={event.code} onClick={() => changeEvent(event.code)}>
            <time>{event.start}</time>
            <b>{event.name}</b>
            <ArrowRight size={18} />
          </button>
        ))}
      </div>
      <TeamProgress seasons={history.data?.progress} />
      <Past profile={history.data} error={history.error} pick={pick} />
    </section>
  );
}

function Race({
  feed,
  query,
  update,
  failed,
  retry,
}: {
  feed: Feed;
  query: URLSearchParams;
  update: Update;
  failed?: boolean;
  retry: () => void;
}) {
  const requested =
    query.get('view') ?? (query.has('team') || query.has('id') || query.has('q') ? 'teams' : 'schedule');
  const mode =
    [...racePages, ...raceTools].some(([key]) => key === requested) ||
    requested === 'analytics' ||
    requested === 'season'
      ? requested
      : 'schedule';
  const event = feed.event!;
  const siteTeams = useMemo(() => fieldTeams(feed), [feed]);
  const teamMap = useMemo(() => new Map(siteTeams.map((t) => [t.id, t])), [siteTeams]);
  const officialReady = !!hasQualificationResults(feed);
  const ranks = useMemo(
    () => new Map(officialReady ? feed.ranks?.map((r) => [r.id, r]) : undefined),
    [feed.ranks, officialReady],
  );
  const houseRank = officialReady ? feed.ranking : undefined;
  const houseAdvancement = feed.advancementForecast?.rows.find((row) => row.id === 8347);
  const ratings = useMemo(() => new Map(feed.ratings?.map((r) => [r.id, r])), [feed.ratings]);
  const scope = query.has('team') ? 'world' : 'site';
  const q = query.get(scope === 'world' ? 'team' : 'q') ?? '';
  const [offset, page] = useState(0);
  const schedule =
    query.get('matches') === 'ours'
      ? 'ours'
      : (matchScopes.find(([key]) => key === query.get('matches'))?.[0] ?? 'all');
  const [big, expand] = useState(false);
  const [followed, follow] = useState(savedHighlights);
  const highlights = useMemo(() => new Set(followed), [followed]);
  function saveHighlights(ids: number[]) {
    follow(ids);
    try {
      localStorage.setItem(highlightKey, JSON.stringify(ids));
    } catch {
      // The in-memory selection remains active.
    }
  }
  const screenButton = useRef<HTMLButtonElement>(null);
  const [alerts, notify] = useState(false);
  const [notice, setNotice] = useState('');
  const [target, prepare] = useState<Target>();
  const drafts = useRef<ScoutDrafts>(new Map());
  const [detailTarget, focusAfter] = useState(0);
  const focusRequest = useRef(0);
  const jumpToScout = useRef(false);
  const jumpToSimulation = useRef(false);
  const [pinned, setPinned] = useState<number[]>([]);
  const [rankFilter, filterRanks] = useState('');
  const [copy, setCopy] = useState<{ id: number; text: string }>();
  const detail = useRef<HTMLElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const scout = useScouting(feed, mode === 'scout' || mode === 'teams' || mode === 'ratings');
  const directory = useFirst<Directory>(
    mode === 'teams' && scope === 'world'
      ? 'season=' + feed.season + '&search=' + encodeURIComponent(q) + '&offset=' + offset
      : null,
    30000,
    140,
  );
  const mine = feed.matches ?? [];
  const next = feed.phase === 'finished' ? undefined : mine.find((m) => !m.score);
  const featured = next ?? mine.at(-1);
  const houseRating = ratings.get(8347);
  const panes =
    scope === 'world'
      ? (directory.data?.teams ?? [])
      : siteTeams.filter((t) =>
          [t.id, t.name, t.school, t.location, t.robot].some((v) =>
            String(v ?? '')
              .toLowerCase()
              .includes(q.toLowerCase().trim()),
          ),
        );
  const id = Number(
    query.get('id') ?? (!query.has('view') && /^\d+$/.test(q) && scope === 'world' ? q : '0'),
  );
  const selectedLocal = panes.find((t) => t.id === id) ?? teamMap.get(id);
  const direct = id > 0 && !selectedLocal;
  const directProfile = useFirst<Profile>(
    mode === 'teams' && direct ? 'season=' + feed.season + '&history=' + id : null,
    30000,
  );
  const selected =
    selectedLocal ??
    (direct
      ? (directProfile.data?.team ?? (directProfile.data?.data?.length ? { id } : undefined))
      : undefined) ??
    (!id && scope === 'site' && !q ? (teamMap.get(8347) ?? panes[0]) : undefined);
  const pos = panes.findIndex((t) => t.id === selected?.id);
  const signature = JSON.stringify([mine.map((m) => [m.key, m.time, m.score]), houseRank?.rank]);
  const previous = useRef(signature);
  useEffect(() => {
    if (failed || feed.stale || feed.unavailable) return;
    if (alerts && previous.current !== signature) {
      const label = event.name + ' · 8347 赛程、比分或排名已更新';
      setNotice(label);
      if ('Notification' in window && Notification.permission === 'granted') {
        try {
          new Notification(label);
        } catch {
          /* In-page notice stays available. */
        }
      }
    }
    previous.current = signature;
  }, [signature, alerts, event.name, failed, feed.stale, feed.unavailable]);
  useEffect(() => {
    if (!big) return;
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        expand(false);
        screenButton.current?.focus();
      }
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [big]);
  useEffect(() => {
    if (focusRequest.current === detailTarget || !selected || mode !== 'teams') return;
    focusRequest.current = detailTarget;
    detail.current?.focus({ preventScroll: true });
    const rect = detail.current?.getBoundingClientRect();
    if (rect && (rect.top < 75 || rect.top > innerHeight - 180))
      detail.current?.scrollIntoView({ block: 'start' });
  }, [detailTarget, selected?.id, mode]);
  useEffect(() => {
    if (mode !== 'scout' || !jumpToScout.current) return;
    jumpToScout.current = false;
    document.getElementById('race-work')?.scrollIntoView({ block: 'start' });
  }, [mode]);
  useEffect(() => {
    if (mode !== 'simulate' || !jumpToSimulation.current) return;
    jumpToSimulation.current = false;
    const simulator = document.getElementById('race-simulation');
    simulator?.focus({ preventScroll: true });
    simulator?.scrollIntoView({ block: 'start' });
  }, [mode]);
  function choose(id: number, focus = true) {
    update({
      view: 'teams',
      id: String(id),
      ...(teamMap.has(id)
        ? mode !== 'teams'
          ? { team: null, q: null }
          : {}
        : { team: scope === 'world' && panes.some((t) => t.id === id) ? q : String(id) }),
    });
    expand(false);
    if (focus) focusAfter((n) => n + 1);
  }
  function scoutMatch(t: Target) {
    prepare(t);
    jumpToScout.current = true;
    update({ view: 'scout' });
    expand(false);
  }
  function simulateMatch(match: Match) {
    jumpToSimulation.current = true;
    update({ view: 'simulate', lineup: [...match.red, ...match.blue].join(',') });
    expand(false);
  }
  function compare(id: number) {
    setPinned((list) =>
      list.includes(id) ? list.filter((n) => n !== id) : list.length < 3 ? [...list, id] : list,
    );
  }
  function setScheduleScope(scope: MatchScope) {
    update({ matches: scope === 'all' ? null : scope }, true);
  }
  function openView(view: string) {
    if (view === mode && query.get('view') === mode) return;
    update({ view, practiceDraft: null });
  }
  const standings = mode === 'ratings' || mode === 'analytics';
  const standingsView =
    mode === 'analytics' ? 'opr' : query.get('board') === 'advancement' ? 'advancement' : 'qualification';
  const followControl =
    big || ['schedule', 'practice', 'alliances'].includes(mode) ? (
      <FollowTeams teams={teamMap} selected={followed} change={saveHighlights} />
    ) : null;
  return (
    <div
      data-race-page={mode}
      data-standings={standings || undefined}
      className={
        'race-system' +
        (big ? ' race-display' : '') +
        (mode === 'scout' || mode === 'practice' ? ' race-scout-mode' : '')
      }
    >
      <header className="race-mast">
        <div className="race-mast-inner">
          <div className="race-mast-copy">
            <div className="race-event-date">
              <span data-phase={feed.phase}>{phaseLabel[feed.phase]}</span>
              <span className="race-event-period">
                <time dateTime={event.start}>{event.start}</time>
                {event.end && event.end !== event.start && (
                  <>
                    {' '}
                    – <time dateTime={event.end}>{event.end}</time>
                  </>
                )}
              </span>
            </div>
            <h1>{event.name}</h1>
            {!standings && (
              <div className="race-event-venue">
                {(event.venue || event.city) && <span>{event.venue ?? event.city}</span>}
                {event.fields && <span>{event.fields} 个场地</span>}
                {event.address && <span>{event.address}</span>}
                {event.website && (
                  <a href={event.website} target="_blank" rel="noreferrer">
                    赛事网站 ↗
                  </a>
                )}
              </div>
            )}
            <div className="race-mast-actions">
              {(big || mode === 'schedule') && event.stream && (
                <a href={event.stream} target="_blank" rel="noreferrer">
                  直播 <ArrowUpRight size={16} />
                </a>
              )}
              {(big || mode === 'schedule') && (
                <>
                  <button ref={screenButton} onClick={() => expand(!big)} aria-pressed={big}>
                    <Maximize size={16} /> {big ? '退出大屏' : '大屏'}
                  </button>
                  <button
                    aria-pressed={alerts}
                    onClick={async () => {
                      const value = !alerts;
                      notify(value);
                      setNotice('');
                      if (value && 'Notification' in window && Notification.permission === 'default') {
                        try {
                          await Notification.requestPermission();
                        } catch {
                          /* In-page notice stays available. */
                        }
                      }
                    }}
                  >
                    <Bell size={16} />
                    {alerts ? '提醒已开启' : '比赛提醒'}
                  </button>
                </>
              )}
              <span className="race-sync-stamp">
                <Clock size={15} aria-hidden />
                {feed.updated
                  ? (failed || feed.stale ? '上次同步 ' : 'FIRST 同步 ') + fmt.format(feed.updated)
                  : '等待同步'}
              </span>
            </div>
          </div>
          {(big || mode === 'schedule') && (featured || houseRank || houseRating?.rank != null) && (
            <div className="race-mast-focus">
              {featured &&
                (big ? (
                  <>
                    <header>
                      <b>{next ? '8347 下一场' : '8347 最近一场'}</b>
                      {next?.time && !next.started && <Countdown time={next.time} zone={event.zone} />}
                    </header>
                    <Fixture match={featured} pick={choose} ratings={ratings} highlights={highlights} />
                  </>
                ) : (
                  <button
                    className="race-featured-match"
                    onClick={() => {
                      update({ view: 'schedule', matches: 'ours' });
                      document.getElementById('race-work')?.scrollIntoView({ block: 'start' });
                    }}
                  >
                    <span>{next ? '8347 下一场' : '8347 最近一场'}</span>
                    <strong>{featured.label}</strong>
                    <span className="race-featured-score">
                      {featured.score?.join(' : ') ??
                        (featured.time
                          ? featured.time.slice(5, 10) + ' ' + labelTime(featured.time)
                          : '时间待定')}
                    </span>
                    <ArrowRight size={16} aria-hidden />
                  </button>
                ))}
              {(houseRank || houseRating?.rank != null) && (
                <RankPair
                  rank={houseRank}
                  rating={houseRating}
                  beforeResults={!officialReady}
                  compact={!big}
                />
              )}
              {!big && teamMap.has(8347) && (
                <button className="race-mast-team" onClick={() => choose(8347)}>
                  {houseAdvancement?.rank != null && !feed.advancement?.entries.length
                    ? `8347 国赛资格预计第 ${houseAdvancement.rank} 名`
                    : '查看 8347 完整战绩'}{' '}
                  <ArrowRight size={16} aria-hidden />
                </button>
              )}
            </div>
          )}
        </div>
      </header>
      <div className="race-frame">
        {(failed || feed.stale) && (
          <div className="race-notice race-schedule-state" role="status">
            <p>{failed ? '读取失败，正在显示上次成功读取的赛事数据。' : 'FIRST 快照可能过期。'}</p>
            <button onClick={retry}>重新读取</button>
          </div>
        )}
        {notice && (
          <p className="race-notice" role="status">
            {notice}
          </p>
        )}
        {big ? (
          <>
            {followControl}
            <Schedule
              feed={feed}
              scope={schedule}
              setScope={setScheduleScope}
              pick={choose}
              ratings={ratings}
              highlights={highlights}
              retry={retry}
            />
          </>
        ) : (
          <div className="race-work" id="race-work">
            <RaceNavigation mode={mode} open={openView} />
            <div className="race-workspace" data-view={mode}>
              {followControl && <div className="race-workbar">{followControl}</div>}
              {standings && (
                <div className="standings-bar">
                  <nav className="standings-views" aria-label="排名视图">
                    <button
                      type="button"
                      aria-current={standingsView === 'qualification' ? 'page' : undefined}
                      onClick={() => update({ view: 'ratings', board: null })}
                    >
                      <Flag size={17} aria-hidden />
                      资格赛
                    </button>
                    <button
                      type="button"
                      aria-current={standingsView === 'advancement' ? 'page' : undefined}
                      onClick={() => update({ view: 'ratings', board: 'advancement' })}
                    >
                      <Trophy size={17} aria-hidden />
                      晋级积分
                    </button>
                    <button
                      type="button"
                      aria-current={standingsView === 'opr' ? 'page' : undefined}
                      onClick={() => update({ view: 'analytics', board: null })}
                    >
                      <BarChart3 size={17} aria-hidden />
                      OPR
                    </button>
                  </nav>
                  <FollowTeams compact teams={teamMap} selected={followed} change={saveHighlights} />
                </div>
              )}
              {mode === 'analytics' && (
                <Analytics
                  feed={feed}
                  teams={teamMap}
                  followed={highlights}
                  pick={choose}
                  query={rankFilter}
                  filter={filterRanks}
                />
              )}
              {mode === 'teams' && (
                <section className="race-team-grid" aria-label="队伍查询">
                  <aside className="race-browser">
                    <div className="race-scope" aria-label="查找范围">
                      <button
                        aria-pressed={scope === 'site'}
                        onClick={() => {
                          page(0);
                          update({ id: null, team: null, q: null }, true);
                        }}
                      >
                        本站参赛队
                      </button>
                      <button
                        aria-pressed={scope === 'world'}
                        onClick={() => {
                          page(0);
                          update({ id: null, team: '', q: null }, true);
                        }}
                      >
                        全球队伍
                      </button>
                    </div>
                    <form
                      className="race-search"
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (panes[0]) choose(panes[0].id);
                      }}
                    >
                      <Search size={20} aria-hidden />
                      <input
                        type="search"
                        aria-label="查找队伍"
                        placeholder="队号、队名、学校、城市"
                        ref={search}
                        maxLength={80}
                        value={q}
                        onChange={(e) => {
                          page(0);
                          update({ [scope === 'world' ? 'team' : 'q']: e.target.value }, true);
                        }}
                      />
                    </form>
                    <div className="race-count" role="status">
                      {scope === 'world'
                        ? directory.data
                          ? number(directory.data.count) +
                            ' 支匹配' +
                            (directory.data.busy ? ' · 目录同步中' : '')
                          : directory.error
                            ? '目录暂不可用'
                            : '读取全球目录…'
                        : panes.length + ' 支队伍'}
                    </div>
                    <div className="race-team-list" key={scope + ':' + offset}>
                      {panes.map((t) => (
                        <button key={t.id} aria-pressed={selected?.id === t.id} onClick={() => choose(t.id)}>
                          <b>{t.id}</b>
                          <span>{t.name || 'FTC ' + t.id}</span>
                          {ranks.has(t.id) && <span aria-label="官方名次">#{ranks.get(t.id)!.rank}</span>}
                        </button>
                      ))}
                    </div>
                    {scope === 'world' && (directory.data?.count ?? 0) > 50 && (
                      <div className="race-pager">
                        <button disabled={!offset} onClick={() => page(offset - 50)} aria-label="上一页">
                          <ChevronLeft />
                        </button>
                        <span>
                          {1 + offset / 50} / {Math.ceil(directory.data!.count / 50)}
                        </span>
                        <button
                          disabled={offset + 50 >= directory.data!.count}
                          onClick={() => page(offset + 50)}
                          aria-label="下一页"
                        >
                          <ChevronRight />
                        </button>
                      </div>
                    )}
                  </aside>
                  <article className="race-detail" tabIndex={-1} ref={detail}>
                    {selected ? (
                      <>
                        <div className="race-profile-nav">
                          <button
                            onClick={() => {
                              search.current?.focus();
                              search.current?.scrollIntoView({ block: 'nearest' });
                            }}
                          >
                            <ArrowLeft size={17} /> 队伍查找
                          </button>
                          <div>
                            {pos >= 0 && panes.length > 1 && (
                              <>
                                <button
                                  aria-label="上一队"
                                  disabled={pos === 0}
                                  onClick={() => choose(panes[pos - 1].id, false)}
                                >
                                  <ChevronLeft size={20} />
                                </button>
                                <button
                                  aria-label="下一队"
                                  disabled={pos === panes.length - 1}
                                  onClick={() => choose(panes[pos + 1].id, false)}
                                >
                                  <ChevronRight size={20} />
                                </button>
                              </>
                            )}
                            <button
                              onClick={async () => {
                                const url = new URL(location.href);
                                url.searchParams.set('id', String(selected.id));
                                url.searchParams.set('event', event.code);
                                url.searchParams.set('season', String(feed.season));
                                url.hash = '';
                                try {
                                  await navigator.clipboard.writeText(url.href);
                                  setCopy({ id: selected.id, text: '已复制' });
                                } catch {
                                  setCopy({ id: selected.id, text: '请复制地址栏' });
                                }
                              }}
                            >
                              {copy?.id === selected.id ? copy.text : '分享'}
                            </button>
                          </div>
                        </div>
                        <Dossier
                          key={selected.id}
                          team={selected}
                          feed={feed}
                          rank={ranks.get(selected.id)}
                          rating={ratings.get(selected.id)}
                          ratings={ratings}
                          pick={choose}
                          pin={
                            teamMap.has(selected.id) && (pinned.length < 3 || pinned.includes(selected.id))
                              ? () => compare(selected.id)
                              : undefined
                          }
                          pinned={pinned.includes(selected.id)}
                          scout={teamMap.has(selected.id) ? scoutMatch : undefined}
                          simulate={simulateMatch}
                          scoutRows={scout.rows?.filter((r) => r.team === selected.id)}
                          comparison={
                            pinned.length > 0 && (
                              <Compare
                                ids={pinned}
                                teams={teamMap}
                                feed={feed}
                                ranks={ranks}
                                ratings={ratings}
                                toggle={compare}
                                pick={choose}
                              />
                            )
                          }
                        />
                      </>
                    ) : (
                      <p className="race-empty">
                        {directProfile.error === 404
                          ? '暂未收录该队伍。'
                          : direct && !directProfile.data
                            ? '读取队伍资料…'
                            : panes.length
                              ? '选择一支队伍查看资料。'
                              : '没有匹配的队伍。'}
                      </p>
                    )}
                  </article>
                </section>
              )}
              {mode === 'schedule' && (
                <>
                  <nav className="race-section-links race-schedule-links" aria-label="赛程页内导航">
                    <a href="#race-schedule">对阵表</a>
                    <a href="#race-event-results">奖项与晋级</a>
                  </nav>
                  <div className="race-event-board">
                    <Schedule
                      feed={feed}
                      scope={schedule}
                      setScope={setScheduleScope}
                      pick={choose}
                      ratings={ratings}
                      highlights={highlights}
                      scout={scoutMatch}
                      simulate={simulateMatch}
                      openAlliances={() => update({ view: 'alliances' })}
                      fallback={() => update({ view: 'teams', team: null, q: null })}
                      retry={retry}
                    />
                    <EventResults
                      feed={feed}
                      teams={teamMap}
                      pick={choose}
                      openPoints={() => {
                        update({ view: 'ratings', board: 'advancement' });
                        document.getElementById('race-work')?.scrollIntoView({ block: 'start' });
                      }}
                    />
                  </div>
                </>
              )}
              {mode === 'simulate' && (
                <MatchSimulation
                  teams={siteTeams}
                  ratings={ratings}
                  lineup={query.get('lineup')}
                  choose={(lineup) =>
                    update({ lineup: lineup.some(Boolean) ? lineup.join(',') : null }, true)
                  }
                  practice={(lineup) =>
                    update({ view: 'practice', lineup: lineup.join(','), practiceDraft: '1' })
                  }
                />
              )}
              {mode === 'practice' && (
                <Practice
                  season={feed.season}
                  event={event}
                  teams={teamMap}
                  ratings={ratings}
                  initialLineup={query.has('practiceDraft') ? query.get('lineup') : null}
                  official={feed.practice}
                  qualificationRanks={ranks}
                  highlights={highlights}
                  refresh={retry}
                />
              )}
              {mode === 'ratings' && standingsView === 'advancement' && (
                <AdvancementPointsBoard
                  feed={feed}
                  teams={teamMap}
                  pick={choose}
                  followed={highlights}
                  query={rankFilter}
                  filter={filterRanks}
                />
              )}
              {mode === 'ratings' && standingsView === 'qualification' && (
                <Ratings
                  feed={feed}
                  teams={teamMap}
                  ranks={ranks}
                  ratings={ratings}
                  pick={choose}
                  pinned={pinned}
                  toggle={compare}
                  selected={id}
                  highlights={highlights}
                  scout={scoutMatch}
                  simulate={simulateMatch}
                  scoutRows={scout.rows}
                  filter={rankFilter}
                  setFilter={filterRanks}
                />
              )}
              {mode === 'alliances' && (
                <PlayoffAlliances
                  feed={feed}
                  teams={teamMap}
                  selected={id}
                  pick={choose}
                  openSchedule={() => update({ view: 'schedule', matches: 'playoff' })}
                  highlights={highlights}
                />
              )}
              {mode === 'scout' && (
                <Scouting
                  feed={feed}
                  teams={siteTeams}
                  state={scout}
                  target={target}
                  choose={prepare}
                  drafts={drafts.current}
                />
              )}
              {mode === 'season' && (
                <Season
                  feed={feed}
                  pick={choose}
                  changeEvent={(code) =>
                    update({ event: code, view: 'schedule', matches: null, id: null, team: null })
                  }
                />
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function MatchCenter() {
  const [search, setSearch] = useState(location.search);
  const query = new URLSearchParams(search);
  const event = query.get('event');
  const season = query.get('season');
  const previous = query.get('previous');
  const key = new URLSearchParams({
    full: '',
    ...(event ? { event } : {}),
    ...(season ? { season } : {}),
    ...(previous ? { previous } : {}),
  });
  const snapshot = useFirst<Feed>(key.toString(), (cached) => cached?.refreshMs ?? 30000, 0, true);
  const [lastCatalog, keepCatalog] = useState<Feed>();
  const feed = snapshot.data;
  useEffect(() => {
    if (feed?.available?.length) keepCatalog(feed);
  }, [feed]);
  useEffect(() => {
    const pop = () => setSearch(location.search);
    window.addEventListener('popstate', pop);
    return () => window.removeEventListener('popstate', pop);
  }, []);
  function update(changes: Record<string, string | null>, replace = false) {
    const url = new URL(location.href);
    for (const [name, value] of Object.entries(changes)) {
      if (value === null) url.searchParams.delete(name);
      else url.searchParams.set(name, value);
    }
    if (url.search === location.search) return;
    if (['view', 'event', 'season', 'id'].some((name) => name in changes)) url.hash = '';
    history[replace ? 'replaceState' : 'pushState'](history.state, '', url);
    setSearch(url.search);
  }
  const catalog = feed ?? lastCatalog;
  const year = season ?? (catalog ? String(catalog.season) : '');
  const events = catalog && String(catalog.season) === year ? catalog.events : [];
  const code = event ?? feed?.event?.code ?? '';
  const ready = !!feed?.event;
  const now = new Date();
  const practiceSeason = /^20\d\d$/.test(year)
    ? Number(year)
    : now.getFullYear() - Number(now.getMonth() < 8);
  return (
    <div className="race-system">
      <div className="race-toolbar race-frame">
        <span className="race-center-label">赛事中心</span>
        <div className="race-controls">
          {!!catalog?.available?.length && (
            <label>
              <span>赛季</span>
              <select
                aria-label="赛季"
                value={year}
                onChange={(e) =>
                  update({
                    season: e.target.value,
                    previous: null,
                    event: null,
                    id: null,
                    team: null,
                    q: null,
                    lineup: null,
                  })
                }
              >
                {catalog.available.map((y) => (
                  <option key={y} value={y}>
                    {y}–{y + 1}
                  </option>
                ))}
              </select>
            </label>
          )}
          {(events.length > 0 || code) && (
            <label>
              <span>赛事</span>
              <select
                aria-label="切换官方赛事"
                value={code}
                onChange={(e) =>
                  update({ event: e.target.value, id: null, team: null, q: null, lineup: null })
                }
                disabled={!events.length}
              >
                {!events.some((e) => e.code === code) && (
                  <option value={code} disabled>
                    {code || '选择赛事'}
                  </option>
                )}
                {events.map((e) => (
                  <option key={e.code} value={e.code}>
                    {e.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      </div>
      {ready ? (
        <Race
          key={feed.season + feed.event!.code}
          feed={feed}
          query={query}
          update={update}
          failed={!!snapshot.error}
          retry={snapshot.retry}
        />
      ) : query.get('view') === 'practice' && (feed || snapshot.error) ? (
        <div className="race-frame">
          <a className="race-text-link" href="/matches">
            返回赛事中心
          </a>
          <Practice key={practiceSeason} season={practiceSeason} teams={new Map()} ratings={new Map()} />
        </div>
      ) : (
        <section className="race-unavailable race-frame">
          <h1>{events.find((e) => e.code === code)?.name ?? '赛事中心'}</h1>
          <p role="status">
            {snapshot.error
              ? '暂时无法读取赛事快照。'
              : feed?.disabled
                ? 'FIRST 赛事数据尚未配置。'
                : !feed
                  ? '正在读取赛事…'
                  : feed.syncing
                    ? '后台正在同步赛事…'
                    : '8347 在该赛季暂无官方参赛记录。'}
          </p>
          {!!snapshot.error && <button onClick={snapshot.retry}>重试</button>}
          {(snapshot.error || feed?.disabled || (feed && !feed.syncing)) && (
            <a className="race-text-link" href="/matches?view=practice">
              练习赛分析 <ArrowRight size={18} aria-hidden />
            </a>
          )}
          {feed && !feed.disabled && !feed.syncing && !!catalog?.available?.length && (
            <a className="race-text-link" href="/matches?team=">
              搜索队伍 <ArrowRight size={18} aria-hidden />
            </a>
          )}
        </section>
      )}
    </div>
  );
}
