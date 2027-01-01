import { Fragment, useMemo, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { number, type AllianceRating, type Feed, type Match, type Team } from './raceData';
import { StandingsControls, StandingsHelp, StandingsTeam } from './raceStandingsUi';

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
  const [expanded, expand] = useState<number>();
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
    <section className="race-view standings-panel standings-opr" aria-label="OPR 与联盟表现">
      <StandingsControls
        query={query}
        filter={filter}
        sort={sort}
        order={(key) => order(key as Metric)}
        options={active}
      >
        <StandingsHelp>
          <p>OPR 估算得分贡献，DPR 估算对手得分，CCWM 是两者之差。少量比赛或固定搭档会增加误差。</p>
        </StandingsHelp>
      </StandingsControls>
      {rows.length > 0 ? (
        <div className="race-data-scroll" role="region" aria-label="OPR 统计表" tabIndex={0}>
          <table
            className="race-data-table"
            data-extra-sort={!['opr', 'dpr', 'ccwm'].includes(sort) || undefined}
          >
            <thead>
              <tr>
                <th scope="col">队伍</th>
                {active.map(([key, label]) => (
                  <th
                    key={key}
                    scope="col"
                    data-metric={key}
                    data-compact={
                      key === 'opr' || key === 'dpr' || key === 'ccwm' || key === sort || undefined
                    }
                    aria-sort={key === sort ? (key === 'dpr' ? 'ascending' : 'descending') : undefined}
                  >
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <Fragment key={row.id}>
                  <tr data-followed={followed.has(row.id) || undefined}>
                    <th scope="row">
                      <StandingsTeam
                        id={row.id}
                        name={teams.get(row.id)?.name}
                        expanded={expanded === row.id}
                        controls={'opr-team-' + row.id}
                        toggle={() => expand(expanded === row.id ? undefined : row.id)}
                      />
                    </th>
                    {active.map(([key]) => (
                      <td
                        key={key}
                        data-metric={key}
                        data-compact={
                          key === 'opr' || key === 'dpr' || key === 'ccwm' || key === sort || undefined
                        }
                        data-active={key === sort || undefined}
                      >
                        {number(row[key])}
                      </td>
                    ))}
                  </tr>
                  {expanded === row.id && (
                    <tr className="standings-detail">
                      <td colSpan={active.length + 1} id={'opr-team-' + row.id}>
                        <AllianceMetrics metric={row} />
                        <button type="button" onClick={() => pick(row.id)}>
                          队伍档案 <ArrowUpRight size={16} aria-hidden />
                        </button>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="race-empty">
          {query ? '没有匹配的队伍。' : 'FIRST 公布本场有效资格赛比分后，将自动计算 OPR。'}
        </p>
      )}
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

const advancementTime = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});

function directChanceLabel(chance: [number, number]) {
  const percent = (p: number) => {
    if (p <= 0 || p >= 1) return `${Math.round(p * 100)}%`;
    if (p < 0.001) return '<0.1%';
    if (p > 0.999) return '>99.9%';
    return `${(p * 100).toFixed(1).replace(/\.0$/, '')}%`;
  };
  const [low, high] = chance.map(percent);
  return low === high ? low : `${low}–${high}`;
}

export function NationalQualification({ feed, team, id }: { feed: Feed; team: number; id: string }) {
  const forecast = feed.advancementForecast;
  const row = forecast?.rows.find((entry) => entry.id === team);
  const sources = feed.nationalAdvancement?.sources;
  const announcement = feed.nationalAdvancement?.announcement;
  const additional = sources?.additional.find((entry) => entry.id === team);
  const announced = !additional && announcement?.teams?.some(({ id }) => id === team);
  if ((!forecast || !row) && !additional && !announced) return null;
  const actual = feed.advancement?.entries.find((entry) => entry.id === team);
  const actualLabel =
    actual?.status === 'qualified'
      ? '本站直通' + (actual.slot ? ` · 官方积分表第 ${actual.slot} 名` : '')
      : additional?.status === 'qualified'
        ? '已获国赛增补资格'
        : announced
          ? '已获国赛增补资格 · 组委会公众号公告'
          : actual
            ? (advancementStatuses[actual.status] ?? actual.status)
            : row?.status === 'already'
              ? '已从前站晋级'
              : row?.status === 'ineligible'
                ? '本站无晋级资格'
                : feed.advancement?.entries.length
                  ? '未列入本站直通名单'
                  : '名单待公布';
  if (!forecast || !row) {
    return (
      <section className="race-team-section race-national" id={id}>
        <h3>国赛增补</h3>
        <p>
          {additional?.status === 'qualified' || announced
            ? actualLabel
            : advancementStatuses[additional?.status ?? '']}
        </p>
      </section>
    );
  }
  const range = row.best === row.worst ? `第 ${row.best} 名` : `第 ${row.best}–${row.worst} 名`;
  const edge =
    row.rank == null || row.best == null || row.worst == null
      ? null
      : row.worst <= forecast.slots
        ? '区间均在直通线内'
        : row.best > forecast.slots
          ? '区间均在直通线外'
          : '区间横跨直通线';
  const confirmed = row.qualification + row.selection + row.judging + row.playoff;
  const showForecast = !forecast.officialPoints && !feed.advancement?.entries.length;
  return (
    <section className="race-team-section race-national" id={id} aria-labelledby={id + '-title'}>
      <header>
        <h3 id={id + '-title'}>国赛资格</h3>
        <span>本站 {forecast.slots} 个直通名额</span>
      </header>
      <dl className="race-national-readout">
        <div>
          <dt>{forecast.officialPoints ? '本站直通顺位' : '预计直通顺位'}</dt>
          <dd className="race-national-position">{row.rank == null ? '—' : `第 ${row.rank} 名`}</dd>
          {edge && showForecast && <span>{edge}</span>}
        </div>
        <div>
          <dt>官方晋级状态</dt>
          <dd>{actualLabel}</dd>
          {row.rank != null && showForecast && <span>赛果区间 {range}</span>}
        </div>
      </dl>
      {showForecast && row.directChance && (
        <div className="race-team-context">
          <strong>按已公布奖项的直通机会 {directChanceLabel(row.directChance)}</strong>
          {!!row.pointsToCut && <span>最有利赛果下，再得 {row.pointsToCut} 分可稳过当前直通线</span>}
        </div>
      )}
      {actual?.status !== 'qualified' && additional?.status !== 'qualified' && !announced && (
        <p>
          国赛增补 ·{' '}
          {additional
            ? advancementStatuses[additional.status]
            : announcement
              ? announcement.teams.length >= announcement.count
                ? '未列入组委会增补名单'
                : '该队资格待核对'
              : !sources
                ? '来源同步中'
                : sources.additionalSlots === null && !sources.additional.length
                  ? 'FIRST 接口暂无增补记录'
                  : '当前名单未列入该队'}
        </p>
      )}
      <div className="race-team-context">
        <strong>
          {forecast.officialPoints ? '晋级总分' : '至少已获'} {confirmed} 分
        </strong>
        {!forecast.officialPoints && row.rank != null && <span>预计 {row.points.toFixed(1)} 分</span>}
      </div>
      <p className="race-national-points">
        <span>资格赛 {row.qualification}</span>
        <span>联盟选择 {row.selection}</span>
        <span>淘汰赛 {row.playoff}</span>
        <span>评审 {row.judging}</span>
      </p>
      {showForecast && <p>模拟每个剩余对阵。评审分按已公布奖项计入，后续奖项可能改变顺位和直通线。</p>}
      {(forecast.eligibilityPending || row.status === 'unknown') && (
        <p>部分队伍的晋级资格仍待 FIRST 确认。</p>
      )}
      <time dateTime={new Date(forecast.updated).toISOString()}>
        更新于 {advancementTime.format(forecast.updated)}
      </time>
    </section>
  );
}

export function AdvancementPointsBoard({
  feed,
  teams,
  pick,
  followed,
  query,
  filter,
}: {
  feed: Feed;
  teams: Map<number, Team>;
  pick: Pick;
  followed: ReadonlySet<number>;
  query: string;
  filter: (value: string) => void;
}) {
  const [sort, order] = useState('total');
  const [expanded, expand] = useState<number>();
  const forecast = feed.advancementForecast;
  const published =
    feed.eventExtras?.advancementPoints.filter(
      ({ points }) => points.length >= 5 && points.slice(0, 5).every(Number.isFinite),
    ) ?? [];
  const official = new Map(published.map(({ team, points }, index) => [team, { points, rank: index + 1 }]));
  const predicted = new Map(forecast?.rows.map((row) => [row.id, row]));
  const entries = new Map(feed.advancement?.entries.map(({ id, status }) => [id, status]));
  const ids = new Set([...official.keys(), ...predicted.keys()]);
  const rows = [...ids]
    .map((id) => {
      const actual = official.get(id);
      const model = predicted.get(id);
      const qualification = actual?.points[4] ?? model?.qualification ?? 0;
      const selection = actual?.points[3] ?? model?.selection ?? 0;
      const playoff = actual?.points[2] ?? model?.playoff ?? 0;
      const judging = actual?.points[1] ?? model?.judging ?? 0;
      return {
        id,
        model,
        officialRank: actual?.rank,
        status: entries.get(id) ?? model?.status,
        qualification,
        selection,
        playoff,
        judging,
        total: actual?.points[0] ?? qualification + selection + playoff + judging,
      };
    })
    .sort((a, b) => b.total - a.total || (a.officialRank ?? Infinity) - (b.officialRank ?? Infinity));
  const rank = new Map<number, number>();
  let position = 0;
  for (const [index, row] of rows.entries()) {
    if (row.total !== rows[index - 1]?.total) position = index + 1;
    rank.set(row.id, row.officialRank ?? position);
  }
  const needle = query.trim().replace(/^#/, '').toLowerCase();
  const visible = rows.filter(({ id }) =>
    `${id} ${teams.get(id)?.name ?? ''}`.toLowerCase().includes(needle),
  );
  const showPrediction = Boolean(forecast && !forecast.officialPoints);
  const slots = forecast?.slots ?? feed.advancement?.slots;
  if (sort === 'forecast' && showPrediction)
    visible.sort((a, b) => (a.model?.scoreRank ?? Infinity) - (b.model?.scoreRank ?? Infinity));
  if (sort === 'judging') visible.sort((a, b) => b.judging - a.judging);
  if (sort === 'direct') visible.sort((a, b) => (a.model?.rank ?? Infinity) - (b.model?.rank ?? Infinity));
  const source = `https://ftc-events.firstinspires.org/${feed.season}/${feed.event?.code}/advancementpoints`;
  return (
    <section className="race-view standings-panel standings-points" aria-label="晋级积分榜">
      <StandingsControls
        query={query}
        filter={filter}
        sort={sort === 'forecast' && !showPrediction ? 'total' : sort}
        order={order}
        options={
          rows.length
            ? [
                ['total', '当前总分'],
                ...(showPrediction ? [['forecast', '预计总分'] as const] : []),
                ['judging', '评审分'],
                ...(forecast ? [['direct', '直通顺位'] as const] : []),
              ]
            : []
        }
      >
        <StandingsHelp>
          <p>晋级总分来自资格赛名次、选盟、淘汰赛和评审。启发奖第 1 名计 60 分。</p>
          {showPrediction && <p>预计总分模拟剩余淘汰赛，采用已公布的奖项。</p>}
          <a className="standings-link" href={source} target="_blank" rel="noreferrer">
            FIRST 积分表 <ArrowUpRight size={16} aria-hidden />
          </a>
        </StandingsHelp>
      </StandingsControls>
      {(Boolean(slots) || forecast?.eligibilityPending) && (
        <p className="standings-status">
          {Boolean(slots) && (
            <span>
              <strong>{slots}</strong> 个直通名额
            </span>
          )}
          {forecast?.eligibilityPending && <span>部分晋级资格待确认</span>}
        </p>
      )}
      {rows.length > 0 ? (
        <>
          <div className="race-data-scroll" role="region" aria-label="按队查看晋级积分" tabIndex={0}>
            <table className="race-data-table race-national-table" aria-label="晋级积分榜">
              <thead>
                <tr>
                  <th scope="col">名次</th>
                  <th scope="col">队伍</th>
                  <th
                    scope="col"
                    aria-sort={sort === 'total' || sort === 'forecast' ? 'descending' : undefined}
                  >
                    总分
                  </th>
                  <th scope="col" aria-sort={sort === 'judging' ? 'descending' : undefined}>
                    评审
                  </th>
                  <th scope="col" aria-sort={sort === 'direct' ? 'ascending' : undefined}>
                    直通
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => (
                  <Fragment key={row.id}>
                    <tr data-followed={followed.has(row.id) || undefined}>
                      <td className="standings-position">
                        {number(rank.get(row.id))}
                        {showPrediction && row.model?.scoreRank != null && (
                          <small>预计 {number(row.model.scoreRank)}</small>
                        )}
                      </td>
                      <th scope="row">
                        <StandingsTeam
                          id={row.id}
                          name={teams.get(row.id)?.name}
                          expanded={expanded === row.id}
                          controls={'points-team-' + row.id}
                          toggle={() => expand(expanded === row.id ? undefined : row.id)}
                        />
                      </th>
                      <td className="standings-total">
                        <strong>{number(row.total)}</strong>
                        {showPrediction && row.model && <small>预计 {row.model.points.toFixed(1)}</small>}
                      </td>
                      <td>{number(row.judging)}</td>
                      <td data-active={row.status === 'qualified' || undefined}>
                        {row.model?.rank != null && <strong>第 {row.model.rank} 名</strong>}
                        {row.status && advancementStatuses[row.status] && (
                          <small>{advancementStatuses[row.status]}</small>
                        )}
                        {showPrediction && row.model?.directChance && (
                          <small>直通 {directChanceLabel(row.model.directChance)}</small>
                        )}
                        {row.model?.rank == null && (!row.status || !advancementStatuses[row.status]) && '—'}
                      </td>
                    </tr>
                    {expanded === row.id && (
                      <tr className="standings-detail">
                        <td colSpan={5} id={'points-team-' + row.id}>
                          <dl className="standings-breakdown">
                            <div>
                              <dt>资格赛</dt>
                              <dd>{number(row.qualification)}</dd>
                            </div>
                            <div>
                              <dt>选盟</dt>
                              <dd>{number(row.selection)}</dd>
                            </div>
                            <div>
                              <dt>淘汰赛</dt>
                              <dd>{number(row.playoff)}</dd>
                            </div>
                            <div>
                              <dt>评审</dt>
                              <dd>{number(row.judging)}</dd>
                            </div>
                          </dl>
                          <button type="button" onClick={() => pick(row.id)}>
                            队伍档案 <ArrowUpRight size={16} aria-hidden />
                          </button>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
          {!visible.length && <p>没有匹配的队伍。</p>}
        </>
      ) : (
        <p className="race-empty">积分待公布。联盟名单发布后开始预测。</p>
      )}
    </section>
  );
}

export function EventResults({
  feed,
  teams,
  pick,
  openPoints,
}: {
  feed: Feed;
  teams: Map<number, Team>;
  pick: Pick;
  openPoints: () => void;
}) {
  const sources = feed.eventExtras?.sources ?? [];
  const league = feed.eventExtras?.leagueRanks ?? [];
  const season = feed.season;
  const national = feed.nationalAdvancement;
  const nationalSources = national?.sources;
  const announcement = national?.announcement;
  const publishedTeams = announcement?.teams ?? [];
  const apiAdditional = new Map(nationalSources?.additional.map((entry) => [entry.id, entry.status]));
  const additionalTeams = [
    ...publishedTeams.map(({ id, location }) => ({
      id,
      location,
      status: apiAdditional.get(id) ?? 'qualified',
    })),
    ...[...apiAdditional]
      .filter(([id]) => !publishedTeams.some((team) => team.id === id))
      .map(([id, status]) => ({ id, status, location: null })),
  ];
  const confirmedAdditional = additionalTeams.filter((entry) => entry.status === 'qualified').length;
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
      <button onClick={openPoints}>查看晋级积分榜与预测 ↗</button>
      {national && (
        <section className="race-event-advancement" aria-labelledby="race-national-additional">
          <header>
            <h3 id="race-national-additional">国赛增补</h3>
            <a
              href={`https://ftc-events.firstinspires.org/${season}/${national.target}/advancement`}
              target="_blank"
              rel="noreferrer"
            >
              FIRST 国赛晋级来源 ↗
            </a>
          </header>
          {announcement && (
            <>
              <p>
                <strong>
                  国赛共 {announcement.championshipSize} 支 · 增补 {announcement.count} 个名额
                </strong>
              </p>
              <p>
                已确认增补 {confirmedAdditional} 支 · 名单来源 {announcement.source}
              </p>
              <p>
                <a href={announcement.replay} target="_blank" rel="noreferrer">
                  广州二名额公告 · 回放 {announcement.timestamp} ↗
                </a>
              </p>
            </>
          )}
          {nationalSources && (
            <p>
              各资格站直通名额共 {nationalSources.directSlots} 个 · 已列入直通名单{' '}
              {nationalSources.directTeams} 支（已去重）
            </p>
          )}
          {!announcement && (
            <p>
              {!nationalSources
                ? '正在同步 FIRST 国赛晋级来源。'
                : nationalSources.additionalSlots === null && !additionalTeams.length
                  ? 'FIRST 接口暂无国赛增补记录。'
                  : `${nationalSources.additionalSlots === null ? '增补名额数待公布' : `增补名额 ${nationalSources.additionalSlots} 个`} · 已获增补资格 ${confirmedAdditional} 支`}
            </p>
          )}
          {additionalTeams.length > 0 && (
            <ul>
              {additionalTeams.map(({ id, status, location }) => (
                <li key={id} data-house={id === 8347 || undefined}>
                  <button onClick={() => pick(id)}>
                    #{id} {teams.get(id)?.name}
                  </button>
                  <span>
                    {location && `${location} · `}
                    {status === 'qualified' ? '已确认增补' : advancementStatuses[status]}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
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
                  {entry.slot ? ` · 官方顺序 ${entry.slot}` : ''}
                </span>
              </li>
            ))}
          </ul>
        )}
        {!feed.advancement?.entries.length && !feed.eventExtras?.advancementPoints.length && (
          <p>FIRST 尚未提供本站晋级数据。</p>
        )}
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
