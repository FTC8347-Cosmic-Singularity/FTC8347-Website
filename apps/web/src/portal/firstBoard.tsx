import { ArrowRight, CalendarDays, ListOrdered, Search } from 'lucide-react';
import { hasQualificationResults, labelTime, record, useFirst, type Feed } from './raceData';

export function FirstBoard() {
  const { data } = useFirst<Feed>('', 30000);
  const upcoming = data?.phase !== 'finished' ? data?.matches?.find((m) => !m.score) : undefined;
  const match = upcoming ?? data?.matches?.at(-1);
  const rank = data && hasQualificationResults(data) ? data.ranking : undefined;
  return (
    <section className="race-signal" aria-labelledby="home-competition">
      <h2 id="home-competition">赛事中心</h2>
      <div className="race-home-links">
        <a href="/matches?view=schedule">
          <CalendarDays size={21} aria-hidden />
          <span>
            <b>对阵表</b>
            {match && (
              <small>
                8347 {match.label} · {match.score?.join(' : ') ?? labelTime(match.time)}
              </small>
            )}
          </span>
          <ArrowRight size={20} aria-hidden />
        </a>
        <a href="/matches?view=ratings">
          <ListOrdered size={21} aria-hidden />
          <span>
            <b>排名与预测</b>
            {rank && (
              <small>
                8347 官方第 {rank.rank} 名 · {record(rank)}
              </small>
            )}
          </span>
          <ArrowRight size={20} aria-hidden />
        </a>
        <a href="/matches?team=">
          <Search size={21} aria-hidden />
          <span>
            <b>搜索队伍</b>
          </span>
          <ArrowRight size={20} aria-hidden />
        </a>
      </div>
    </section>
  );
}
