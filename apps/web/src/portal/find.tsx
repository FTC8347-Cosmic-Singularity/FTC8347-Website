import { series, courseTerms } from './course';
import { ArrowRight, Search, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { kinds, pages } from './schema';
import type { PageProps } from './model';
import { usePublicIndex } from './publicIndex';
import './find.css';

const workKinds: Record<string, string> = {
  post: 'news',
  profile: 'team',
  resource: 'resources',
  season: 'seasons',
};
const normalize = (v: string) => v.normalize('NFKC').toLowerCase().trim();
function highlight(value: string, pattern: RegExp | null) {
  if (!pattern) return value;
  return value.split(pattern).map((chunk, i) => (i % 2 ? <mark key={i}>{chunk}</mark> : chunk));
}
function excerpt(content: (string | undefined)[], pattern: RegExp | null) {
  if (!pattern) return '';
  const value = content.filter(Boolean).join(' ').normalize('NFKC').replace(/\s+/g, ' ');
  const hit = value.search(pattern);
  if (hit === -1) return '';
  const start = Math.max(0, hit - 18);
  const end = hit + 106;
  return (start ? '…' : '') + value.slice(start, end) + (end < value.length ? '…' : '');
}
export function Find({ items, sections, workspace }: PageProps & { workspace?: boolean }) {
  const { rows, pending, failed } = usePublicIndex(!!workspace);
  const params = new URLSearchParams(location.search);
  const input = useRef<HTMLInputElement>(null);
  const [query, set] = useState(() => params.get('q')?.slice(0, 100) ?? '');
  const [scope, select] = useState(() => params.get('in') ?? '');
  const terms = normalize(query).split(/\s+/).filter(Boolean);
  const pattern = terms.length
    ? new RegExp('(' + terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'iu')
    : null;
  const departments = new Map(sections?.map((s) => [s.id, s.name]));
  const records = [
    ...items
      .filter((i) => kinds[i.kind]?.[1])
      .map((i) => ({
        title: i.title,
        kind: kinds[i.kind][0],
        group: kinds[i.kind][1],
        href: '/' + kinds[i.kind][1] + '/' + encodeURIComponent(i.id),
        content: [
          i.id === series ? courseTerms : '',
          i.category,
          departments.get(i.section ?? ''),
          i.body,
          i.extra,
          i.date,
          ...(i.tags ?? []),
        ],
      })),
    ...rows.map((i) => ({
      title: i.title,
      kind: '工作区发布',
      group: workKinds[i.kind] ?? 'work',
      href: '/work' + i.path,
      content: [i.category, i.summary, ...(i.tags ?? [])],
    })),
  ];
  const groups = [...new Set(records.map((i) => i.group))];
  const matches = records.filter((i) => {
    if (!terms.length) return true;
    const haystack = normalize([i.title, i.kind, pages[i.group], ...i.content].join(' '));
    return terms.every((t) => haystack.includes(t));
  });
  const score = (title: string) => terms.filter((t) => normalize(title).includes(t)).length;
  const visible = matches
    .filter((i) => !scope || scope === i.group)
    .sort((a, b) => score(b.title) - score(a.title));

  function update(q: string, group: string) {
    set(q);
    select(group);
    const next = new URLSearchParams();
    if (q) next.set('q', q);
    if (group) next.set('in', group);
    history.replaceState(history.state, '', '/search' + (next.size ? '?' + next : ''));
  }
  return (
    <div className="site-find">
      <div role="search" className="find-fields">
        <div className="find-query">
          <Search aria-hidden size={20} />
          <input
            type="search"
            ref={input}
            autoFocus={
              !params.has('q') &&
              !history.state?.row &&
              !location.hash &&
              matchMedia('(pointer: fine)').matches
            }
            aria-label="关键词"
            placeholder="搜索战队、活动和资料"
            value={query}
            maxLength={100}
            onChange={(e) => update(e.target.value, scope)}
          />
          <button
            type="button"
            aria-label="清除关键词"
            disabled={!query}
            onClick={() => {
              update('', scope);
              input.current?.focus();
            }}
          >
            <X aria-hidden size={20} />
          </button>
        </div>
        <select
          aria-label="搜索栏目"
          data-filtered={!!scope}
          value={scope}
          onChange={(e) => update(query, e.target.value)}
        >
          <option value="">全部栏目（{matches.length}）</option>
          {groups.map((g) => (
            <option key={g} value={g}>
              {pages[g] ?? '工作区'}（{matches.filter((i) => i.group === g).length}）
            </option>
          ))}
          {scope && !groups.includes(scope) && <option value={scope}>未找到栏目</option>}
        </select>
        <a className="find-first" href={'/matches?team=' + encodeURIComponent(query)}>
          搜索 FIRST 队伍 <ArrowRight aria-hidden size={16} />
        </a>
      </div>
      <p className="find-tally" role="status">
        {pending ? '正在读取公开目录…' : visible.length + ' 条结果'}
      </p>
      {failed && <p role="alert">工作区公开目录暂时无法读取，以下仅显示官网内容。</p>}
      <div className="entries" aria-busy={pending}>
        {visible.map((i) => {
          const context = score(i.title) < terms.length ? excerpt(i.content, pattern) : '';
          return (
            <a key={i.href} href={i.href} className="entry">
              <div className="find-result">
                <h2>{highlight(i.title, pattern)}</h2>
                <span>{highlight(i.kind, pattern)}</span>
                {context && <p>{highlight(context, pattern)}</p>}
              </div>
            </a>
          );
        })}
        {!pending && !visible.length && (
          <p>
            {scope
              ? '没有找到相关内容。可减少关键词或搜索全部栏目。'
              : '没有找到相关内容。可检查拼写或减少关键词。'}
          </p>
        )}
      </div>
    </div>
  );
}
