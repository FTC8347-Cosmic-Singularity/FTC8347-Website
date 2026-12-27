import { ArrowLeftRight, RotateCcw } from 'lucide-react';
import { forecastMatch, isTwoVsTwo, type MatchForecast } from '../../../portal/first-match-model.mjs';
import type { Rating, Team } from './raceData';

const percent = new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 1 });
const positions = ['红方队伍 1', '红方队伍 2', '蓝方队伍 1', '蓝方队伍 2'];

export function MatchOdds({ forecast }: { forecast: MatchForecast }) {
  const { redWin, blueWin, tie, known } = forecast;
  const red = Math.round(redWin * 1000);
  const blue = Math.round(blueWin * 1000);
  return (
    <div className="race-odds">
      <div className="race-odds-labels">
        <span>
          红胜 <b>{percent.format(red / 1000)}</b>
        </span>
        <span>
          平局 <b>{percent.format((1000 - red - blue) / 1000)}</b>
        </span>
        <span>
          蓝胜 <b>{percent.format(blue / 1000)}</b>
        </span>
      </div>
      <div className="race-odds-bar" aria-hidden="true">
        <i style={{ flexGrow: redWin }} />
        <i style={{ flexGrow: tie }} />
        <i style={{ flexGrow: blueWin }} />
      </div>
      {known < 4 && <small>{known}/4 支队伍有实力样本</small>}
    </div>
  );
}

export function MatchSimulation({
  teams,
  ratings,
  lineup,
  choose,
  practice,
}: {
  teams: Team[];
  ratings: Map<number, Rating>;
  lineup: string | null;
  choose: (lineup: number[]) => void;
  practice?: (lineup: number[]) => void;
}) {
  const roster = new Set(teams.map((t) => t.id));
  const values = lineup?.split(',', 4).map(Number) ?? [];
  const seen = new Set<number>();
  const picks = positions.map((_, slot) => {
    const id = values[slot];
    if (!roster.has(id) || seen.has(id)) return 0;
    seen.add(id);
    return id;
  });
  const red = picks.slice(0, 2);
  const blue = picks.slice(2);
  const ready = isTwoVsTwo(red, blue);
  const forecast = ready ? forecastMatch(red, blue, ratings) : null;
  return (
    <section
      className="race-view race-sim"
      id="race-simulation"
      tabIndex={-1}
      aria-labelledby="race-sim-title"
    >
      <div className="race-section-title">
        <h2 id="race-sim-title">2 对 2 模拟</h2>
        <div className="race-sim-actions">
          <button type="button" disabled={!seen.size} onClick={() => choose([...blue, ...red])}>
            <ArrowLeftRight size={16} aria-hidden="true" /> 交换红蓝
          </button>
          <button type="button" disabled={!seen.size} onClick={() => choose([])}>
            <RotateCcw size={16} aria-hidden="true" /> 清空
          </button>
        </div>
      </div>
      {teams.length < 4 ? (
        <p className="race-empty">本站至少需要 4 支已公布的队伍才能模拟。</p>
      ) : (
        <>
          <div className="race-sim-lineup">
            {[0, 2].map((start) => (
              <fieldset key={start} className={start ? 'blue' : 'red'}>
                <legend>{start ? '蓝方' : '红方'}</legend>
                {positions.slice(start, start + 2).map((label, index) => {
                  const slot = start + index;
                  const power = ratings.get(picks[slot])?.index;
                  return (
                    <label key={label}>
                      <span>
                        {label}
                        {picks[slot] > 0 && <small>{power == null ? '样本不足' : '实力 ' + power}</small>}
                      </span>
                      <select
                        aria-label={label}
                        value={picks[slot]}
                        onChange={(event) =>
                          choose(picks.map((id, n) => (n === slot ? Number(event.target.value) : id)))
                        }
                      >
                        <option value={0}>选择队伍</option>
                        {teams.map((team) => (
                          <option
                            key={team.id}
                            value={team.id}
                            disabled={seen.has(team.id) && team.id !== picks[slot]}
                          >
                            {team.id}
                            {team.name ? ' · ' + team.name : ''}
                          </option>
                        ))}
                      </select>
                    </label>
                  );
                })}
              </fieldset>
            ))}
          </div>
          <div className="race-sim-outcome" aria-live="polite">
            {forecast ? (
              <>
                <h3>预计赛果</h3>
                <MatchOdds forecast={forecast} />
                <p>换一支搭档或对手即可比较胜率。模型使用本站最新快照，临场故障和战术配合会影响赛果。</p>
              </>
            ) : (
              <p>
                {ready
                  ? '红蓝双方各需至少一支有实力样本的队伍才能估算。'
                  : '选择四支不同的队伍，胜率会立即更新。'}
              </p>
            )}
            {ready && practice && (
              <button type="button" onClick={() => practice(picks)}>
                带入练习赛
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
