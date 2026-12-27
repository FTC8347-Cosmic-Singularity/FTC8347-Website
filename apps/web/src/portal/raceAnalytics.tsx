import { useMemo, useState } from 'react';
import { ArrowDownUp } from 'lucide-react';
import { number, type AllianceRating, type Feed, type Match, type Team } from './raceData';

type Pick = (id: number) => void;
const columns = [
  ['opr', 'OPR'],
  ['dpr', 'DPR'],
  ['ccwm', 'CCWM'],
  ['auto', '自动 OPR'],
  ['teleop', '手动 OPR'],
  ['endGame', '终局 OPR'],
  ['games', '样本场次'],
] as const;
type Metric = (typeof columns)[number][0];

export function AllianceMetrics({ metric }: { metric?: AllianceRating }) {
  if (!metric) return null;
  return (
    <dl className="race-metric-grid">
      {columns
        .filter(([name]) => metric[name] != null)
        .map(([name, label]) => (
          <div key={name}>
            <dt>{label}</dt>
            <dd>{number(metric[name])}</dd>
          </div>
        ))}
    </dl>
  );
}

export function Analytics({
  feed,
  teams,
  followed,
  pick,
  query,
  filter,
}: {
  feed: Feed;
  teams: Map<number, Team>;
  followed: ReadonlySet<number>;
  pick: Pick;
  query: string;
  filter: (next: string) => void;
}) {
  const [sort, order] = useState<Metric>('opr');
  const active = columns.filter(([key]) => feed.metrics?.some((m) => m[key] != null));
  const rows = useMemo(() => {
    const search = query.trim().toLowerCase().replace(/^#/, '');
    const ascending = sort === 'dpr';
    return [...(feed.metrics ?? [])]
      .filter(({ id }) => (id + ' ' + (teams.get(id)?.name ?? '')).toLowerCase().includes(search))
      .sort((a, b) => {
        const first = a[sort],
          second = b[sort];
        if (first == null) return second == null ? a.id - b.id : 1;
        if (second == null) return -1;
        return (ascending ? first - second : second - first) || a.id - b.id;
      });
  }, [feed.metrics, query, sort, teams]);
  return (
    <section className="race-view race-analytics">
      <div className="race-section-title">
        <h2>OPR 与联盟表现</h2>
      </div>
      <div className="race-controls">
        <label>
          查找队伍{' '}
          <input
            type="search"
            value={query}
            placeholder="队号或队名"
            onChange={(e) => filter(e.target.value)}
          />
        </label>
        {active.length > 0 && (
          <label>
            <ArrowDownUp size={18} aria-hidden /> 排序{' '}
            <select value={sort} onChange={(e) => order(e.target.value as Metric)}>
              {active.map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {rows.length > 0 ? (
        <div className="race-data-scroll" role="region" aria-label="OPR 统计表" tabIndex={0}>
          <table className="race-data-table">
            <thead>
              <tr>
                <th scope="col">队伍</th>
                {active.map(([key, label]) => (
                  <th
                    key={key}
                    scope="col"
                    aria-sort={key === sort ? (key === 'dpr' ? 'ascending' : 'descending') : undefined}
                  >
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} data-followed={followed.has(row.id) || undefined}>
                  <th scope="row">
                    <button className="race-table-team" onClick={() => pick(row.id)}>
                      <b>#{row.id}</b> {teams.get(row.id)?.name}
                    </button>
                  </th>
                  {active.map(([key]) => (
                    <td key={key} data-active={key === sort || undefined}>
                      {number(row[key])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="race-empty">
          {query ? '没有匹配的队伍。' : 'FIRST 公布本场有效资格赛比分后，将自动计算 OPR。'}
        </p>
      )}
      <details className="race-model">
        <summary>这些指标怎么计算</summary>
        <p>
          OPR 用本站有效资格赛的联盟最终比分估算每支队伍的得分贡献。DPR
          用对手得分估算，数值低代表该队所在联盟通常让对手得分较少。CCWM 等于 OPR 减 DPR。分阶段 OPR 使用
          FIRST 公布的各阶段得分。搭档较固定或样本少时，单队估计会更不稳定。
        </p>
      </details>
    </section>
  );
}

const components: Record<string, string> = {
  autoHiveTips: '自动翻转蜂巢',
  teleopHiveTips: '手动翻转蜂巢',
  autoHivePoints: '自动蜂巢分',
  teleopHivePoints: '手动蜂巢分',
  autoLeavePoints: '自动离开分',
  autoParkPoints: '自动停靠分',
  teleopParkPoints: '手动停靠分',
  teleopFlowerPoints: '花朵得分',
  teleopGardenPoints: '花园得分',
  teleopHivePollenNectar: '蜂巢花粉与花蜜',
  teleopGardenPollenNectar: '花园花粉与花蜜',
  preFoulTotal: '罚分前总分',
  autoArtifactPoints: '自动道具分',
  teleopArtifactPoints: '手动道具分',
  teleopBasePoints: '基地得分',
};
export function OfficialScoring({ match }: { match: Match }) {
  if (!match.scoring) return null;
  const entries = match.scoring;
  const fields = [
    ['auto', '自动分'],
    ['teleop', '手动分'],
    ['endGame', '终局分'],
    ['fouls', '本方犯规分'],
    ['majorFouls', '大犯规'],
    ['minorFouls', '小犯规'],
  ] as const;
  const keys = [...new Set(entries.flatMap((side) => Object.keys(side.components ?? {})))];
  const bonusKeys = [...new Set(entries.flatMap((side) => Object.keys(side.bonus ?? {})))];
  const label = (key: string) => components[key] ?? key.replace(/([a-z])([A-Z])/g, '$1 $2');
  const value = (cell: unknown): string =>
    typeof cell === 'boolean'
      ? cell
        ? '是'
        : '否'
      : Array.isArray(cell)
        ? cell.join(' · ')
        : String(cell ?? '—');
  return (
    <details className="race-score-inspector">
      <summary>官方计分明细</summary>
      <table className="race-data-table race-score-table">
        <thead>
          <tr>
            <th scope="col">项目</th>
            <th scope="col">红方</th>
            <th scope="col">蓝方</th>
          </tr>
        </thead>
        <tbody>
          {fields
            .filter(([key]) => entries.some((side) => side[key] != null))
            .map(([key, text]) => (
              <tr key={key}>
                <th scope="row">{text}</th>
                {entries.map((side, i) => (
                  <td key={i}>{number(side[key])}</td>
                ))}
              </tr>
            ))}
          {bonusKeys.map((key) => (
            <tr key={key}>
              <th scope="row">{label(key)}</th>
              {entries.map((side, i) => (
                <td key={i}>{value(side.bonus?.[key])}</td>
              ))}
            </tr>
          ))}
          {keys.map((key) => (
            <tr key={key}>
              <th scope="row">{label(key)}</th>
              {entries.map((side, i) => (
                <td key={i}>{value(side.components?.[key])}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {(match.actualStart || match.posted) && (
        <p>
          {match.actualStart && (
            <>
              实际开赛 <time dateTime={match.actualStart}>{match.actualStart.slice(11, 16)}</time>
            </>
          )}
          {match.actualStart && match.posted && ' · '}
          {match.posted && (
            <>
              公布比分 <time dateTime={match.posted}>{match.posted.slice(11, 16)}</time>
            </>
          )}
        </p>
      )}
    </details>
  );
}

export const advancementStatuses: Record<string, string> = {
  qualified: '已晋级',
  already: '已获资格',
  ineligible: '不符合资格',
  declined: '已放弃',
  listed: '已列入名单',
};
export const advancementPointLabels = ['总分', '评审', '淘汰赛', '联盟选择', '资格赛'];
export function EventResults({ feed, teams, pick }: { feed: Feed; teams: Map<number, Team>; pick: Pick }) {
  const points = [...(feed.eventExtras?.advancementPoints ?? [])];
  const sources = feed.eventExtras?.sources ?? [];
  const league = feed.eventExtras?.leagueRanks ?? [];
  const season = feed.season;
  const advancementLink =
    'https://ftc-events.firstinspires.org/' + season + '/' + feed.event?.code + '/advancement';
  return (
    <section
      className="race-view race-event-results"
      id="race-event-results"
      aria-labelledby="race-results-title"
    >
      <h2 id="race-results-title">奖项与晋级</h2>
      <section className="race-event-advancement race-event-awards">
        <h3>本站奖项</h3>
        {feed.awards?.length ? (
          <ul>
            {feed.awards.map((award, i) => (
              <li key={i}>
                <span>{award.name}</span>
                <button onClick={() => pick(award.id)}>#{award.id}</button>
              </li>
            ))}
          </ul>
        ) : (
          <p>FIRST 尚未发布本站奖项。</p>
        )}
      </section>
      <section className="race-event-advancement">
        <header>
          <h3>晋级与积分</h3>
          <a href={advancementLink} target="_blank" rel="noreferrer">
            FIRST 晋级名单 ↗
          </a>
        </header>
        {feed.advancement?.target && (
          <p>
            晋级赛事 {feed.advancement.target}
            {feed.advancement.slots ? ' · ' + feed.advancement.slots + ' 个名额' : ''}
          </p>
        )}
        {!!feed.advancement?.entries.length && (
          <ul>
            {feed.advancement.entries.map((entry) => (
              <li key={entry.id}>
                <button onClick={() => pick(entry.id)}>
                  #{entry.id} {teams.get(entry.id)?.name}
                </button>
                <span>
                  {advancementStatuses[entry.status] ?? entry.status}
                  {entry.slot ? ' · 名额 ' + entry.slot : ''}
                </span>
              </li>
            ))}
          </ul>
        )}
        {points.length > 0 && (
          <details>
            <summary>按队查看晋级积分</summary>
            <div className="race-data-scroll" role="region" aria-label="晋级积分表" tabIndex={0}>
              <table className="race-data-table">
                <thead>
                  <tr>
                    {['队伍', ...advancementPointLabels].map((name) => (
                      <th key={name} scope="col">
                        {name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {points.map((row) => (
                    <tr key={row.team}>
                      <th scope="row">
                        <button onClick={() => pick(row.team)}>
                          #{row.team} {teams.get(row.team)?.name}
                        </button>
                      </th>
                      {row.points.slice(0, 5).map((point, i) => (
                        <td key={i}>{number(point)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        )}
        {!feed.advancement?.entries.length && !points.length && <p>FIRST 尚未提供本站晋级数据。</p>}
        {!!sources.length && (
          <details>
            <summary>参赛队的晋级来源</summary>
            <ul>
              {sources.map((source) => (
                <li key={source.code}>
                  <a
                    href={`https://ftc-events.firstinspires.org/${season}/${source.code}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {source.code} ↗
                  </a>
                  <span>
                    {source.teams.map((team) => '#' + team).join(' · ') || number(source.slots) + ' 个名额'}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
      {!!league.length && (
        <section className="race-event-advancement">
          <header>
            <h3>联赛积分榜 · {feed.event?.league}</h3>
          </header>
          <div className="race-data-scroll" role="region" aria-label="联赛积分榜表格" tabIndex={0}>
            <table className="race-data-table">
              <thead>
                <tr>
                  {['名次', '队伍', '场均 RP', '胜–负–平', '出场'].map((label) => (
                    <th key={label} scope="col">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {league.map((team) => (
                  <tr key={team.id}>
                    <td>{team.rank}</td>
                    <th scope="row">
                      <button onClick={() => pick(team.id)}>
                        #{team.id} {team.name}
                      </button>
                    </th>
                    <td>{number(team.averageRP)}</td>
                    <td>
                      {team.wins}–{team.losses}–{team.ties}
                    </td>
                    <td>{number(team.played)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </section>
  );
}
