import { ArrowUpRight } from 'lucide-react';
import { useId, type ReactNode } from 'react';
import type { MatchForecast } from '../../../portal/first-match-model.mjs';
import { forecastMatch, isTwoVsTwo } from '../../../portal/first-match-model.mjs';
import {
  confidence,
  hasQualificationResults,
  labelTime,
  number,
  record,
  useFirst,
  type Feed,
  type Match,
  type Profile,
  type Rank,
  type Rating,
  type Team,
  type WorldRanking,
} from './raceData';
import { ScoutReadings, type ScoutRecord, type Target } from './raceScouting';
import { AdvancementStatus, stages, TeamProgress } from './raceProgress';
import { MatchOdds } from './raceSimulation';
import {
  advancementPointLabels,
  advancementStatuses,
  AllianceMetrics,
  NationalQualification,
  OfficialScoring,
} from './raceAnalytics';
import { ProjectedRankPoints, QualificationDetails, RankPoints } from './raceQualification';

export type Pick = (id: number) => void;
const us = 8347;
const worldFields = [
  ['total', '总分（无罚分）'],
  ['auto', '自动'],
  ['teleop', '手动'],
  ['endgame', '终局'],
] as const;
const worldDate = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

function WorldStanding({
  rank,
  season,
  team,
  id,
  failed,
}: {
  rank?: WorldRanking | null;
  season: number;
  team: number;
  id: string;
  failed: boolean;
}) {
  return (
    <section className="race-team-section race-world-standing" id={id}>
      <div className="race-section-title">
        <h3>赛季世界排名</h3>
        <a href={'https://ftcscout.org/teams/' + team + '#quick-stats'} target="_blank" rel="noreferrer">
          FTCScout <ArrowUpRight size={15} aria-hidden />
        </a>
      </div>
      {rank ? (
        <>
          <dl className="race-metric-grid">
            {worldFields.map(([key, label]) => (
              <div key={key}>
                <dt>{label}</dt>
                <dd>第 {number(rank[key].rank)} 名</dd>
                <span>最佳 OPR {number(Math.round(rank[key].value * 100) / 100)}</span>
              </div>
            ))}
          </dl>
          <p>
            {season}–{season + 1} 赛季 · {number(rank.count)} 支参排 ·{' '}
            <time dateTime={new Date(rank.updated).toISOString()}>
              同步于 {worldDate.format(rank.updated)}
            </time>
          </p>
        </>
      ) : (
        <p>
          {rank === null
            ? 'FTCScout 暂无该队本赛季排名。'
            : failed
              ? '暂时无法读取世界排名。'
              : '等待世界排名同步。'}
        </p>
      )}
    </section>
  );
}

export function RankPair({
  rank,
  rating,
  beforeResults,
  compact,
}: {
  rank?: Rank;
  rating?: Rating;
  beforeResults: boolean;
  compact?: boolean;
}) {
  return (
    <dl className="race-rank-pair">
      <div className="race-rank-official">
        <dt>官方资格赛名次</dt>
        <dd>{rank ? '第 ' + rank.rank + ' 名' : '待公布'}</dd>
        {rank && !compact && <span>{record(rank)}</span>}
      </div>
      <div className="race-rank-model">
        <dt>{beforeResults ? '赛前预测名次' : '模型预估名次'}</dt>
        <dd>{rating?.rank == null ? '样本不足' : '第 ' + rating.rank + ' 名'}</dd>
        {rating?.index != null && !compact && <span>实力指数 {rating.index}</span>}
      </div>
    </dl>
  );
}
export function Fixture({
  match: m,
  pick,
  scout,
  ratings,
  simulate,
  highlights,
  forecast,
}: {
  match: Match;
  pick: Pick;
  scout?: (t: Target) => void;
  ratings?: Map<number, Rating>;
  simulate?: (match: Match) => void;
  highlights?: ReadonlySet<number>;
  forecast?: MatchForecast | null;
}) {
  const highlighted = (id: number) => (highlights ? highlights.has(id) : id === us);
  const side = (ids: number[], i: number) => (
    <div className={'race-side ' + (i ? 'blue' : 'red')}>
      <div className="race-alliance">
        <span className="race-side-name">{i ? '蓝方' : '红方'}</span>
        {ids.length === 0 && <span>待定</span>}
        {ids.map((id, j) => (
          <button
            key={id + ':' + j}
            className={highlighted(id) ? 'is-us' : undefined}
            onClick={() => pick(id)}
            aria-label={'查看队伍 ' + id}
          >
            {id}
          </button>
        ))}
      </div>
      <strong>{m.score?.[i] ?? '—'}</strong>
    </div>
  );
  const ids = [...m.red, ...m.blue];
  const assigned = isTwoVsTwo(m.red, m.blue);
  const odds =
    forecast ??
    (!m.score && ratings && assigned && m.reliable !== false ? forecastMatch(m.red, m.blue, ratings) : null);
  const state = m.score ? 'scored' : m.started ? 'begun' : 'scheduled';
  return (
    <article
      className="race-fixture"
      data-match-state={state}
      data-home-team={ids.some(highlighted) || undefined}
    >
      <header>
        <b>{m.label}</b>
        <span className="race-match-status">
          {m.score ? '已出分' : m.started ? '已开赛 · 待出分' : labelTime(m.time)}
        </span>
        {m.video && (
          <a href={m.video} target="_blank" rel="noreferrer">
            录像 ↗
          </a>
        )}
      </header>
      <div className="race-field">
        {side(m.red, 0)}
        <span aria-hidden>:</span>
        {side(m.blue, 1)}
      </div>
      <OfficialScoring match={m} />
      {(odds || (assigned && simulate && !m.score)) && (
        <div className="race-fixture-forecast">
          {odds && <MatchOdds forecast={odds} />}
          {assigned && simulate && !m.score && (
            <button type="button" aria-label={m.label + ' 模拟对阵'} onClick={() => simulate(m)}>
              模拟对阵
            </button>
          )}
        </div>
      )}
      {((scout && ids.length > 0) || (assigned && simulate && m.score)) && (
        <details className="race-match-tools">
          <summary>
            {assigned && simulate && m.score ? (scout ? '侦察与模拟' : '模拟对阵') : '记录侦察'}
          </summary>
          <div>
            {scout &&
              [...new Set(ids)].map((id) => (
                <button
                  key={id}
                  aria-label={m.label + '侦察队伍 ' + id}
                  onClick={() => scout({ team: id, fixture: m.key })}
                >
                  记 #{id}
                </button>
              ))}
            {assigned && simulate && m.score && (
              <button type="button" aria-label={m.label + ' 模拟对阵'} onClick={() => simulate(m)}>
                模拟对阵
              </button>
            )}
          </div>
        </details>
      )}
    </article>
  );
}
export function Past({ profile, error, pick }: { profile?: Profile; error?: number; pick: Pick }) {
  if (!profile)
    return (
      <p role="status">
        {error === 404 ? '历史库暂未收录该队。' : error ? '暂时无法读取历史记录。' : '正在读取历史记录…'}
      </p>
    );
  const rows = profile.data ?? [];
  const games = rows.reduce((n, r) => n + r.games.length, 0);
  const awards = rows.reduce((n, r) => n + r.awards.length, 0);
  return (
    <section className="race-archive">
      <div className="race-section-title">
        <h3>历史战绩</h3>
        <span>
          {rows.length} 站 · {games} 场 · {awards} 项奖
        </span>
      </div>
      {!rows.length && <p>该队目前没有已收录的历史战绩。</p>}
      {rows.map((r) => (
        <details
          key={r.season + r.code}
          data-final={r.stage === 'national' || r.stage === 'world' || undefined}
        >
          <summary>
            <time>{r.start}</time>
            <b>
              {r.name}
              {r.stage && r.stage !== 'other' && <span className="race-record-stage">{stages[r.stage]}</span>}
            </b>
            <span>
              {r.rank != null
                ? (r.division ? '分区第 ' : '第 ') + r.rank + ' 名'
                : r.games.length
                  ? '有赛果'
                  : '有奖项'}
            </span>
          </summary>
          <div className="race-record">
            <p>
              {r.qualifying ?? r.games.filter((m) => m.qual).length} 场资格赛 ·{' '}
              {r.playoffs ?? r.games.filter((m) => !m.qual).length} 场淘汰赛
              {r.wins != null ? ' · ' + record(r) : ''}
              {r.field ? ' · ' + r.field + ' 支队伍有官方排名' : ''}
            </p>
            {r.advancement && <AdvancementStatus route={r.advancement} />}
            <div className="race-metrics">
              <div>
                <span>资格赛联盟均分</span>
                <b>{number(r.average)}</b>
              </div>
              <div>
                <span>自动联盟均分</span>
                <b>{number(r.auto)}</b>
              </div>
              <div>
                <span>资格赛联盟最高分</span>
                <b>{number(r.best)}</b>
              </div>
            </div>
            {r.awards.length > 0 && (
              <ul>
                {r.awards.map((a, i) => (
                  <li key={a + i}>{a}</li>
                ))}
              </ul>
            )}
            <div className="race-games">
              {r.games.map((m) => (
                <div key={m.key}>
                  <b>{m.label}</b>
                  <strong>
                    {m.for} : {m.against}
                  </strong>
                  <span>
                    搭档{' '}
                    {m.partner.map((id) => (
                      <button key={id} onClick={() => pick(id)}>
                        #{id}
                      </button>
                    ))}
                  </span>
                  <span>
                    对手{' '}
                    {m.opponent.map((id) => (
                      <button key={id} onClick={() => pick(id)}>
                        #{id}
                      </button>
                    ))}
                  </span>
                </div>
              ))}
            </div>
            <a
              className="race-text-link"
              target="_blank"
              rel="noreferrer"
              href={'https://ftc-events.firstinspires.org/' + r.season + '/' + r.code}
            >
              FIRST 赛事记录 <ArrowUpRight size={17} />
            </a>
          </div>
        </details>
      ))}
      {profile.archive && (
        <p className="race-archive-status">
          FIRST 已归档 {number(profile.archive.indexed)} 场赛事
          {profile.archive.indexed < profile.archive.scheduled ? '，其余历史仍在后台补录。' : '。'}
        </p>
      )}
    </section>
  );
}

export function Dossier({
  team,
  feed,
  rank,
  rating,
  ratings,
  pick,
  pin,
  pinned,
  scout,
  simulate,
  scoutRows,
  openProfile,
  comparison,
}: {
  team: Team;
  feed: Feed;
  rank?: Rank;
  rating?: Rating;
  ratings: Map<number, Rating>;
  pick: Pick;
  pin?: () => void;
  pinned?: boolean;
  scout?: (t: Target) => void;
  simulate?: (m: Match) => void;
  scoutRows?: ScoutRecord[];
  openProfile?: () => void;
  comparison?: ReactNode;
}) {
  const sectionId = useId();
  const profile = useFirst<Profile>('season=' + feed.season + '&history=' + team.id, 30000);
  const identity = { ...profile.data?.team, ...team };
  const involvesTeam = (m: Match) =>
    m.red.includes(team.id) || m.blue.includes(team.id) || m.absent?.some((side) => side.includes(team.id));
  const matches = (feed.all ?? []).filter(involvesTeam);
  const qualifiers = matches.filter((m) => m.qual && m.score);
  const practice = feed.practice?.matches.filter(involvesTeam) ?? [];
  const practiceRank = feed.practice?.standings.find((row) => row.id === team.id);
  const played = matches
    .filter((m) => m.score && (m.red.includes(team.id) || m.blue.includes(team.id)))
    .slice(-10)
    .map((m) => ({ name: m.label, scores: m.red.includes(team.id) ? m.score! : [m.score![1], m.score![0]] }));
  const highest = Math.max(1, ...played.flatMap((m) => m.scores));
  const alliance = feed.alliances?.find((a) => a.teams.includes(team.id));
  const advancement = feed.advancement?.entries.find((entry) => entry.id === team.id);
  const hasAdvancementForecast = feed.advancementForecast?.rows.some((row) => row.id === team.id);
  const hasNationalStatus =
    hasAdvancementForecast ||
    feed.nationalAdvancement?.announcement?.teams?.some(({ id }) => id === team.id) ||
    feed.nationalAdvancement?.sources?.additional.some((entry) => entry.id === team.id);
  const advancementPoints = feed.eventExtras?.advancementPoints.find(
    (entry) => entry.team === team.id,
  )?.points;
  const awards = feed.awards?.filter((award) => award.id === team.id) ?? [];
  const local = rating?.local;
  const metric = feed.metrics?.find((row) => row.id === team.id);
  const fieldWorldRank = feed.worldRankings?.find((row) => row.id === team.id);
  const archiveWorldRank = profile.data?.worldRanking;
  const worldRank =
    fieldWorldRank && fieldWorldRank.updated > (archiveWorldRank?.updated ?? 0)
      ? fieldWorldRank
      : archiveWorldRank;
  const onSite = !!(rank || rating || matches.length || feed.teams?.some((t) => t.id === team.id));
  const sections = [
    ...(hasNationalStatus ? [['national', '国赛资格']] : []),
    ['world', '世界排名'],
    ...(onSite
      ? [
          ['qualification', '逐场 RP'],
          ['fixtures', '对阵与比分'],
        ]
      : []),
    ...(practice.length ? [['practice', '练习赛']] : []),
    ['history', '赛季与历史'],
  ];
  const focusTeam = new Set([team.id]);
  return (
    <div className="race-dossier" aria-label={'队伍 #' + team.id + ' 档案'}>
      <header>
        <div>
          <span className="race-team-id">#{team.id}</span>
          <h2>{identity.name || 'FTC ' + team.id}</h2>
          <p>{[identity.school, identity.location].filter(Boolean).join(' · ')}</p>
        </div>
        <div className="race-dossier-actions">
          {pin && (
            <button aria-pressed={pinned} onClick={pin}>
              {pinned ? '移出对比' : '加入对比'}
            </button>
          )}
          {scout && <button onClick={() => scout({ team: team.id, fixture: 'pit' })}>侦察</button>}
          {openProfile && <button onClick={openProfile}>在队伍目录查看</button>}
        </div>
      </header>
      {comparison}
      <nav className="race-section-links" aria-label={'队伍 #' + team.id + ' 页内导航'}>
        {sections.map(([key, name]) => (
          <a key={key} href={'#' + sectionId + '-' + key}>
            {name}
          </a>
        ))}
      </nav>
      {onSite && <RankPair rank={rank} rating={rating} beforeResults={!hasQualificationResults(feed)} />}
      <NationalQualification feed={feed} team={team.id} id={sectionId + '-national'} />
      {alliance && (
        <div className="race-team-context">
          <b>淘汰赛联盟 · {alliance.seed} 号种子</b>
          {alliance.teams.map((id, index) =>
            id === team.id ? (
              <span key={id}>
                #{id} {index === 0 ? '队长' : id === alliance.backup ? '替补' : '队员'}
              </span>
            ) : (
              <button key={id} onClick={() => pick(id)}>
                #{id} {index === 0 ? '队长' : id === alliance.backup ? '替补' : '队员'}
              </button>
            ),
          )}
        </div>
      )}
      {!!awards.length && (
        <p className="race-team-context">
          <b>本站奖项</b> {awards.map((award) => award.name).join(' · ')}
        </p>
      )}
      {advancement && !hasAdvancementForecast && (
        <p className="race-team-context">
          <b>本站晋级</b> {advancementStatuses[advancement.status] ?? advancement.status}
          {feed.advancement?.target && ' · ' + feed.advancement.target}
        </p>
      )}
      {!!advancementPoints?.length && (
        <p className="race-team-context">
          <b>本站晋级积分</b>
          {advancementPointLabels.map((label, index) => (
            <span key={label}>
              {label} {number(advancementPoints[index])}
            </span>
          ))}
        </p>
      )}
      {local && local.games >= 3 && (
        <p className="race-local-estimate">
          本站单机估分 <strong>{number(local.points)}</strong> · {local.games} 场有效样本
        </p>
      )}
      <AllianceMetrics metric={metric} />
      {(identity.robot || identity.rookie || identity.website) && (
        <div className="race-meta">
          {identity.robot && <span>机器人 {identity.robot}</span>}
          {identity.rookie && <span>{identity.rookie} 年加入</span>}
          {identity.website && (
            <a href={identity.website} target="_blank" rel="noreferrer">
              队伍网站 ↗
            </a>
          )}
        </div>
      )}
      {rating?.index != null && (
        <p>
          {confidence(rating)} · 根据 {rating.sources} 站、{rating.games} 场资格赛估算。
        </p>
      )}
      {!!rating?.strengthRank && (
        <p className="race-schedule-impact">
          本站实力排序 <strong>第 {rating.strengthRank} 名</strong>
          {rating.remainingWins != null && (
            <>
              {' '}
              · 剩余 {rating.remaining} 场可估算，预计赢 <strong>{rating.remainingWins.toFixed(1)} 场</strong>
            </>
          )}
        </p>
      )}
      <WorldStanding
        rank={worldRank}
        season={feed.season}
        team={team.id}
        id={sectionId + '-world'}
        failed={!!profile.error}
      />
      {onSite && (
        <section className="race-team-section" id={sectionId + '-qualification'}>
          <h3>资格赛逐场统计</h3>
          {rank && (
            <p className="race-team-context">
              场均 RP <RankPoints rank={rank} />
            </p>
          )}
          <ProjectedRankPoints points={rating?.rankingPoints} />
          <QualificationDetails id={team.id} rank={rank} season={feed.season} matches={qualifiers} />
        </section>
      )}
      {onSite && (
        <section className="race-team-section" id={sectionId + '-fixtures'}>
          <h3>本站对阵与比分 {matches.length > 0 && <span>· {matches.length} 场</span>}</h3>
          {matches.length > 0 ? (
            <div className="race-fixtures">
              {matches.map((m) => (
                <Fixture
                  key={m.key}
                  match={m}
                  pick={pick}
                  scout={scout}
                  ratings={ratings}
                  simulate={simulate}
                  highlights={focusTeam}
                />
              ))}
            </div>
          ) : (
            <p>尚无本站对阵。</p>
          )}
        </section>
      )}
      {practice.length > 0 && (
        <section className="race-team-section" id={sectionId + '-practice'}>
          <h3>
            练习赛 <span>· {practice.length} 场</span>
          </h3>
          {practiceRank && (
            <p className="race-team-context">
              <span>
                实际名次 <b>{number(practiceRank.actual)}</b>
              </span>
              <span>
                预计名次 <b>{number(practiceRank.projected)}</b>
              </span>
              <span>
                已出分 <b>{practiceRank.scored}</b> 场
              </span>
            </p>
          )}
          <div className="race-fixtures">
            {practice.map((m) => (
              <Fixture key={m.key} match={m} pick={pick} forecast={m.forecast} highlights={focusTeam} />
            ))}
          </div>
        </section>
      )}
      {played.length > 0 && (
        <details className="race-fold race-trend">
          <summary>近期得分趋势</summary>
          <div className="race-section-title">
            <b>本站最近 {played.length} 场</b>
            <span>联盟得分</span>
          </div>
          <div className="race-trend-plot" aria-hidden>
            {played.map((m, i) => (
              <div key={m.name + i} title={m.name + ' ' + m.scores.join(' : ')}>
                {m.scores.map((score, j) => (
                  <i key={j} style={{ height: Math.max(3, (100 * score) / highest) + '%' }} />
                ))}
              </div>
            ))}
          </div>
          <div className="race-trend-legend">
            本队联盟 <i /> 对方联盟 <i />
          </div>
        </details>
      )}
      {!!scoutRows?.length && (
        <details className="race-fold">
          <summary>队内侦察 · {scoutRows.length} 条</summary>
          <ScoutReadings rows={scoutRows} matches={feed.all ?? []} />
        </details>
      )}
      <section className="race-team-section" id={sectionId + '-history'} aria-label="赛季与历史">
        <TeamProgress seasons={profile.data?.progress} />
        <Past profile={profile.data} error={profile.error} pick={pick} />
      </section>
    </div>
  );
}

export function Compare({
  ids,
  teams,
  feed,
  ranks,
  ratings,
  toggle,
  pick,
}: {
  ids: number[];
  teams: Map<number, Team>;
  feed: Feed;
  ranks: Map<number, Rank>;
  ratings: Map<number, Rating>;
  toggle: Pick;
  pick: Pick;
}) {
  if (!ids.length) return null;
  const beforeResults = !hasQualificationResults(feed);
  return (
    <div className="race-comparison">
      <div className="race-section-title">
        <h3>本站队伍对比</h3>
        <span>{ids.length} / 3</span>
      </div>
      <div className="race-comparison-grid">
        {ids.map((id) => {
          const plays = (feed.all ?? []).filter(
            (m) => m.score && m.qual && [...m.red, ...m.blue].includes(id),
          );
          const r = ratings.get(id);
          const world = feed.worldRankings?.find((row) => row.id === id);
          const mean = plays.length
            ? (
                plays.reduce((sum, m) => sum + m.score![m.red.includes(id) ? 0 : 1], 0) / plays.length
              ).toFixed(1)
            : '—';
          return (
            <article key={id} data-home-team={id === us || undefined}>
              <button onClick={() => pick(id)}>
                <b>#{id}</b> {teams.get(id)?.name}
              </button>
              <RankPair rank={ranks.get(id)} rating={r} beforeResults={beforeResults} />
              <dl className="race-comparison-stats">
                <div>
                  <dt>世界排名 · FTCScout</dt>
                  <dd>{world ? '#' + number(world.total.rank) : '—'}</dd>
                </div>
                <div>
                  <dt>资格赛联盟均分</dt>
                  <dd>{mean}</dd>
                </div>
                <div>
                  <dt>单机自动估分</dt>
                  <dd>{number(r?.local && r.local.games >= 3 ? r.local.auto : null)}</dd>
                </div>
                <div>
                  <dt>模型样本</dt>
                  <dd>{r?.games ?? 0} 场</dd>
                </div>
              </dl>
              <button onClick={() => toggle(id)}>移出对比</button>
            </article>
          );
        })}
      </div>
    </div>
  );
}
