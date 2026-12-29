import { number, type Match, type Rank, type RankingPointProjection } from './raceData';

const decimal = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });
const value = (n?: number | null) => (n == null ? '—' : decimal.format(n));
const bonusLabels: Record<string, string> = {
  movementRP: 'Movement',
  goalRP: 'Goal',
  patternRP: 'Pattern',
  swarmRP: 'Swarm',
  pollinator1RP: 'Pollinator 1',
  pollinator2RP: 'Pollinator 2',
};
const exceptionLabels = {
  surrogate: '替补，不计排名',
  dq: 'DQ',
  noShow: '缺席',
};
const tiebreakLabels: Record<number, string[]> = {
  2024: ['场均自动分', '场均攀升分', '最高单场'],
  2025: ['场均比赛分', '场均基地分', '场均自动分'],
  2026: ['场均比赛分', '场均 Tips', '场均自动分'],
};

export function RankPoints({ rank }: { rank?: Rank }) {
  return (
    <>
      <b>{value(rank?.averageRP)}</b>
      {rank?.totalRP != null && <small>累计 {rank.totalRP}</small>}
    </>
  );
}

export function ProjectedRankPoints({ points }: { points?: RankingPointProjection | null }) {
  if (!points?.estimated) return null;
  const bonuses = Object.entries(points.remainingBonus);
  return (
    <dl className="race-qualification-metrics">
      <div>
        <dt>预计完赛场均 RP</dt>
        <dd>{value(points.average)}</dd>
      </div>
      <div>
        <dt>预计完赛累计 RP</dt>
        <dd>{value(points.total)}</dd>
      </div>
      {points.remaining > 0 &&
        bonuses.map(([name, total]) => (
          <div key={name}>
            <dt>剩余预计 {bonusLabels[name] ?? name} RP</dt>
            <dd>{value(total)}</dd>
          </div>
        ))}
    </dl>
  );
}

export function QualificationDetails({
  id,
  season,
  rank,
  matches,
}: {
  id: number;
  season: number;
  rank?: Rank;
  matches: Match[];
}) {
  const labels = tiebreakLabels[season] ?? ['同分项 1', '同分项 2', '同分项 3'];
  const rpForWin = season === 2024 ? 2 : season === 2025 || season === 2026 ? 3 : null;
  const title = '队伍 #' + id + ' 资格赛逐场统计';
  return (
    <section className="race-qualification-detail" aria-label={title}>
      {rank && (
        <dl className="race-qualification-metrics">
          {labels.map((label, index) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value(rank.tiebreaks?.[index])}</dd>
            </div>
          ))}
          <div>
            <dt>计入排名</dt>
            <dd>{number(rank.counted)} 场</dd>
          </div>
          <div>
            <dt>取消资格（DQ）</dt>
            <dd>{number(rank.dq)}</dd>
          </div>
        </dl>
      )}
      {matches.length === 0 ? (
        <p>FIRST 尚未公布这支队伍的资格赛比分。</p>
      ) : (
        <>
          <p>比分和得分明细以队伍所在联盟为单位。逐场 RP 按赛果及奖励条件计算。</p>
          <div className="race-qualification-scroll" role="region" aria-label={title + '表格'} tabIndex={0}>
            <table aria-label={title}>
              <thead>
                <tr>
                  {['场次', '赛果', '本方 : 对方', 'RP', '奖励 RP', '自动', '手动', '终局', '本方犯规'].map(
                    (label) => (
                      <th key={label} scope="col">
                        {label}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {matches.map((match) => {
                  const side = match.red.includes(id) || match.absent?.[0].includes(id) ? 0 : 1;
                  const score = match.score!;
                  const outcome = match.outcomes?.[side] ?? Math.sign(score[side] - score[1 - side]);
                  const scoring = match.scoring?.[side];
                  const achieved = Object.entries(scoring?.bonus ?? {}).filter(([, earned]) => earned);
                  const knownBonuses = scoring?.bonus != null || season === 2024;
                  const status = match.exceptions?.[id];
                  const rp =
                    !status && knownBonuses && rpForWin != null
                      ? (outcome > 0 ? rpForWin : outcome === 0 ? 1 : 0) + achieved.length
                      : null;
                  const result =
                    status === 'dq' || status === 'noShow'
                      ? exceptionLabels[status]
                      : outcome > 0
                        ? '胜'
                        : outcome === 0
                          ? '平'
                          : '负';
                  return (
                    <tr key={match.key}>
                      <th scope="row">
                        {match.label} <small>{side ? '蓝方' : '红方'}</small>
                      </th>
                      <td data-win={result === '胜' || undefined}>
                        {result}
                        {status === 'surrogate' && <small>{exceptionLabels[status]}</small>}
                      </td>
                      <td>
                        {score[side]} : {score[1 - side]}
                      </td>
                      <td>
                        <b>{number(rp)}</b>
                      </td>
                      <td>
                        {scoring?.bonus
                          ? achieved.map(([name]) => bonusLabels[name]).join(' · ') || '0'
                          : '—'}
                      </td>
                      <td>{number(scoring?.auto ?? match.auto?.[side])}</td>
                      <td>{number(scoring?.teleop)}</td>
                      <td>{number(scoring?.endGame)}</td>
                      <td>
                        {scoring?.fouls == null ? '—' : scoring.fouls + ' 分'}
                        {(scoring?.majorFouls != null || scoring?.minorFouls != null) && (
                          <small>
                            大 {number(scoring.majorFouls)} · 小 {number(scoring.minorFouls)}
                          </small>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
