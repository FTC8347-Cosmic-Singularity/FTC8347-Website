import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeftRight, Plus } from 'lucide-react';
import { forecastMatch, type MatchForecast } from '../../../portal/first-match-model.mjs';
import type { Meet, OfficialPractice, PracticeMatch, Rank, Rating, Team } from './raceData';
import { MatchOdds } from './raceSimulation';
import { RankPoints } from './raceQualification';
import './racePractice.css';

type Pair<T> = [T, T];
type RecordData = {
  id: string;
  revision: number;
  mine: boolean;
  date: string;
  event: string | null;
  red: number[];
  blue: number[];
  score: Pair<number> | null;
  auto: Pair<number | null>;
  note: string;
  forecast: MatchForecast | null;
  observer: string;
};
type Draft = {
  id: string;
  revision: number;
  date: string;
  event: string | null;
  lineup: string[];
  score: Pair<string>;
  auto: Pair<string>;
  note: string;
};

const sides = ['红方', '蓝方'] as const;
const defaultHighlights = new Set([8347]);
const day = () => new Intl.DateTimeFormat('sv-SE').format(new Date());
const duo = <T,>(left: T, right: T): Pair<T> => [left, right];
const inputs = (values: Pair<number | null> | null) =>
  duo(String(values?.[0] ?? ''), String(values?.[1] ?? ''));
const number = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 1 });
const percent = new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 1 });
const setPair = (pair: Pair<string>, side: number, value: string) =>
  side ? duo(pair[0], value) : duo(value, pair[1]);

function makeDraft(record: RecordData | undefined, event?: Meet, initialLineup?: string | null): Draft {
  if (record)
    return {
      id: record.id,
      revision: record.revision,
      date: record.date,
      event: record.event,
      lineup: [record.red[0], record.red[1], record.blue[0], record.blue[1]].map((id) => String(id ?? '')),
      score: inputs(record.score),
      auto: inputs(record.auto),
      note: record.note,
    };
  return {
    id: crypto.randomUUID(),
    revision: 0,
    date: day(),
    event: event?.code ?? null,
    lineup:
      initialLineup && /^(?:[1-9]\d*,){3}[1-9]\d*$/.test(initialLineup)
        ? initialLineup.split(',')
        : ['8347', '', '', ''],
    score: ['', ''],
    auto: ['', ''],
    note: '',
  };
}

async function practiceRequest(query: string, body?: object, signal?: AbortSignal) {
  const response = await fetch('/portal/practice' + query, {
    ...(body
      ? {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Portal': '1' },
          body: JSON.stringify(body),
        }
      : { cache: 'no-store' }),
    signal,
  });
  const result = await response.json();
  if (!response.ok) throw Error(response.status === 401 ? 'auth' : result.error || '练习记录读取失败');
  return result;
}

function Scoreline({ score }: { score: RecordData['score'] }) {
  return (
    <span className="practice-scoreline" aria-label={score ? `红方 ${score[0]}，蓝方 ${score[1]}` : '待录分'}>
      {score ? (
        <>
          <b>{score[0]}</b>
          <i aria-hidden>:</i>
          <b>{score[1]}</b>
        </>
      ) : (
        '待录分'
      )}
    </span>
  );
}

function PracticeAnalysis({ rows, teams }: { rows: RecordData[]; teams: Map<number, Team> }) {
  const ids = [...new Set(rows.flatMap(({ red, blue }) => [...red, ...blue]))].sort((a, b) => a - b);
  const [selected, select] = useState<number>();
  const team = selected && ids.includes(selected) ? selected : ids.includes(8347) ? 8347 : ids[0];
  const games = rows.flatMap((record) => {
    const { red, blue, score, auto } = record;
    if (!team || !score || (!red.includes(team) && !blue.includes(team))) return [];
    const side = red.includes(team) ? 0 : 1;
    return [
      {
        date: record.date,
        points: score[side],
        rival: score[1 - side],
        auto: auto[side],
        partner: (side ? blue : red).find((id) => id !== team),
      },
    ];
  });
  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
  const mean = (values: number[]) => (values.length ? number.format(sum(values) / values.length) : '—');
  const won = games.filter(({ points, rival }) => points > rival).length;
  const drawn = games.filter(({ points, rival }) => points === rival).length;
  const autos = games.flatMap(({ auto }) => (auto === null ? [] : [auto]));
  const recent = [...games].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
  const scale = Math.max(1, ...recent.flatMap(({ points, rival }) => [points, rival]));
  const partners = [...new Set(games.flatMap(({ partner }) => (partner === undefined ? [] : [partner])))]
    .map((id) => {
      const matches = games.filter(({ partner }) => partner === id);
      return {
        id,
        count: matches.length,
        win: matches.filter(({ points, rival }) => points > rival).length,
        points: mean(matches.map((match) => match.points)),
        margin: mean(matches.map((match) => match.points - match.rival)),
      };
    })
    .sort((a, b) => b.count - a.count || a.id - b.id);
  return (
    <section className="practice-analysis" aria-labelledby="practice-analysis-title">
      <header>
        <h3 id="practice-analysis-title">队伍表现</h3>
        {ids.length > 0 && (
          <label>
            <span>分析队伍</span>
            <select value={team} onChange={(e) => select(Number(e.target.value))}>
              {ids.map((id) => (
                <option key={id} value={id}>
                  #{id} {teams.get(id)?.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </header>
      {games.length ? (
        <>
          <dl className="practice-stats">
            <div>
              <dt>胜 · 平 · 负</dt>
              <dd>
                {won} · {drawn} · {games.length - won - drawn}
              </dd>
            </div>
            <div>
              <dt>场均联盟总分</dt>
              <dd>{mean(games.map(({ points }) => points))}</dd>
            </div>
            <div>
              <dt>场均净胜分</dt>
              <dd>{mean(games.map(({ points, rival }) => points - rival))}</dd>
            </div>
            <div>
              <dt>场均联盟自动分</dt>
              <dd>{mean(autos)}</dd>
              <span>{autos.length} 场有记录</span>
            </div>
          </dl>
          <details className="practice-trend">
            <summary>最近比分 · {recent.length} 场</summary>
            <ul>
              {recent.map(({ date, points, rival }, index) => (
                <li key={date + '/' + index}>
                  <time dateTime={date}>{date}</time>
                  <div>
                    <meter min={0} max={scale} value={points} aria-label={`己方 ${points} 分`} />
                    <meter min={0} max={scale} value={rival} aria-label={`对手 ${rival} 分`} />
                  </div>
                  <span aria-hidden>
                    {points} : {rival}
                  </span>
                </li>
              ))}
            </ul>
          </details>
          {partners.length > 0 && (
            <details className="practice-partners">
              <summary>搭档对比 · {partners.length} 支</summary>
              <ul>
                {partners.map(({ id, count, win, points, margin }) => (
                  <li key={id}>
                    <b>
                      #{id} {teams.get(id)?.name}
                    </b>
                    <span>
                      {count} 场 · {win} 胜
                    </span>
                    <span>场均 {points} 分</span>
                    <span>平均净胜 {margin} 分</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      ) : (
        <p>录入比分后可查看战绩、得分和搭档表现。</p>
      )}
    </section>
  );
}

type PracticeProps = {
  season: number;
  event?: Meet;
  teams: Map<number, Team>;
  ratings: Map<number, Rating>;
  initialLineup?: string | null;
  highlights?: ReadonlySet<number>;
  refresh?: () => void;
};

function PracticeRankings({
  teams,
  practice,
  official,
  highlights,
}: {
  teams: Map<number, Team>;
  practice: OfficialPractice['standings'];
  official: ReadonlyMap<number, Rank>;
  highlights: ReadonlySet<number>;
}) {
  const [order, setOrder] = useState<'projected' | 'actual' | 'official'>('projected');
  const data = new Map(practice.map((row) => [row.id, row]));
  const projected = practice.some((row) => row.projected !== null);
  const scored = practice.some((row) => row.actual !== null);
  const rows = [...new Set([...data.keys(), ...official.keys()])].map((id) => ({
    id,
    practice: data.get(id),
    projected: data.get(id)?.projected ?? Infinity,
    actual: data.get(id)?.actual ?? Infinity,
    official: official.get(id)?.rank ?? Infinity,
  }));
  rows.sort(
    (a, b) => a[order] - b[order] || a.projected - b.projected || a.official - b.official || a.id - b.id,
  );
  const firstFollowed = rows.find(({ id }) => highlights.has(id))?.id;
  return (
    <section className="practice-rankings" id="practice-rankings" aria-labelledby="practice-rankings-title">
      <div className="practice-official-head">
        <div>
          <h3 id="practice-rankings-title">排名对照</h3>
          {firstFollowed && <a href={`#practice-${firstFollowed}-rank`}>定位 {firstFollowed} ↓</a>}
        </div>
        {rows.length > 0 && (
          <label className="practice-order">
            排序
            <select value={order} onChange={(e) => setOrder(e.target.value as typeof order)}>
              <option value="projected">练习赛预估</option>
              <option value="actual" disabled={!scored}>
                练习赛实绩
              </option>
              <option value="official" disabled={!official.size}>
                官方资格赛
              </option>
            </select>
          </label>
        )}
      </div>
      {projected && (
        <p className="practice-rank-note">
          预估按场均预计积分排序，胜 2 分、平 1 分。已出分场次按实际赛果计入。
        </p>
      )}
      {!scored && <p className="practice-rank-note">FIRST 暂无有效练习赛比分，练习赛实绩待公布。</p>}
      {!official.size && <p className="practice-rank-note">官方资格赛名次将在 FIRST 公布后同步。</p>}
      {rows.length > 0 && (
        <div className="practice-rank-scroll" tabIndex={0} role="region" aria-label="练习赛与资格赛名次">
          <table aria-labelledby="practice-rankings-title">
            <thead>
              <tr>
                <th scope="col">队伍</th>
                <th scope="col" aria-sort={order === 'projected' ? 'ascending' : undefined}>
                  练习赛预估
                </th>
                <th scope="col" aria-sort={order === 'actual' ? 'ascending' : undefined}>
                  练习赛实绩
                </th>
                <th scope="col" aria-sort={order === 'official' ? 'ascending' : undefined}>
                  官方资格赛
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ id, practice: row }) => (
                <tr key={id} id={`practice-${id}-rank`} data-home-team={highlights.has(id) || undefined}>
                  <th scope="row">
                    <b>#{id}</b>
                    <span>{teams.get(id)?.name ?? official.get(id)?.name}</span>
                  </th>
                  <td>
                    {row?.projected != null ? (
                      <>
                        <strong
                          title={
                            row.pointsPerMatch !== null
                              ? number.format(row.pointsPerMatch) + ' 分/场'
                              : undefined
                          }
                        >
                          {row.projected}
                        </strong>
                        <span aria-label={`已计入 ${row.projectedGames} 场，共 ${row.scheduled} 场`}>
                          {row.projectedGames}/{row.scheduled} 场
                        </span>
                      </>
                    ) : row ? (
                      '样本不足'
                    ) : (
                      '—'
                    )}
                  </td>
                  <td>
                    {row?.actual != null ? (
                      <>
                        <strong>{row.actual}</strong>
                        <span>{row.scored} 场已出分</span>
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td>
                    {official.has(id) ? (
                      <>
                        <strong>{official.get(id)?.rank}</strong>
                        {official.get(id)?.averageRP != null && (
                          <span className="practice-qualification-rp">
                            场均 RP <RankPoints rank={official.get(id)} />
                          </span>
                        )}
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function PracticeScoreEditor({
  event,
  match,
  close,
  refresh,
}: {
  event: Meet;
  match: PracticeMatch;
  close: () => void;
  refresh?: () => void;
}) {
  const [score, setScore] = useState(() => inputs(match.score));
  const [access, setAccess] = useState<'loading' | 'member' | 'guest' | 'error'>('loading');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [clearing, setClearing] = useState(false);
  const editing = useRef({
    revision: match.scoreRevision ?? 0,
    red: match.red,
    blue: match.blue,
  });
  const operation = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    practiceRequest('/result', undefined, controller.signal)
      .then(({ canEdit }) => {
        if (!controller.signal.aborted) setAccess(canEdit ? 'member' : 'guest');
      })
      .catch(() => {
        if (!controller.signal.aborted) setAccess('error');
      });
    return () => {
      controller.abort();
      operation.current?.abort();
    };
  }, []);
  async function save(clear = false) {
    if (operation.current || access !== 'member') return;
    const controller = new AbortController();
    operation.current = controller;
    setBusy(true);
    setError('');
    try {
      await practiceRequest(
        '/result',
        {
          season: event.season,
          event: event.code,
          fixture: match.key,
          ...editing.current,
          score: clear ? null : score.map(Number),
        },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      refresh?.();
      close();
    } catch (error) {
      if (!controller.signal.aborted) {
        if ((error as Error).message === 'auth') setAccess('guest');
        else setError((error as Error).message);
      }
    } finally {
      operation.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return (
    <form
      className="practice-score-editor"
      aria-label={match.label + ' 比分'}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      {access === 'loading' && <p role="status">正在核验队员身份…</p>}
      {access === 'error' && <p role="alert">暂时无法核验身份，请关闭后重试。</p>}
      {access === 'guest' && <a href="/manage?account">登录队员账号后录入 ↗</a>}
      {access === 'member' && (
        <>
          <p>保存后，比分将显示在公开对阵卡和练习赛实绩中。</p>
          <div className="practice-score-inputs">
            {sides.map((side, i) => (
              <label key={side}>
                {side}实际总分
                <input
                  type="number"
                  inputMode="numeric"
                  min="0"
                  max="9999"
                  step="1"
                  required
                  disabled={busy}
                  value={score[i]}
                  onChange={(e) => setScore(setPair(score, i, e.target.value))}
                />
              </label>
            ))}
          </div>
        </>
      )}
      <div className="practice-score-actions">
        {access === 'member' && (
          <>
            <button type="submit" className="race-primary" disabled={busy}>
              {busy ? '保存中…' : '保存实际比分'}
            </button>
            {match.scoreSource === 'team' &&
              (clearing ? (
                <button type="button" disabled={busy} onClick={() => void save(true)}>
                  确认撤下比分
                </button>
              ) : (
                <button type="button" disabled={busy} onClick={() => setClearing(true)}>
                  撤下比分
                </button>
              ))}
          </>
        )}
        <button type="button" disabled={busy} onClick={close}>
          关闭
        </button>
      </div>
      {error && (
        <p className="practice-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

function OfficialSchedule({
  event,
  teams,
  source,
  qualificationRanks,
  highlights,
  refresh,
}: {
  event?: Meet;
  teams: Map<number, Team>;
  source?: OfficialPractice;
  qualificationRanks: ReadonlyMap<number, Rank>;
  highlights: ReadonlySet<number>;
  refresh?: () => void;
}) {
  const [editing, edit] = useState<string>();
  if (!event) return <p className="race-empty">选择一站赛事后即可查看 FIRST 练习赛。</p>;
  const matches = source?.matches ?? [];
  const featured = matches.find(({ red, blue }) => [...red, ...blue].some((id) => highlights.has(id)));
  return (
    <section className="practice-official" aria-labelledby="practice-official-title">
      <header className="practice-official-head">
        <div>
          <h3 id="practice-official-title">官方练习赛</h3>
          {matches.length > 0 && (
            <span>
              {matches.length} 场 · {matches.filter(({ score }) => score).length} 场已出分 ·{' '}
              {matches.filter(({ forecast }) => forecast).length} 场有胜率
            </span>
          )}
        </div>
        <nav className="practice-jumps" aria-label="练习赛快捷导航">
          {featured && (
            <a href={'#practice-fixture-' + featured.key}>
              看{highlights.size === 1 ? ' ' + [...highlights][0] + ' ' : '关注队伍'}对阵 ↓
            </a>
          )}
          <a href="#practice-rankings">看排名 ↓</a>
          <a
            href={`https://ftc-events.firstinspires.org/${event.season}/${event.code}/practice`}
            target="_blank"
            rel="noreferrer"
          >
            FIRST 赛程 ↗
          </a>
        </nav>
      </header>
      {source?.stale && matches.length > 0 && (
        <p className="race-notice" role="status">
          FIRST 练习赛暂时无法更新。
        </p>
      )}
      {!matches.length && (
        <p className="race-empty" role="status">
          {source?.stale
            ? 'FIRST 练习赛暂时无法更新。'
            : source?.updated
              ? 'FIRST 尚未发布本站练习赛。'
              : '正在同步 FIRST 练习赛…'}
        </p>
      )}
      {matches.length > 0 && (
        <>
          <p className="practice-official-note">FIRST 自动同步赛程和已公布的比分。队员可以补录现场比分。</p>
          <div className="practice-official-grid">
            {matches.map((match) => {
              const { key, label, time, field, red, blue, score, reliable, forecast, scoreSource } = match;
              const followed = [...new Set([...red, ...blue])].filter((id) => highlights.has(id));
              const winner = score
                ? score[0] === score[1]
                  ? '平局'
                  : score[0] > score[1]
                    ? '红方胜'
                    : '蓝方胜'
                : null;
              return (
                <article
                  key={key}
                  id={'practice-fixture-' + key}
                  className="practice-official-card"
                  data-home-team={followed.length > 0 || undefined}
                >
                  <header>
                    <h4>
                      {label}
                      {followed.length > 0 && (
                        <>
                          {' '}
                          <span className="practice-home-mark">{followed.join(' · ')} 参赛</span>
                        </>
                      )}
                    </h4>
                    <span>
                      {time && <time dateTime={time}>{time.slice(11, 16)}</time>}
                      {field && (
                        <>
                          {time && ' · '}场地 {field}
                        </>
                      )}
                    </span>
                  </header>
                  <div className="practice-official-lineup">
                    {[red, blue].map((alliance, side) => (
                      <div key={side} data-side={side ? 'blue' : 'red'}>
                        <strong>{sides[side]}</strong>
                        {alliance.length ? (
                          <ul>
                            {alliance.map((id, slot) => (
                              <li key={id + '/' + slot} data-home-team={highlights.has(id) || undefined}>
                                <b>#{id}</b> {teams.get(id)?.name}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <span>待公布</span>
                        )}
                      </div>
                    ))}
                  </div>
                  <div className="practice-official-result">
                    {score ? (
                      <div className="practice-final-score">
                        <span>实际比分</span>
                        <Scoreline score={score} />
                        <b>{winner}</b>
                        <span className="practice-result-source">
                          {scoreSource === 'team' ? '队员补录' : 'FIRST 官方'}
                        </span>
                      </div>
                    ) : forecast ? (
                      <MatchOdds forecast={forecast} />
                    ) : (
                      <p>
                        {reliable
                          ? '至少一方缺少有效样本，暂无法估算胜率。'
                          : '阵容不完整或有缺席标记，暂无法估算胜率。'}
                      </p>
                    )}
                    {scoreSource !== 'first' &&
                      red.length > 0 &&
                      blue.length > 0 &&
                      (editing === key ? (
                        <PracticeScoreEditor
                          key={key}
                          event={event}
                          match={match}
                          close={() => edit(undefined)}
                          refresh={refresh}
                        />
                      ) : (
                        <div className="practice-score-actions">
                          {!score && <span>实际比分待公布</span>}
                          <button type="button" onClick={() => edit(key)}>
                            {score ? '更正比分' : '补录比分'}
                          </button>
                        </div>
                      ))}
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}
      <PracticeRankings
        teams={teams}
        practice={source?.standings ?? []}
        official={qualificationRanks}
        highlights={highlights}
      />
    </section>
  );
}

export function Practice(
  props: PracticeProps & { official?: OfficialPractice; qualificationRanks?: ReadonlyMap<number, Rank> },
) {
  const [journal, openJournal] = useState(!!props.initialLineup);
  return (
    <section className="race-view practice" aria-labelledby="practice-title">
      <div className="race-section-title">
        <h2 id="practice-title">练习赛分析</h2>
        <div className="practice-modes" aria-label="练习赛资料">
          <button type="button" aria-pressed={!journal} onClick={() => openJournal(false)}>
            官方对阵
          </button>
          <button type="button" aria-pressed={journal} onClick={() => openJournal(true)}>
            队内复盘
          </button>
        </div>
      </div>
      <div hidden={journal}>
        <OfficialSchedule
          event={props.event}
          teams={props.teams}
          source={props.official}
          qualificationRanks={props.qualificationRanks ?? new Map()}
          highlights={props.highlights ?? defaultHighlights}
          refresh={props.refresh}
        />
      </div>
      {journal && <PracticeJournal {...props} />}
    </section>
  );
}

function PracticeJournal({ season, event, teams, ratings, initialLineup }: PracticeProps) {
  const [snapshot, set] = useState<{ rows?: RecordData[]; error?: string }>({});
  const [draft, setDraft] = useState(() => makeDraft(undefined, event, initialLineup));
  const [active, activate] = useState<string>();
  const [status, report] = useState('');
  const [issue, problem] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, confirmDelete] = useState(false);
  const [request, reload] = useState(0);
  const pending = useRef<AbortController | null>(null);
  const reading = useRef<AbortController | null>(null);
  const editor = useRef<HTMLHeadingElement>(null);
  const { rows, error } = snapshot;
  const record = rows?.find(({ id }) => id === active);
  const fresh = !record;
  const editable = fresh || record.mine;
  const red = draft.lineup.slice(0, 2).filter(Boolean).map(Number);
  const blue = draft.lineup.slice(2).filter(Boolean).map(Number);
  const sameLineup =
    record?.event === draft.event &&
    String(record.red) === String(red) &&
    String(record.blue) === String(blue);
  const forecast =
    sameLineup && record?.forecast
      ? record.forecast
      : draft.event && draft.event === event?.code
        ? forecastMatch(red, blue, ratings)
        : null;
  const result = draft.score.every((value) => value !== '')
    ? duo(Number(draft.score[0]), Number(draft.score[1]))
    : null;
  const resultProbability =
    record?.score && record.forecast
      ? record.score[0] === record.score[1]
        ? record.forecast.tie
        : record.score[0] > record.score[1]
          ? record.forecast.redWin
          : record.forecast.blueWin
      : null;

  useEffect(() => {
    const controller = new AbortController();
    reading.current = controller;
    practiceRequest('?season=' + season, undefined, controller.signal)
      .then(({ records }) => {
        if (!controller.signal.aborted) set({ rows: records });
      })
      .catch((failure: Error) => {
        if (!controller.signal.aborted)
          set((old) => ({ rows: failure.message === 'auth' ? undefined : old.rows, error: failure.message }));
      });
    return () => controller.abort();
  }, [season, request]);

  useEffect(() => () => pending.current?.abort(), []);

  function select(entry?: RecordData) {
    activate(entry?.id);
    setDraft(makeDraft(entry, event));
    problem('');
    report('');
    confirmDelete(false);
    editor.current?.focus();
  }

  async function save(remove = false) {
    if (pending.current) return;
    if (!remove && (draft.score[0] === '') !== (draft.score[1] === '')) {
      problem('请补齐另一方总分，或将两边都留空。');
      return;
    }
    if (!remove && new Set([...red, ...blue]).size !== red.length + blue.length) {
      problem('同一支队伍只能出现一次。');
      return;
    }
    const controller = new AbortController();
    reading.current?.abort();
    pending.current = controller;
    setBusy(true);
    report('');
    problem('');
    try {
      const { record: saved } = await practiceRequest(
        '',
        {
          id: draft.id,
          revision: draft.revision,
          date: draft.date,
          event: draft.event,
          note: draft.note,
          season,
          red,
          blue,
          score: result,
          auto: draft.auto.map((value) => (value === '' ? null : Number(value))),
          remove,
        },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      set((old) => ({
        rows: [
          ...(saved ? [saved as RecordData] : []),
          ...(old.rows ?? []).filter((row) => row.id !== draft.id),
        ],
      }));
      activate(saved?.id);
      setDraft(makeDraft(saved, event));
      confirmDelete(false);
      report(
        saved
          ? saved.score
            ? '比分已保存，分析已更新。'
            : '对阵已保存，可以稍后补录比分。'
          : '练习记录已删除。',
      );
    } catch (failure) {
      if (!controller.signal.aborted)
        problem(
          (failure as Error).message === 'auth' ? '登录已失效，请重新登录。' : (failure as Error).message,
        );
    } finally {
      if (!controller.signal.aborted) {
        pending.current = null;
        setBusy(false);
      }
    }
  }

  return (
    <section className="practice-journal" aria-labelledby="practice-journal-title">
      <div className="race-section-title">
        <h3 id="practice-journal-title">队内练习记录</h3>
        {rows && (
          <button type="button" disabled={busy} onClick={() => select()}>
            <Plus size={18} aria-hidden /> 新建练习
          </button>
        )}
      </div>
      {error === 'auth' ? (
        <div className="race-empty">
          <p>登录队员账号后可录入练习赛、补录比分并查看队内复盘。</p>
          <a className="race-primary" href="/manage?account">
            登录队员账号 ↗
          </a>
        </div>
      ) : !rows ? (
        <div className="race-empty" role="status">
          {error ? (
            <>
              <p>{error}</p>
              <button onClick={() => reload((n) => n + 1)}>重试</button>
            </>
          ) : (
            '正在读取练习记录…'
          )}
        </div>
      ) : (
        <div className="practice-work">
          <form
            className="practice-form"
            onSubmit={(e: FormEvent) => {
              e.preventDefault();
              void save();
            }}
          >
            <div className="practice-form-title">
              <h3 ref={editor} tabIndex={-1}>
                {fresh ? '录入练习' : editable ? '编辑练习' : '练习详情'}
              </h3>
              {!fresh && <span>{record.observer} 记录</span>}
            </div>
            <fieldset className="practice-fields" disabled={busy || !editable}>
              <label className="practice-date">
                练习日期
                <input
                  type="date"
                  required
                  min="2000-01-01"
                  max="2099-12-31"
                  value={draft.date}
                  onChange={(e) => setDraft({ ...draft, date: e.target.value })}
                />
              </label>
              <div className="race-sim-lineup practice-lineup">
                {sides.map((side, i) => (
                  <fieldset key={side} className={i ? 'blue' : 'red'}>
                    <legend>{side}</legend>
                    <div className="practice-inputs">
                      {[0, 1].map((position) => {
                        const index = 2 * i + position;
                        return (
                          <label key={position}>
                            {side}队号 {position + 1}
                            <input
                              type="number"
                              inputMode="numeric"
                              min="1"
                              max={Number.MAX_SAFE_INTEGER}
                              step="1"
                              required={position === 0}
                              value={draft.lineup[index]}
                              placeholder={position ? '选填' : '输入队号'}
                              list="practice-roster"
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  lineup: draft.lineup.map((v, slot) =>
                                    slot === index ? e.target.value : v,
                                  ),
                                })
                              }
                            />
                          </label>
                        );
                      })}
                      <label>
                        {side}总分
                        <input
                          type="number"
                          inputMode="numeric"
                          min="0"
                          max="9999"
                          step="1"
                          placeholder="待录分"
                          value={draft.score[i]}
                          onChange={(e) =>
                            setDraft({ ...draft, score: setPair(draft.score, i, e.target.value) })
                          }
                        />
                      </label>
                      <label>
                        {side}自动分
                        <input
                          type="number"
                          inputMode="numeric"
                          min="0"
                          max="9999"
                          step="1"
                          placeholder="选填"
                          value={draft.auto[i]}
                          onChange={(e) =>
                            setDraft({ ...draft, auto: setPair(draft.auto, i, e.target.value) })
                          }
                        />
                      </label>
                    </div>
                  </fieldset>
                ))}
              </div>
              {editable && (
                <button
                  className="practice-swap"
                  type="button"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      lineup: [...draft.lineup.slice(2), ...draft.lineup.slice(0, 2)],
                      score: duo(draft.score[1], draft.score[0]),
                      auto: duo(draft.auto[1], draft.auto[0]),
                    })
                  }
                >
                  <ArrowLeftRight size={16} aria-hidden /> 交换红蓝
                </button>
              )}
              <label className="practice-note">
                复盘备注
                <textarea
                  rows={2}
                  maxLength={1000}
                  value={draft.note}
                  placeholder="战术、故障或下轮要验证的调整"
                  onChange={(e) => setDraft({ ...draft, note: e.target.value })}
                />
              </label>
            </fieldset>
            <datalist id="practice-roster">
              {[...teams.values()].map(({ id, name }) => (
                <option value={id} label={name} key={id} />
              ))}
            </datalist>
            <div className="practice-preview">
              {result && <Scoreline score={result} />}
              {forecast ? (
                <div>
                  <h4>{sameLineup && record?.forecast ? '录分前预测' : '当前对阵估算'}</h4>
                  <MatchOdds forecast={forecast} />
                  {resultProbability !== null && sameLineup && (
                    <p>实际赛果在录分前预测中的概率为 {percent.format(resultProbability)}。</p>
                  )}
                </div>
              ) : (
                !result && <p>两边各填两支队伍且双方都有实力样本时，可查看胜平负概率。</p>
              )}
            </div>
            {editable && (
              <div className="practice-actions">
                <button className="race-primary" disabled={busy} type="submit">
                  {busy ? '正在保存…' : result ? '保存比分' : '保存对阵'}
                </button>
                {!fresh &&
                  (confirm ? (
                    <>
                      <button type="button" disabled={busy} onClick={() => void save(true)}>
                        确认删除
                      </button>
                      <button type="button" disabled={busy} onClick={() => confirmDelete(false)}>
                        取消删除
                      </button>
                    </>
                  ) : (
                    <button type="button" disabled={busy} onClick={() => confirmDelete(true)}>
                      删除记录
                    </button>
                  ))}
              </div>
            )}
            {issue && (
              <p className="practice-error" role="alert">
                {issue}
              </p>
            )}
            {status && (
              <p className="practice-status" role="status">
                {status}
              </p>
            )}
          </form>
          <aside className="practice-side" aria-label="练习记录与分析">
            <section className="practice-history" aria-labelledby="practice-history-title">
              <header>
                <h3 id="practice-history-title">本赛季练习 · {rows.length} 场</h3>
                <button type="button" disabled={busy} onClick={() => reload((n) => n + 1)}>
                  刷新
                </button>
              </header>
              {error && <p role="status">{error}</p>}
              {!rows.length && <p>保存一场对阵后，就可以在这里补录比分和查看复盘。</p>}
              <ul>
                {[...rows]
                  .sort((a, b) => b.date.localeCompare(a.date))
                  .map((entry) => (
                    <li key={entry.id}>
                      <button
                        type="button"
                        aria-pressed={entry.id === active}
                        disabled={busy}
                        onClick={() => select(entry)}
                      >
                        <time dateTime={entry.date}>{entry.date}</time>
                        <Scoreline score={entry.score} />
                        <span className="practice-history-teams">
                          <b>{entry.red.map((id) => '#' + id).join(' · ')}</b>
                          <i>对</i>
                          <b>{entry.blue.map((id) => '#' + id).join(' · ')}</b>
                        </span>
                      </button>
                    </li>
                  ))}
              </ul>
            </section>
            <PracticeAnalysis rows={rows} teams={teams} />
          </aside>
        </div>
      )}
    </section>
  );
}
