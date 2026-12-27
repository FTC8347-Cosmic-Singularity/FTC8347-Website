import { Selection } from './selection';
import { MechanismSketch } from './mechanism';
import { CopyLink, useCopyReceipt, DownloadAction } from './transfers';
import { saveFile } from './downloads';
import { geometry, serializeDxf, type Geometry } from './beltGeometry';
import beltGeometrySource from './beltGeometry.ts?raw';
import { useEffect, useState, useRef, type PointerEvent as ReactPointer } from 'react';
import { ArrowDown, ArrowRight, ArrowUpRight, Check, Pause, Play, RotateCcw } from 'lucide-react';
import type { Entry, PageProps } from './model';
import './engineering.css';

function publicUrl(value?: string) {
  if (!value) return;
  try {
    if (value.startsWith('https://')) return new URL(value).href;
    if (value.startsWith('/files/') && !value.includes('\\')) {
      const url = new URL(value, location.origin);
      if (url.pathname.startsWith('/files/')) return value;
    }
  } catch {
    return;
  }
}

function Photo({ entry }: { entry: Entry }) {
  const src = publicUrl(entry.image);
  const [failed, setFailed] = useState('');
  if (!src) return null;
  return (
    <a className="eng-photo" href={src} aria-label={'查看原图 · ' + entry.title}>
      {failed === src ? (
        '图片未能加载，查看原图'
      ) : (
        <img src={src} alt={entry.title} loading="lazy" onError={() => setFailed(src)} />
      )}
    </a>
  );
}

function ArchiveLinks({ items, selected }: { items: Entry[]; selected: Entry }) {
  const path = selected.kind === 'season' ? '/seasons/' : '/tool/';
  if (items.length === 1) return null;
  return (
    <div className="eng-options segments">
      {items.map((item) => (
        <a
          key={item.id}

          aria-current={item.id === selected.id ? 'page' : undefined}
          href={path + encodeURIComponent(item.id)}
        >
          {item.category && item.category + ' '}
          {item.title}
        </a>
      ))}
    </div>
  );
}

function Missing({ section }: { section: 'seasons' | 'tool' }) {
  return (
    <div className="stack">
      <p>这份内容尚未公开，或已从档案中移除。</p>
      <div>
        <a className="btn ink" href={'/' + section}>
          {section === 'tool' ? '查看开源工具' : '查看赛季档案'}
        </a>
      </div>
    </div>
  );
}

function Results({ results, season, events }: { results: Entry[]; season: Entry; events: Entry[] }) {
  return (
    <section className="piece season-section" id="season-results">
      <div className="split">
        <h2>赛事与成绩</h2>
        {publicUrl(season.extra) && (
          <a className="eng-link" href={publicUrl(season.extra)}>
            官方赛季档案 <ArrowUpRight size={20} />
          </a>
        )}
      </div>
      <ul className="eng-results">
        {results.map((result) => {
          const url = publicUrl(result.url);
          const event = url && events.find((item) => item.url === result.url);
          const title =
            event && result.title.endsWith('...') && event.title.startsWith(result.title.slice(0, -3))
              ? event.title
              : result.title;
          return (
            <li key={result.id}>
              <strong>
                {event && event.date && (
                  <a className="eng-schedule" href={'/events/' + encodeURIComponent(event.id)}>
                    {event.date} · {event.title === title ? '查看赛程' : event.title}
                  </a>
                )}
                {url ? (
                  <a href={url}>
                    {title} <ArrowUpRight size={18} />
                  </a>
                ) : (
                  result.title
                )}
              </strong>
              {result.body && (
                <span>
                  {publicUrl(result.extra) ? (
                    <a href={publicUrl(result.extra)}>
                      {result.body} <ArrowUpRight size={18} />
                    </a>
                  ) : (
                    result.body
                  )}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// Reading prompts only. These describe ways to compare records, never team results.
const stages = new Map([
  [
    'intake',
    {
      label: '收集',
      question: '从正面和侧面接近时，哪一版更容易把比赛道具收入机内？可以比较相同尝试次数下的成功次数。',
    },
  ],
  [
    'transfer',
    { label: '传送', question: '从入口到出口，道具在哪一段容易停住？可以对照连续传送时的用时和卡滞次数。' },
  ],
  [
    'shooter',
    { label: '发射', question: '在相同位置重复测试，两版的落点有多分散？可以把每次落点标在同一张图上。' },
  ],
]);

function StageIcon({ stage }: { stage: string }) {
  return (
    <svg viewBox="0 0 112 56" aria-hidden="true" stroke="currentColor" fill="none" strokeWidth="3">
      {stage === 'intake' ? (
        <>
          <path d="M6 4 62 16H106M6 52 62 40H106" strokeWidth="5" />
          <circle cx="32" cy="28" r="11" fill="currentColor" />
          <path d="M56 28H96m-8-8 8 8-8 8" />
        </>
      ) : stage === 'transfer' ? (
        <>
          <path d="M4 4H108M4 52H108" strokeWidth="5" />
          <circle cx="54" cy="28" r="11" fill="currentColor" />
          <path d="M4 28H36M69 28H103m-8-8 8 8-8 8" />
        </>
      ) : stage === 'shooter' ? (
        <>
          <path d="M4 28H34L52 18M4 53H42L62 42" strokeWidth="5" />
          <circle cx="64" cy="26" r="10" fill="currentColor" />
          <path d="M78 18Q94 9 107 9l-8-6m8 6-7 8" />
        </>
      ) : (
        <path d="M12 28H100M56 6V50M36 28a20 20 0 1 0 40 0a20 20 0 1 0-40 0" />
      )}
    </svg>
  );
}

function Comparison({
  robots,
  mechanisms,
  initial,
}: {
  robots: Entry[];
  mechanisms: Entry[];
  initial?: Entry;
}) {
  const group = (item: Entry) => (item.category?.trim() || item.title).toLowerCase();
  const groups = new Map(mechanisms.map((item) => [group(item), item.category?.trim() || item.title]));
  const [choice, setChoice] = useState(() => {
    const id = new URLSearchParams(location.search).get('part');
    const selected = mechanisms.find((m) => m.id === id);
    return selected ? group(selected) : initial?.kind === 'mechanism' ? group(initial) : '';
  });
  function choose(key: string) {
    const item = mechanisms.find((m) => group(m) === key);
    if (!item) return;
    setChoice(key);
    const next = new URL(location.href);
    next.searchParams.set('part', item.id);
    history.replaceState(history.state, '', next);
  }
  const active = groups.has(choice) ? choice : [...groups.keys()][0];
  const stage = stages.get(active);
  const parts = robots.map((robot) =>
    mechanisms.find((item) => item.related === robot.id && group(item) === active),
  );
  const recorded = parts.some(
    (part) => part && (publicUrl(part.image) || part.body || part.extra || publicUrl(part.url)),
  );
  const hasOverview = robots.some(
    (robot) => robot.body || robot.extra || robot.tags?.length || publicUrl(robot.image),
  );
  return (
    <>
      {groups.size > 0 && (
        <Selection className="eng-stages" label="选择对比机构">
          {[...groups].map(([key, label]) => (
            <button key={key} type="button" aria-pressed={active === key} onClick={() => choose(key)}>
              <StageIcon stage={key} />
              <span>{label}</span>
              {stages.get(key)?.label}
            </button>
          ))}
        </Selection>
      )}
      {!recorded && !hasOverview ? (
        <div className="version-list" aria-label="机器人版本">
          {robots.map((robot) => (
            <strong key={robot.id}>{robot.title}</strong>
          ))}
        </div>
      ) : (
        <div className="eng-scroll" tabIndex={robots.length > 2 ? 0 : undefined}>
          <table
            className="eng-table"
            aria-label={(groups.get(active) || '机器人') + ' · 版本对比'}
            style={{ minWidth: robots.length * 8 + 'rem' }}
          >
            <thead>
              <tr>
                {robots.map((robot) => (
                  <th scope="col" key={robot.id}>
                    {robot.title}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {hasOverview && (
                <tr>
                  {robots.map((robot) => (
                    <td key={robot.id}>
                      <Photo entry={robot} />
                      {robot.body && <p>{robot.body}</p>}
                      {robot.extra && <p>{robot.extra}</p>}
                      {!!robot.tags?.length && (
                        <ul>
                          {robot.tags.map((tag, i) => (
                            <li key={i}>{tag}</li>
                          ))}
                        </ul>
                      )}
                    </td>
                  ))}
                </tr>
              )}
              {parts.some((part) => publicUrl(part?.image)) && (
                <tr>
                  {robots.map((robot, i) => (
                    <td key={robot.id}>
                      {parts[i] && publicUrl(parts[i]?.image) ? <Photo entry={parts[i]} /> : '暂无机构图片'}
                    </td>
                  ))}
                </tr>
              )}
              {recorded &&
                (['body', 'extra'] as const).map((field) => (
                  <tr key={field}>
                    {robots.map((robot, i) => (
                      <td key={robot.id}>
                        <strong>{field === 'body' ? '改动理由' : '测试结果'}</strong>
                        <p>{parts[i]?.[field] || '尚未公开'}</p>
                      </td>
                    ))}
                  </tr>
                ))}
              {parts.some((part) => publicUrl(part?.url)) && (
                <tr>
                  {robots.map((robot, i) => (
                    <td key={robot.id}>
                      {publicUrl(parts[i]?.url) && (
                        <a className="eng-link" href={publicUrl(parts[i]?.url)}>
                          查看机构记录 <ArrowUpRight size={18} />
                        </a>
                      )}
                    </td>
                  ))}
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      {active && !recorded && (
        <div className="eng-guide">
          {stage && <MechanismSketch key={active} stage={active} />}
          <div className="eng-question" role="status">
            <strong key={active}>
              {groups.get(active)}
              {stage ? ' · ' + stage.label : ''}
            </strong>
            <div>
              {stage && <p>{stage.question}</p>}
              <p>该机构的图片、改动理由和测试结果尚未公开。</p>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function Seasons({ items, slug }: PageProps) {
  const seasons = items
    .filter((item) => item.kind === 'season')
    .sort((a, b) => (b.category || '').localeCompare(a.category || ''));
  if (!seasons.length) return <p className="copy">暂无公开赛季档案。</p>;
  const requested = items.find((item) => item.id === slug);
  const parent =
    requested?.kind === 'mechanism'
      ? items.find((item) => item.kind === 'robot' && item.id === requested.related)
      : requested;
  const seasonId = parent?.kind === 'robot' || parent?.kind === 'result' ? parent.related : slug;
  const season = slug ? seasons.find((item) => item.id === seasonId) : seasons[0];
  if (!season) return <Missing section="seasons" />;
  const robots = items.filter((item) => item.kind === 'robot' && item.related === season.id);
  const mechanisms = items.filter(
    (item) => item.kind === 'mechanism' && robots.some((robot) => item.related === robot.id),
  );
  const docs = [season, ...robots].filter((item) => publicUrl(item.url));
  const results = items.filter((item) => item.kind === 'result' && item.related === season.id);
  const events = items.filter((item) => item.kind === 'event' && item.related === season.id);
  const hasResults = results.length > 0 || Boolean(publicUrl(season.extra));
  const notes = robots.some((robot) => robot.id === 'orion-v1')
    ? items.find((item) => item.kind === 'resource' && item.id === 'feishu-engineering-notes')
    : undefined;
  const seasonImage = publicUrl(season.image);
  const robotWithImage = robots.find((robot) => publicUrl(robot.image));
  const imageEntry = seasonImage ? season : robotWithImage;
  const officialAwards = results.filter(
    (item) =>
      item.body &&
      /^https:\/\/ftc-events\.firstinspires\.org\/\d{4}\/awards(?:[?#]|$)/.test(item.extra ?? ''),
  );
  return (
    <div className="eng fd-seasons">
      <nav aria-label="赛季">
        {seasons.map((s) => (
          <a
            key={s.id}
            href={'/seasons/' + encodeURIComponent(s.id)}
            aria-current={s === season ? 'page' : undefined}
          >
            <b>{s.category}</b> {s.title}
          </a>
        ))}
      </nav>
      <article>
        <header className={robots.length ? 'season-story' : 'season-story season-story-results'}>
          <div className="season-story-copy">
            {(season.category || season.date) && (
              <p className="season-year">{season.category || season.date}</p>
            )}
            <h2>{season.title}</h2>
            {season.category && season.date && season.date !== season.category && <p>{season.date}</p>}
            {!!robots.length && (
              <p className="season-robots">{robots.map((robot) => robot.title).join(' · ')}</p>
            )}
            {season.body ? (
              <p className="season-description">{season.body}</p>
            ) : notes ? (
              <p className="season-description">ORION I 用同一条球路收集、传送和发射花粉球。</p>
            ) : null}
            <div className="season-story-links">
              {robots.length > 0 && (
                <a href="#season-comparison">
                  机构对照 <ArrowRight size={19} aria-hidden />
                </a>
              )}
              {hasResults && (
                <a href="#season-results">
                  赛事与成绩 <ArrowRight size={19} aria-hidden />
                </a>
              )}
              <a href="/matches">
                官方赛事中心 <ArrowUpRight size={18} aria-hidden />
              </a>
            </div>
          </div>
          {imageEntry ? (
            <figure className="season-subject">
              <Photo entry={imageEntry} />
              {imageEntry !== season && <figcaption>{imageEntry.title}</figcaption>}
            </figure>
          ) : notes ? (
            <figure className="season-subject">
              <a
                href={'/resources/' + encodeURIComponent(notes.id)}
                className="season-archive-photo"
                aria-label="阅读 ORION I 整车机械设计工程笔记"
              >
                <img
                  src="/mech/orion-i.webp"
                  alt="ORION I 整车实物，带蓝色支臂和白色取球铲"
                  width={1324}
                  height={907}
                />
              </a>
              <figcaption>ORION I 整车实拍 · 工程笔记</figcaption>
            </figure>
          ) : officialAwards.length > 0 ? (
            <p className="season-award-summary">
              <strong>{officialAwards.length}</strong>
              <span>项 FIRST 获奖记录</span>
            </p>
          ) : null}
        </header>
        {!!robots.length && (
          <section className="season-section season-compare" id="season-comparison">
            <h3>机构对照</h3>
            <Comparison key={season.id} robots={robots} mechanisms={mechanisms} initial={requested} />
          </section>
        )}
        {hasResults && <Results results={results} season={season} events={events} />}
        <div className="fd-steps">
          {docs.map((d) => (
            <a key={d.id} href={publicUrl(d.url)}>
              {d.title} 工程文档 ↗
            </a>
          ))}
          <a href="/resources">浏览公开资料 ↗</a>
          <a href={'/community/question?ref=' + encodeURIComponent(season.id)}>向战队提问 ↗</a>
        </div>
      </article>
    </div>
  );
}

const sample = { left: 80, right: 48, distance: 160, thickness: 6 };
const fields = [
  ['left', '左轮直径', 20, 96],
  ['right', '右轮直径', 20, 96],
  ['distance', '中心距', 100, 240],
  ['thickness', '皮筋厚度', 1, 12],
] as const;

const steps = [
  ['生成前', '先布置两轮。拖动右轮或调整中心距。'],
  ['外切线', '四个切点连接直线和轮缘圆弧。'],
  ['生成后', '红色为皮筋轮廓，虚线为中心线。'],
];

function Dimension({
  field,
  value,
  update,
}: {
  field: (typeof fields)[number];
  value: number;
  update: (value: number) => void;
}) {
  const [key, label, min, max] = field;
  const [draft, setDraft] = useState<string | null>(null);
  const number = Number(draft);
  const invalid = draft !== null && (!Number.isInteger(number) || number < min || number > max);
  return (
    <div className="eng-dimension">
      <div className="eng-dimension-head">
        <label htmlFor={'belt-' + key}>{label}</label>
        <div className="eng-unit">
          <input
            id={'belt-' + key}
            type="number"
            inputMode="numeric"
            min={min}
            max={max}
            step={1}
            value={draft ?? value}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? 'belt-limit-' + key : undefined}
            onChange={(event) => {
              setDraft(event.target.value);
              const next = event.target.valueAsNumber;
              if (Number.isInteger(next) && next >= min && next <= max) update(next);
            }}
            onBlur={() => setDraft(null)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === 'Escape') event.currentTarget.blur();
            }}
          />
          <span aria-hidden="true">mm</span>
        </div>
      </div>
      <input
        aria-label={label + '滑块'}
        aria-valuetext={value + ' 毫米'}
        type="range"
        min={min}
        max={max}
        value={value}
        onChange={(event) => update(event.target.valueAsNumber)}
      />
      {invalid && (
        <p id={'belt-limit-' + key} className="eng-limit" role="status">
          请输入 {min}–{max} 毫米之间的整数。
        </p>
      )}
    </div>
  );
}

// The viewBox is centered between both shafts. One drawing unit of
// horizontal travel on the right therefore changes the spacing by two.
function Shaft({ value, change }: { value: number; change: (n: number) => void }) {
  const drag = useRef<{ id: number; x: number; before: number; ratio: number } | null>(null);
  const clamp = (n: number) => Math.max(100, Math.min(240, Math.round(n)));
  const handle = useRef<SVGGElement>(null);
  const latest = useRef(change);
  latest.current = change;
  useEffect(() => {
    function cancel() {
      const session = drag.current;
      if (!session) return;
      drag.current = null;
      if (handle.current?.hasPointerCapture(session.id)) handle.current.releasePointerCapture(session.id);
      latest.current(session.before);
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') cancel();
    }
    const controller = new AbortController();
    const { signal } = controller;
    window.addEventListener('blur', cancel, { signal });
    window.addEventListener('keydown', escape, { signal });
    document.addEventListener('visibilitychange', cancel, { signal });
    handle.current?.addEventListener('lostpointercapture', cancel, { signal });
    handle.current?.addEventListener('pointercancel', cancel, { signal });
    return () => controller.abort();
  }, []);
  function update(event: ReactPointer<SVGGElement>) {
    const session = drag.current;
    if (!session || session.id !== event.pointerId) return;
    change(clamp(session.before + (event.clientX - session.x) * session.ratio));
  }
  return (
    <g
      tabIndex={0}
      ref={handle}
      className="drag-hub"
      role="slider"
      aria-label="右轮位置"
      aria-valuenow={value}
      aria-valuemin={100}
      aria-valuemax={240}
      aria-valuetext={value + ' 毫米'}
      transform={`translate(${value} 0)`}
      onPointerDown={(e) => {
        if (drag.current || !e.isPrimary || e.button !== 0) return;
        const scale = e.currentTarget.getScreenCTM()?.a;
        if (!scale) return;
        drag.current = { id: e.pointerId, x: e.clientX, before: value, ratio: 2 / scale };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={update}
      onPointerUp={(e) => {
        if (drag.current?.id !== e.pointerId) return;
        update(e);
        drag.current = null;
        e.currentTarget.releasePointerCapture(e.pointerId);
      }}
      onKeyDown={(e) => {
        if (drag.current) return;
        const values: Record<string, number> = {
          ArrowLeft: value - 1,
          ArrowDown: value - 1,
          ArrowRight: value + 1,
          ArrowUp: value + 1,
          Home: 100,
          End: 240,
          PageUp: value + 10,
          PageDown: value - 10,
        };
        if (!Object.hasOwn(values, e.key)) return;
        e.preventDefault();
        change(clamp(values[e.key]));
      }}
    >
      <title>左右拖动，调整中心距</title>
      <circle r={34} fill="transparent" />
      <circle r={10} className="hub-mark" />
      <path d="M-6 0H6M-3 -3 -6 0 -3 3M3 -3 6 0 3 3" stroke="white" strokeWidth={1.4} fill="none" />
    </g>
  );
}

function Drawing({ shape, step, move }: { shape: Geometry; step: number; move: (n: number) => void }) {
  const { a, b, distance, inner, outer, middle } = shape;
  return (
    <svg viewBox={[-(376 - distance) / 2, -72, 376, 144].join(' ')} role="group" aria-label="皮筋几何预览">
      <path d={'M -70 0 H ' + (distance + 70)} stroke="#68656b" strokeDasharray="8 3 2 3" strokeWidth=".6" />
      {[
        [0, a],
        [distance, b],
      ].map(([cx, r]) => (
        <g key={cx} transform={'translate(' + cx + ' 0)'}>
          <circle r={r} fill="#313a44" stroke="white" strokeWidth="1" />
          <circle r={r * 0.77} fill="#111820" stroke="#acbdcd" strokeWidth=".6" />
          <circle r={r * 0.37} fill="#313a44" stroke="#acbdcd" strokeWidth=".6" />
          <path d="M-6 0H6M0-6V6" stroke="white" strokeWidth=".9" />
        </g>
      ))}
      {step === 1 && (
        <g className="belt-tangents" fill="var(--panel-accent)" stroke="var(--panel-accent)">
          <path pathLength="1" d={inner.lines} strokeWidth="1.7" />
          {[-1, 1].map((sign) => (
            <g key={sign}>
              <circle cx={inner.x} cy={sign * inner.y} r="2.5" />
              <circle cx={inner.u} cy={sign * inner.v} r="2.5" />
            </g>
          ))}
        </g>
      )}
      {step === 2 && (
        <>
          <path
            d={outer.path + ' ' + inner.path}
            fillRule="evenodd"
            fill="var(--panel-accent)"
            stroke="var(--panel-accent)"
            strokeWidth=".2"
          />
          <path d={middle.path} fill="none" stroke="#fff0e7" strokeWidth=".55" strokeDasharray="4 3" />
        </>
      )}
      <Shaft value={distance} change={move} />
    </svg>
  );
}

function BandPreview({ intro }: { intro?: string }) {
  const [params, setParams] = useState(() => {
    const query = new URLSearchParams(location.search);
    const sizes = { ...sample };
    for (const [key, , min, max] of fields) {
      const value = Number(query.get(key));
      if (Number.isInteger(value) && value >= min && value <= max) sizes[key] = value;
    }
    return sizes;
  });
  const [step, setStep] = useState(2);
  const [playing, setPlaying] = useState(false);
  const clipboard = useCopyReceipt();
  const link = new URLSearchParams();
  for (const [key] of fields) link.set(key, String(params[key]));
  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => {
      setStep(step + 1);
      if (step + 1 === steps.length - 1) setPlaying(false);
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [playing, step]);
  function selectStep(index: number) {
    setPlaying(false);
    setStep(index);
  }
  const shape = geometry(params);
  return (
    <>
      <div className="eng-demo row">
        {intro && <p className="copy">{intro}</p>}
        <button
          type="button"
          className="eng-link"
          onClick={() => {
            if (step === steps.length - 1) setStep(0);
            setPlaying(!playing);
          }}
        >
          {playing ? <Pause size={18} /> : <Play size={18} />}
          {playing ? '暂停操作演示' : step === 1 ? '继续操作演示' : '播放操作演示'}
        </button>
      </div>
      <a className="belt-dimensions-link" href="#belt-dimensions">
        调整尺寸 <ArrowDown size={17} aria-hidden />
      </a>
      <div className="eng-workbench" data-station="belt">
        <div className="eng-drawing">
          <div className="eng-readout">
            <strong>中心线长度</strong>
            <span>
              {shape.length.toFixed(1)} <b>mm</b>
            </span>
          </div>
          <Drawing
            shape={shape}
            step={step}
            move={(distance) => {
              setPlaying(false);
              setParams((p) => ({ ...p, distance }));
            }}
          />
          <fieldset className="eng-steps" aria-label="查看生成过程">
            {steps.map(([title], index) => (
              <label key={title}>
                <input
                  type="radio"
                  name="band-stage"
                  checked={step === index}
                  onChange={() => selectStep(index)}
                />
                <span className="eng-stage-label">
                  {title}
                  <Check size={16} aria-hidden />
                </span>
              </label>
            ))}
          </fieldset>
          <p role="status">{steps[step][1]}</p>
        </div>
        <div className="eng-controls" id="belt-dimensions" tabIndex={-1}>
          <div className="row">
            <h3>尺寸参数</h3>
            <button
              type="button"
              className="eng-link"
              onClick={() => {
                setParams(sample);
                selectStep(2);
              }}
            >
              <RotateCcw size={18} /> 重置
            </button>
          </div>
          {fields.map((field) => {
            const [key] = field;
            return (
              <Dimension
                key={key}
                field={field}
                value={params[key]}
                update={(value) => {
                  setPlaying(false);
                  setParams((current) => ({ ...current, [key]: value }));
                }}
              />
            );
          })}
          <DownloadAction
            className="btn"
            caption="下载皮筋轮廓 DXF"
            filename="皮筋轮廓 DXF"
            generate={() => saveFile('rubber-band-mm.dxf', serializeDxf(shape))}
          />
          <div className="belt-share">
            <CopyLink
              clipboard={clipboard}
              id="dimensions"
              title="当前尺寸"
              caption="复制尺寸链接"
              href={'/tool/rubber-band?' + link}
            />
          </div>
        </div>
      </div>
    </>
  );
}

export function Tool({ items, slug }: PageProps) {
  const tools = items.filter((item) => item.kind === 'tool');
  if (!tools.length) return <p className="copy">暂无公开工具。</p>;
  const tool = slug ? tools.find((item) => item.id === slug) : tools[0];
  if (!tool) return <Missing section="tool" />;
  const url = publicUrl(tool.url);
  return (
    <div className="eng fd-tool">
      <ArchiveLinks items={tools} selected={tool} />
      <div className="fd-season-name">
        <h2>{tool.title}</h2>
        <a href={'/community/feedback?ref=' + encodeURIComponent(tool.id)}>反馈问题 ↗</a>
      </div>
      <Photo entry={tool} />
      {tool.id === 'rubber-band' ? (
        <>
          <BandPreview key={tool.id} intro={tool.body} />
          <div className="fd-method">
            <h3>在 Onshape 中使用</h3>
            <div>
              <p>
                中心线按两轮外切路径计算，未计入拉伸和预紧量。将 DXF 插入 Onshape
                草图，单位选毫米，两条闭合轮廓之间为皮筋截面。
              </p>
              <div className="fd-steps">
                {items.some((i) => i.id === 'open-belt-fs') && (
                  <>
                    <a href="/resources/open-belt-fs">FeatureScript 安装与使用 ↗</a>
                    <DownloadAction
                      className="btn outline"
                      href="/8347-belt.fs"
                      filename="8347-belt.fs"
                      caption="下载 .fs 源码"
                    />
                  </>
                )}
                <DownloadAction
                  className="btn outline"
                  filename="beltGeometry.ts"
                  caption="下载网页几何源码"
                  generate={() => saveFile('beltGeometry.ts', beltGeometrySource)}
                />
                {items.some((i) => i.id === 'belt-dxf-guide') && (
                  <a href="/resources/belt-dxf-guide">查看导入步骤 ↗</a>
                )}
              </div>
            </div>
          </div>
        </>
      ) : (
        <p>{tool.body}</p>
      )}
      {url && (
        <a className="btn" href={url}>
          {tool.id === 'rubber-band' ? '在 Onshape 中打开' : '打开工具'} ↗
        </a>
      )}
    </div>
  );
}
