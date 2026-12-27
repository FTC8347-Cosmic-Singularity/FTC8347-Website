import { ArrowUpRight } from 'lucide-react';
import { record, type Advancement, type SeasonProgress, type Stage } from './raceData';

export const stages: Record<Stage, string> = {
  qualifier: '资格赛事',
  national: '中国国赛',
  championship: '地区锦标赛',
  world: 'FIRST 世锦赛',
  premier: 'Premier 赛事',
  other: '其他赛事',
};

const advancementLabels: Record<Advancement['state'], string> = {
  qualified: '官方名单确认',
  already: '此前已获名额',
  declined: '已放弃名额',
  ineligible: '未获该站晋级资格',
  listed: '名单已列入',
  'not-listed': '未列入该站晋级名单',
  pending: '晋级名单待公布',
};
const positive = (state: Advancement['state']) => state === 'qualified' || state === 'already';
const eventURL = (season: number, code: string) =>
  'https://ftc-events.firstinspires.org/' + season + '/' + code;
const targetName = (target: string) =>
  target === 'FIRST Championship & Premier Events' ? 'FIRST 世锦赛与 Premier 赛事' : target;

export function AdvancementStatus({ route }: { route: Advancement }) {
  return (
    <div className="race-advance-status" data-qualified={positive(route.state) || undefined}>
      <strong>{advancementLabels[route.state]}</strong>
      <span>
        {targetName(route.target)}
        {route.slot != null && positive(route.state) ? ' · 名单顺位 ' + route.slot : ''}
      </span>
    </div>
  );
}

function finalStatus(final: SeasonProgress['finals'][number]) {
  if (final.results.some((r) => r.played)) return '已有比赛成绩';
  if (final.results.length) return final.phase === 'upcoming' ? '已列入参赛名单' : '已有参赛记录';
  return final.advanced ? '已获名额 · 待参赛记录' : '待公布';
}

export function TeamProgress({ seasons }: { seasons?: SeasonProgress[] }) {
  if (!seasons?.length) return null;
  return (
    <section className="race-progress">
      <h3>赛季成绩与晋级</h3>
      {seasons.map((p, i) => {
        const final = p.finals.find((f) => f.stage === 'national') ?? p.finals[0];
        const result = final?.results.find((r) => r.rank != null);
        const summary = final
          ? stages[final.stage] +
            ' · ' +
            (result ? (result.division ? '分区第 ' : '第 ') + result.rank + ' 名' : finalStatus(final))
          : p.routes.some((r) => positive(r.state))
            ? '已有官方晋级记录'
            : '暂无后续赛事记录';
        return (
          <details key={p.season} open={i === 0 || undefined}>
            <summary>
              <b>
                {p.season}–{p.season + 1}
              </b>
              <span>{p.qualifying} 场资格赛已出分</span>
              <strong data-progress={!!final || p.routes.some((r) => positive(r.state)) || undefined}>
                {summary}
              </strong>
            </summary>
            <div className="race-progress-body">
              <dl className="race-metrics">
                <div>
                  <dt>资格赛事</dt>
                  <dd>{p.qualifiers}</dd>
                  <span>站有成绩</span>
                </div>
                <div>
                  <dt>资格赛</dt>
                  <dd>{p.qualifying}</dd>
                  <span>场已出分</span>
                </div>
                <div>
                  <dt>淘汰赛</dt>
                  <dd>{p.playoffs}</dd>
                  <span>场已出分</span>
                </div>
              </dl>
              {p.finals.map((f) => (
                <article className="race-final" key={f.code}>
                  <header>
                    <div>
                      <span>{stages[f.stage]}</span>
                      <h4>{f.name}</h4>
                    </div>
                    <strong>{finalStatus(f)}</strong>
                  </header>
                  {f.results
                    .filter((r) => r.played || r.awards.length)
                    .map((r) => (
                      <div className="race-final-result" key={r.code}>
                        {r.division && <b>{r.name}</b>}
                        <div>
                          {r.rank != null && (
                            <strong>
                              {r.division ? '分区' : '官方'}第 {r.rank} 名
                              {r.field > 0 ? ' / ' + r.field + ' 支' : ''}
                            </strong>
                          )}
                          <span>
                            {r.qualifying} 场资格赛 · {r.playoffs} 场淘汰赛
                          </span>
                          {r.wins != null && <span>{record(r)}</span>}
                          {r.lastPlayoff && <span>淘汰赛末场 {r.lastPlayoff}</span>}
                        </div>
                        {r.awards.length > 0 && <p>{r.awards.join(' · ')}</p>}
                      </div>
                    ))}
                  <a
                    className="race-text-link"
                    href={eventURL(p.season, f.code)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    FIRST 赛事记录 <ArrowUpRight size={16} />
                  </a>
                </article>
              ))}
              {p.routes.length > 0 && (
                <div className="race-advance-list">
                  <h4>官方晋级记录</h4>
                  {p.routes.map((route) => (
                    <div key={route.source}>
                      <a href={eventURL(p.season, route.source)} target="_blank" rel="noreferrer">
                        {route.from} <ArrowUpRight size={15} />
                      </a>
                      <AdvancementStatus route={route} />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </details>
        );
      })}
    </section>
  );
}
