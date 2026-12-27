import { useLayoutEffect, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Maximize, Minimize, Search } from 'lucide-react';
import raw from './mechanics.json';
import './course.css';
const groups = [
  ['A', '整机设计'],
  ['B', '整机制作'],
  ['C', '结课项目'],
  ['D', '机械实训'],
  ['L', '往季讲义 · 2025–26'],
];
const lessons = [...raw].sort((a, b) => a.id.localeCompare(b.id));
export const series = 'feishu-mechanical-series';
export const courseTerms = lessons.map((l) => l.id + ' ' + l.title).join(' ');
function initial() {
  const hash = new URLSearchParams(location.hash.slice(1));
  const code = hash.get('lesson') ?? (location.pathname.includes('solidworks') ? 'L02' : 'A00');
  const lesson = lessons.find((l) => l.id === code) ?? lessons[0];
  const n = Number(hash.get('page'));
  return { lesson, page: Number.isInteger(n) && n >= 1 && n <= lesson.pages ? n : 1 };
}
export function Course() {
  const [{ lesson, page }, set] = useState(initial),
    [q, search] = useState(''),
    [wide, expand] = useState(false),
    [failed, error] = useState('');
  const frame = useRef<HTMLDivElement>(null);
  const viewer = useRef<HTMLDialogElement>(null);
  const restore = useRef(false);
  useLayoutEffect(() => {
    const dialog = viewer.current;
    if (dialog) {
      dialog.showModal();
      restore.current = true;
      return () => dialog.close();
    }
    if (restore.current) {
      frame.current?.querySelector('button')?.focus({ preventScroll: true });
      restore.current = false;
    }
  }, [wide]);
  const index = lessons.indexOf(lesson);
  const src = '/mech/' + lesson.id + '-' + page + '.webp';
  function go(next: typeof lesson, n = 1) {
    if (!next) return;
    set({ lesson: next, page: n });
    error('');
    history.replaceState(history.state, '', '#lesson=' + next.id + '&page=' + n);
    if (!wide && next !== lesson) frame.current?.scrollIntoView({ block: 'nearest' });
  }
  function turn(delta: number) {
    const n = page + delta;
    if (n < 1) go(lessons[index - 1], lessons[index - 1]?.pages);
    else if (n > lesson.pages) go(lessons[index + 1]);
    else go(lesson, n);
  }
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        (!wide && document.querySelector('dialog[open]')) ||
        e.target instanceof HTMLTextAreaElement ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement
      )
        return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        turn(e.key === 'ArrowLeft' ? -1 : 1);
      }
    }
    const sync = () => set(initial());
    window.addEventListener('keydown', keys);
    window.addEventListener('hashchange', sync);
    return () => {
      window.removeEventListener('keydown', keys);
      window.removeEventListener('hashchange', sync);
    };
  });
  const matches = lessons.filter((l) =>
    (l.id + ' ' + l.title).toLowerCase().includes(q.trim().toLowerCase()),
  );
  const stage = (
    <div className={'course-stage' + (wide ? ' wide' : '')}>
      <div className="course-bar">
        <strong aria-live="polite">
          {lesson.id}　{lesson.title}
        </strong>
        <button type="button" aria-label={wide ? '退出大图' : '大图阅读'} onClick={() => expand(!wide)}>
          {wide ? <Minimize /> : <Maximize />}
        </button>
      </div>
      <div className="course-screen">
        {failed === src ? (
          <button onClick={() => error('')}>加载失败，重新读取</button>
        ) : (
          <img key={src} src={src} onError={() => error(src)} alt={lesson.title + ' · 第 ' + page + ' 页'} />
        )}
      </div>
      <div className="course-bar">
        <button disabled={!index && page === 1} onClick={() => turn(-1)}>
          <ChevronLeft />
          {page === 1 && index ? '上一讲' : '上一页'}
        </button>
        <label>
          <select aria-label="选择页码" value={page} onChange={(e) => go(lesson, Number(e.target.value))}>
            {Array.from({ length: lesson.pages }, (_, i) => (
              <option key={i} value={i + 1}>
                {i + 1}
              </option>
            ))}
          </select>{' '}
          共 {lesson.pages} 页
        </label>
        <button disabled={index === lessons.length - 1 && page === lesson.pages} onClick={() => turn(1)}>
          {page === lesson.pages && index !== lessons.length - 1 ? '下一讲' : '下一页'}
          <ChevronRight />
        </button>
      </div>
    </div>
  );
  return (
    <section aria-label="机械组课程" className="course">
      <div className="course-list">
        <label>
          <Search size={18} />
          <input
            type="search"
            aria-label="查找讲义"
            placeholder="课号或标题"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <div>
          {groups.map(([g, name]) => {
            const rows = matches.filter((l) => l.id.startsWith(g));
            return rows.length ? (
              <div key={g}>
                <h3>
                  {name} · {rows.length}
                </h3>
                {rows.map((l) => (
                  <button key={l.id} aria-current={l === lesson ? 'true' : undefined} onClick={() => go(l)}>
                    <b>{l.id}</b>
                    {l.title}
                  </button>
                ))}
              </div>
            ) : null;
          })}
          {!matches.length && <p>没有匹配的讲义</p>}
        </div>
      </div>
      <div className="course-inline" ref={frame}>
        {!wide && stage}
      </div>
      {wide && (
        <dialog
          className="course-dialog"
          ref={viewer}
          aria-label="讲义大图"
          onCancel={(event) => {
            event.preventDefault();
            expand(false);
          }}
        >
          {stage}
        </dialog>
      )}
    </section>
  );
}
