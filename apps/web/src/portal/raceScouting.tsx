import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ClipboardCheck, Download, Minus, Plus } from 'lucide-react';
import type { Feed, Match, Team } from './raceData';

export type Target = { team: number; fixture: string };
export type ScoutRecord = Target & {
  auto: number | null;
  teleop: number | null;
  endgame: number | null;
  reliability: string;
  note: string;
  observer: string;
  revision: number;
  updated: number;
  mine: boolean;
};
const periods = [
  ['auto', '自动'],
  ['teleop', '手动'],
  ['endgame', '结束阶段'],
] as const;
const statuses = { stable: '稳定', intermittent: '中途失常', stopped: '停机' } as const;
const same = (a: Target, b: Target) => a.team === b.team && a.fixture === b.fixture;
const blank = { auto: null, teleop: null, endgame: null, reliability: '', note: '', revision: 0 };
type Draft = Pick<ScoutRecord, 'auto' | 'teleop' | 'endgame' | 'reliability' | 'note' | 'revision'>;
export type ScoutDrafts = Map<string, Draft>;
const fixtureName = (id: string, matches: Match[]) =>
  id === 'pit' ? '赛前访查' : (matches.find((m) => m.key === id)?.label ?? id);

export function useScouting(feed: Feed, enabled: boolean) {
  const [snapshot, set] = useState<{ key: string; rows?: ScoutRecord[]; error?: string }>();
  const [request, retry] = useState(0);
  const key = feed.event ? feed.season + '/' + feed.event.code : '';
  useEffect(() => {
    if (!key || !enabled || !feed.event) return;
    const abort = new AbortController();
    let inFlight = false;
    async function load() {
      if (inFlight || abort.signal.aborted || document.hidden) return;
      inFlight = true;
      try {
        const res = await fetch('/portal/scouting?season=' + feed.season + '&event=' + feed.event!.code, {
          signal: abort.signal,
          cache: 'no-store',
        });
        const body = await res.json();
        if (!res.ok) throw Error(res.status === 401 ? 'auth' : body.error?.message || '无法读取队内侦察记录');
        if (!abort.signal.aborted) set({ key, rows: body.records });
      } catch (error) {
        if (!abort.signal.aborted)
          set((old) => ({
            key,
            rows: (error as Error).message !== 'auth' && old?.key === key ? old.rows : undefined,
            error: (error as Error).message,
          }));
      } finally {
        inFlight = false;
      }
    }
    void load();
    const timer = setInterval(load, 30000);
    document.addEventListener('visibilitychange', load);
    return () => {
      clearInterval(timer);
      abort.abort();
      document.removeEventListener('visibilitychange', load);
    };
  }, [enabled, key, feed.season, feed.event?.code, request]);
  return {
    rows: snapshot?.key === key ? snapshot?.rows : undefined,
    error: snapshot?.key === key ? snapshot?.error : undefined,
    reload: () => retry((n) => n + 1),
    commit(record: ScoutRecord | undefined, target: Target) {
      set((old) => ({
        key,
        rows: [
          ...(record ? [record] : []),
          ...(old?.key === key ? (old.rows ?? []) : []).filter((row) => !row.mine || !same(row, target)),
        ],
      }));
      retry((n) => n + 1);
    },
  };
}

function Stepper({
  label,
  value,
  change,
}: {
  label: string;
  value: number | null;
  change: (n: number | null) => void;
}) {
  return (
    <div className="sc-step">
      <span>{label}</span>
      <div>
        <button
          type="button"
          aria-label={label + '减一'}
          disabled={value == null || value === 0}
          onClick={() => change(Math.max(0, (value ?? 0) - 1))}
        >
          <Minus />
        </button>
        <input
          inputMode="numeric"
          type="number"
          min="0"
          max="999"
          step="1"
          placeholder="未记录"
          aria-label={label + '估分'}
          value={value ?? ''}
          onChange={(e) => change(e.target.value === '' ? null : e.target.valueAsNumber)}
        />
        <button
          type="button"
          aria-label={label + '加一'}
          disabled={value === 999}
          onClick={() => change(Math.min(999, (value ?? 0) + 1))}
        >
          <Plus />
        </button>
      </div>
    </div>
  );
}

function ScoutForm({
  seed,
  stored,
  feed,
  matches,
  current,
  onSave,
  drafts,
}: {
  seed: Target;
  stored?: ScoutRecord;
  feed: Feed;
  matches: Match[];
  current?: Team;
  onSave: (r: ScoutRecord | undefined, target: Target) => void;
  drafts: ScoutDrafts;
}) {
  const key = seed.fixture + ':' + seed.team;
  const [form, reset] = useState<Draft>(() => drafts.get(key) ?? stored ?? blank);
  function edit(value: Draft) {
    drafts.set(key, value);
    reset(value);
  }
  const [status, message] = useState('');
  const [busy, saving] = useState(false);
  const [confirm, deleting] = useState(false);
  const mutex = useRef(false);
  async function save(e: FormEvent, remove = false) {
    e.preventDefault();
    if (mutex.current) return;
    mutex.current = true;
    saving(true);
    message('');
    try {
      const res = await fetch('/portal/scouting', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Portal': '1' },
        body: JSON.stringify({ ...form, ...seed, season: feed.season, event: feed.event!.code, remove }),
      });
      const data = await res.json();
      if (!res.ok) throw Error(data.error?.message || '保存失败，请重试');
      const r = data.record as ScoutRecord | undefined;
      drafts.delete(key);
      reset(r ?? blank);
      onSave(r, seed);
      deleting(false);
      message(remove ? '已删除这条记录' : '已保存，队员现在可以查看');
    } catch (error) {
      message((error as Error).message || '连接中断，内容已保留，可重新保存');
    } finally {
      mutex.current = false;
      saving(false);
    }
  }
  return (
    <form className="sc-form" onSubmit={save}>
      <div className="sc-form-title">
        <b>
          #{seed.team} {current?.name}
        </b>
        <span>{fixtureName(seed.fixture, matches)}</span>
      </div>
      <fieldset disabled={busy}>
        <legend>单机估分</legend>
        <div className="sc-steps">
          {periods.map(([key, label]) => (
            <Stepper
              key={key}
              label={label}
              value={form[key]}
              change={(value) => edit({ ...form, [key]: value })}
            />
          ))}
        </div>
      </fieldset>
      <fieldset disabled={busy} className="sc-reliability">
        <legend>运行状态</legend>
        {Object.entries(statuses).map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={form.reliability === key}
            onClick={() => edit({ ...form, reliability: form.reliability === key ? '' : key })}
          >
            {label}
          </button>
        ))}
      </fieldset>
      <label className="sc-note">
        观察备注
        <textarea
          maxLength={1000}
          rows={2}
          placeholder="例如自动路线、循环方式、防守或掉线"
          value={form.note}
          disabled={busy}
          onChange={(e) => edit({ ...form, note: e.target.value })}
        />
      </label>
      <div className="sc-submit">
        <button className="race-primary" type="submit" disabled={busy}>
          {busy ? '保存中…' : '保存记录'}
        </button>
        {form.revision > 0 && !confirm && (
          <button type="button" disabled={busy} onClick={() => deleting(true)}>
            删除记录
          </button>
        )}
        {confirm && (
          <>
            <button type="button" disabled={busy} onClick={(e) => void save(e, true)}>
              确认删除
            </button>
            <button type="button" disabled={busy} onClick={() => deleting(false)}>
              取消
            </button>
          </>
        )}
        {drafts.has(key) && !busy && (
          <button
            type="button"
            onClick={() => {
              drafts.delete(key);
              reset(stored ?? blank);
              message('');
            }}
          >
            放弃草稿
          </button>
        )}
        <p role="status">{status}</p>
      </div>
    </form>
  );
}

function exportRecords(rows: ScoutRecord[], matches: Match[], event: string) {
  const cell = (value: string | number | null) => {
    const plain = String(value ?? '');
    const safe = /^[\s]*[=+\-@]/.test(plain) ? "'" + plain : plain;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  const columns = [
    ['队号', '场次', '自动估分', '手动估分', '结束阶段估分', '稳定性', '备注', '观察员'],
    ...rows.map((r) => [
      r.team,
      fixtureName(r.fixture, matches),
      r.auto,
      r.teleop,
      r.endgame,
      statuses[r.reliability as keyof typeof statuses] ?? '',
      r.note,
      r.observer,
    ]),
  ];
  const file = new Blob(['\uFEFF', columns.map((row) => row.map(cell).join(',')).join('\r\n')], {
    type: 'text/csv;charset=utf-8',
  });
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = event + '-scouting.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ScoutReadings({ rows, matches }: { rows: ScoutRecord[]; matches: Match[] }) {
  if (!rows.length) return <p>暂无队内记录。</p>;
  const averages = periods.map(([key, name]) => {
    const values = rows.map((r) => r[key]).filter((n): n is number => n !== null);
    return { name, count: values.length, mean: values.reduce((s, n) => s + n, 0) / values.length };
  });
  return (
    <div className="sc-readings">
      <div className="race-metrics">
        {averages.map(({ name, count, mean }) => (
          <div key={name}>
            <span>{name}估分</span>
            <b>{count ? mean.toFixed(1) : '—'}</b>
            <span>{count} 条</span>
          </div>
        ))}
      </div>
      <p>
        {rows.length} 条观察 · {rows.filter((r) => r.reliability === 'stable').length} 条记录为稳定
      </p>
      {rows.slice(0, 12).map((r, i) => (
        <article key={r.fixture + r.updated + i}>
          <b>
            {fixtureName(r.fixture, matches)} · {r.observer}
          </b>
          {r.reliability && <span>{statuses[r.reliability as keyof typeof statuses]}</span>}
          {r.note && <p>{r.note}</p>}
          <div>
            {periods.map(([key, label]) =>
              r[key] == null ? null : (
                <span key={key}>
                  {label} {r[key]}　
                </span>
              ),
            )}
          </div>
        </article>
      ))}
    </div>
  );
}

export function Scouting({
  feed,
  teams,
  state,
  target,
  choose,
  drafts,
}: {
  feed: Feed;
  teams: Team[];
  state: ReturnType<typeof useScouting>;
  target?: Target;
  choose: (t: Target) => void;
  drafts: ScoutDrafts;
}) {
  const all = feed.all ?? [];
  const [search, setSearch] = useState('');
  const match = all.find((m) => m.key === target?.fixture);
  const teamOptions = match
    ? [...match.red, ...match.blue].map((n) => teams.find((t) => t.id === n) ?? { id: n })
    : teams;
  const safe = teamOptions.some((t) => t.id === target?.team)
    ? target
    : teamOptions.length
      ? { team: teamOptions[0].id, fixture: match?.key ?? 'pit' }
      : undefined;
  const rows = state.rows;
  const found =
    rows?.filter(
      (r) =>
        !search ||
        String(r.team).includes(search.trim()) ||
        teams
          .find((t) => t.id === r.team)
          ?.name?.toLowerCase()
          .includes(search.trim().toLowerCase()),
    ) ?? [];
  const stored = rows?.find((r) => r.mine && safe && same(r, safe));
  return (
    <section className="race-view">
      <div className="race-section-title">
        <h2>
          <ClipboardCheck aria-hidden /> 队内侦察
        </h2>
        {rows && (
          <button disabled={!found.length} onClick={() => exportRecords(found, all, feed.event!.code)}>
            <Download size={18} /> 导出记录
          </button>
        )}
      </div>
      {state.error === 'auth' ? (
        <div className="race-empty">
          <p>请用 8347 队员账号登录以查看和填写记录。</p>
          <a className="race-primary" href="/manage?account">
            登录队员账号 ↗
          </a>
        </div>
      ) : !rows ? (
        <p role="status">{state.error || '正在读取队内记录…'}</p>
      ) : (
        <div className="sc-board">
          <div>
            <div className="race-controls">
              <label>
                场次
                <select
                  value={safe?.fixture ?? 'pit'}
                  onChange={(e) => {
                    const m = all.find((v) => v.key === e.target.value);
                    const possible = m ? [...m.red, ...m.blue] : teams.map((t) => t.id);
                    if (possible.length)
                      choose({
                        fixture: e.target.value,
                        team: safe && possible.includes(safe.team) ? safe.team : possible[0],
                      });
                  }}
                >
                  <option value="pit">赛前访查</option>
                  {all.map((m) => (
                    <option key={m.key} value={m.key}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                队伍
                <select
                  value={safe?.team ?? ''}
                  onChange={(e) => choose({ team: Number(e.target.value), fixture: safe?.fixture ?? 'pit' })}
                >
                  {teamOptions.map((t) => (
                    <option key={t.id} value={t.id}>
                      #{t.id} {t.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {safe ? (
              <ScoutForm
                key={safe.team + safe.fixture}
                seed={safe}
                stored={stored}
                drafts={drafts}
                feed={feed}
                matches={all}
                current={teams.find((t) => t.id === safe.team)}
                onSave={state.commit}
              />
            ) : (
              <p>等待赛事发布参赛队伍。</p>
            )}
          </div>
          <aside className="sc-library">
            <h3>已经记录的队伍</h3>
            {state.error && (
              <p role="status">
                {state.error} <button onClick={state.reload}>重试</button>
              </p>
            )}
            <input
              type="search"
              aria-label="筛选侦察队伍"
              placeholder="按队号或队名筛选"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {!found.length && <p>暂无匹配记录。</p>}
            {[...new Set(found.map((r) => r.team))].map((id) => {
              const group = found.filter((r) => r.team === id);
              return (
                <details key={id} open={safe?.team === id || undefined}>
                  <summary>
                    <b>
                      #{id} {teams.find((t) => t.id === id)?.name}
                    </b>
                    <span>{group.length} 条</span>
                  </summary>
                  <ScoutReadings rows={group} matches={all} />
                  {group
                    .filter((r) => r.mine)
                    .map((r) => (
                      <button key={r.fixture} onClick={() => choose(r)}>
                        编辑我的{fixtureName(r.fixture, all)}记录
                      </button>
                    ))}
                </details>
              );
            })}
          </aside>
        </div>
      )}
    </section>
  );
}
