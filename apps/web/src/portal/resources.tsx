import { series, courseTerms } from './course';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Search, ArrowUpRight, Pin, Pencil, SlidersHorizontal, X } from 'lucide-react';
import type { Entry, PageProps } from './model';
import { request, type User } from './client';
import { saveFile, downloadableBlock, isFeishuLink } from './downloads';
import { usePublicIndex } from './publicIndex';
import { useCopyReceipt, CopyLink, DownloadAction } from './transfers';
import './resources.css';
import { lessonFiles } from './lesson';

type Resource = Entry & { path?: string };
const emptySections: NonNullable<PageProps['sections']> = [];
const technicalTypes = new Set([
  '开源资料',
  '技术教程',
  '工程笔记',
  'CAD 模型',
  '代码仓库',
  '3D 打印',
  'FTC 知识库',
]);
const collections = [
  { id: '', label: '全部资料' },
  { id: 'technical', label: '技术文档' },
  { id: 'education', label: '公益科普' },
] as const;
const sortOptions = [
  { id: '', label: '默认排序' },
  { id: 'date', label: '日期优先' },
  { id: 'title', label: '按标题' },
] as const;
const sheetWidth = '(max-width: 640px)';
const initial = { collection: '', section: '', q: '', category: '', tag: '', sort: '' };
type Filter = typeof initial;
function query(filter: Filter) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(filter)) if (v) p.set(k, v);
  return p.size ? '?' + p : '';
}
function useFilters(clear: () => void) {
  const [filter, set] = useState(() => {
    const params = new URLSearchParams(location.search);
    const values = Object.fromEntries(Object.keys(initial).map((k) => [k, params.get(k) ?? ''])) as Filter;
    if (!collections.some((option) => option.id === values.collection)) values.collection = '';
    return values;
  });
  function change(patch: Partial<Filter>) {
    clear();
    const next = { ...filter, ...patch };
    history.replaceState(history.state, '', '/resources' + query(next));
    set(next);
  }
  return { filter, change };
}
const extract = (r: Resource) => r.body?.replace(/\r\n/g, '\n').match(downloadableBlock);
const hasFile = (r: Resource) => r.url?.startsWith('/files/') || !!extract(r) || !!lessonFiles(r.id);
const unique = (s: string[]) => Array.from(new Set(s.filter(Boolean)));
const manage = '/manage?kind=resource';
function ResourceRow({
  r,
  section,
  canEdit,
  params,
  clipboard,
  duplicate,
}: {
  r: Resource;
  section: string;
  canEdit: boolean;
  params: string;
  duplicate: boolean;
  clipboard: ReturnType<typeof useCopyReceipt>;
}) {
  const destination = r.path ? '/work' + r.path : r.kind === 'tool' ? '/tool/' + r.id : '/resources/' + r.id;
  const download = extract(r);
  const feishu = isFeishuLink(r.url);
  const directDownload = r.url?.startsWith('/files/');
  const external = !directDownload && !download && r.url?.startsWith('https://') && r.kind !== 'tool';
  const sourceLabel = feishu ? '飞书原文' : r.url?.startsWith('https://github.com/') ? 'GitHub' : '原文';
  const rowMeta = unique([section, r.category ?? '', r.date ?? '']);
  return (
    <article className="res-row">
      <a className="res-title" href={destination + (r.kind === 'resource' && !r.path ? params : '')}>
        <h3>{r.title}</h3>
        <div className="res-meta">
          {r.pinned && (
            <strong>
              <Pin size={15} aria-hidden /> 置顶
            </strong>
          )}
          <span>{rowMeta.join(' · ')}</span>
          {r.id === series && <span className="res-reading-label">在线阅读</span>}
          {r.kind === 'tool' && <span className="res-reading-label">打开工具</span>}
        </div>
        {(r.summary || r.category === 'FAQ') && <p>{r.summary || r.body}</p>}
        {r.restrictedLink && <p className="res-source-access">{feishu ? '飞书需授权' : '原文需授权'}</p>}
      </a>
      <div className="res-actions">
        {canEdit && r.kind === 'resource' && !r.path && (
          <a href={manage + '&edit=' + r.id} aria-label={'编辑 · ' + r.title}>
            <Pencil size={19} />
          </a>
        )}
        <CopyLink
          clipboard={clipboard}
          id={r.id}
          href={destination}
          title={duplicate ? r.title + ' · ' + r.id : r.title}
          caption=""
        />
        {directDownload ? (
          <DownloadAction filename={r.title} href={r.url} />
        ) : download ? (
          <DownloadAction filename={download[1]} generate={() => saveFile(download[1], download[2])} />
        ) : external ? (
          <a
            href={r.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={(sourceLabel === 'GitHub' ? '在 GitHub 查看' : sourceLabel) + ' · ' + r.title}
          >
            {sourceLabel}
            <ArrowUpRight size={16} aria-hidden />
          </a>
        ) : null}
      </div>
    </article>
  );
}

export function ResourceShelf({
  items,
  sections = emptySections,
  workspace,
}: PageProps & { workspace?: boolean }) {
  const clipboard = useCopyReceipt();
  const { filter, change } = useFilters(clipboard.clear);
  const { collection, section, category, q, tag, sort } = filter;
  const [role, setRole] = useState('');
  const [layer, setLayer] = useState<'popover' | 'sheet' | null>(null);
  const filterId = useId();
  const search = useRef<HTMLInputElement>(null);
  const filterTrigger = useRef<HTMLButtonElement>(null);
  const filterAnchor = useRef<HTMLDivElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDialogElement>(null);
  const pressedBackdrop = useRef(false);
  const { rows, pending, failed } = usePublicIndex(!!workspace);
  const extra = rows
    .filter((r) => r.kind === 'resource')
    .map((r) => ({
      ...r,
      id: 'work:' + r.path,
      section: sections.find((s) => s.name === r.category || r.tags?.includes(s.name))?.id,
    }));
  useEffect(() => {
    let active = true;
    request<{ user: User | null }>('session')
      .then(({ user }) => {
        if (active) setRole(user?.role ?? '');
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  useLayoutEffect(() => {
    if (!layer) return;
    const dialog = layer === 'sheet' ? sheet.current : null;
    const media = window.matchMedia(sheetWidth);
    const closeAndReturn = () => {
      dialog?.close();
      setLayer(null);
      filterTrigger.current?.focus({ preventScroll: true });
    };
    if (dialog) dialog.showModal();
    else popover.current?.querySelector('select')?.focus({ preventScroll: true });
    const closeOutside = (event: Event) => {
      if (event.target instanceof Node && !filterAnchor.current?.contains(event.target)) setLayer(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault();
        closeAndReturn();
      }
    };
    if (!dialog) {
      document.addEventListener('click', closeOutside);
      document.addEventListener('focusin', closeOutside);
      document.addEventListener('keydown', escape);
    }
    media.addEventListener('change', closeAndReturn);
    return () => {
      dialog?.close();
      document.removeEventListener('click', closeOutside);
      document.removeEventListener('focusin', closeOutside);
      document.removeEventListener('keydown', escape);
      media.removeEventListener('change', closeAndReturn);
    };
  }, [layer]);
  function closeFilters() {
    sheet.current?.close();
    setLayer(null);
    filterTrigger.current?.focus({ preventScroll: true });
  }
  const resetAndFocus = () => {
    change(initial);
    search.current?.focus({ preventScroll: true });
  };
  const canEdit = role === 'admin' || role === 'editor';
  const resources: Resource[] = [
    ...items.filter((i) => i.kind === 'resource'),
    ...items.filter((i) => i.kind === 'tool').map((i) => ({ ...i, category: '工具推荐' })),
    ...extra,
  ];
  const byId = new Map(sections.map((s) => [s.id, s.name]));
  const sectionOf = (r: Resource) => (r.section && byId.has(r.section) ? r.section : 'general');
  const bins = [{ id: '', name: '全部分区' }, ...sections];
  if (resources.some((i) => sectionOf(i) === 'general')) bins.push({ id: 'general', name: '通用资料' });
  const collectionItems = resources.filter((r) => {
    if (collection === 'technical')
      return technicalTypes.has(r.category ?? '') || r.tags?.includes('技术文档');
    if (collection === 'education') return r.category === '公益科普' || r.tags?.includes('公益科普');
    return true;
  });
  const group = collectionItems.filter((r) => !section || sectionOf(r) === section);
  const categories = unique([
    ...group.map((i) => i.category ?? ''),
    ...(group.some(hasFile) ? ['文件下载'] : []),
    category,
  ]);
  const tags = unique([...group.flatMap((r) => r.tags ?? []), tag]);
  const terms = q.toLowerCase().trim().split(/\s+/);
  const results = group
    .filter((r) => {
      if (category && r.category !== category && !(category === '文件下载' && hasFile(r))) return false;
      if (tag && !r.tags?.includes(tag)) return false;
      const text = [
        r.title,
        r.id === series ? courseTerms : '',
        r.category,
        r.extra,
        r.body,
        r.date,
        byId.get(r.section ?? ''),
        ...(r.tags ?? []),
        r.summary,
      ]
        .join(' ')
        .toLowerCase();
      return terms.every((t) => text.includes(t));
    })
    .sort(
      (a, b) =>
        Number(!!b.pinned) - Number(!!a.pinned) ||
        (sort === 'title'
          ? a.title.localeCompare(b.title, 'zh-CN')
          : sort === 'date'
            ? (b.date ?? '').localeCompare(a.date ?? '')
            : 0),
    );
  const titleCounts = new Map<string, number>();
  for (const item of results) titleCounts.set(item.title, (titleCounts.get(item.title) ?? 0) + 1);
  const active = [
    { key: 'section', label: section && (bins.find((bin) => bin.id === section)?.name ?? section) },
    { key: 'category', label: category && '类型 ' + category },
    { key: 'tag', label: tag && '标签 ' + tag },
    { key: 'sort', label: sort && (sortOptions.find((option) => option.id === sort)?.label ?? sort) },
  ].filter(({ label }) => label);
  const fields = (
    <>
      <div className="res-filter-heading">
        <h2 id={filterId + '-title'}>更多筛选</h2>
        <button type="button" className="res-icon-button" onClick={closeFilters} aria-label="关闭筛选">
          <X size={20} aria-hidden />
        </button>
      </div>
      <div className="res-filter-fields">
        <label>
          资料分区
          <select
            value={section}
            onChange={(e) => change({ section: e.target.value, category: '', tag: '' })}
          >
            {bins.map(({ id, name }) => (
              <option key={id} value={id}>
                {id
                  ? name + '（' + collectionItems.filter((item) => sectionOf(item) === id).length + '）'
                  : name}
              </option>
            ))}
            {section && !bins.some(({ id }) => id === section) && <option value={section}>{section}</option>}
          </select>
        </label>
        <label>
          资料类型
          <select value={category} onChange={(e) => change({ category: e.target.value })}>
            <option value="">全部类型</option>
            {categories.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <label>
          资料标签
          <select value={tag} onChange={(e) => change({ tag: e.target.value })}>
            <option value="">全部标签</option>
            {tags.map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <label>
          排列方式
          <select value={sort} onChange={(e) => change({ sort: e.target.value })}>
            {sortOptions.map(({ id, label }) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
            {sort && !sortOptions.some(({ id }) => id === sort) && <option value={sort}>{sort}</option>}
          </select>
        </label>
      </div>
    </>
  );
  return (
    <div className="res-shelf">
      <div className="res-toolbar">
        <div className="res-query" role="search" aria-label="资料库">
          <Search size={19} aria-hidden />
          <input
            ref={search}
            type="search"
            aria-label="搜索资料"
            placeholder="搜索资料"
            maxLength={120}
            value={q}
            onChange={(e) => change({ q: e.target.value })}
          />
          {q && (
            <button
              type="button"
              className="res-icon-button"
              aria-label="清空搜索"
              onClick={() => {
                change({ q: '' });
                search.current?.focus({ preventScroll: true });
              }}
            >
              <X size={18} aria-hidden />
            </button>
          )}
        </div>
        <fieldset className="res-collections" aria-label="按用途浏览">
          {collections.map(({ id, label }) => (
            <label key={id}>
              <input
                type="radio"
                name="resource-collection"
                checked={collection === id}
                onChange={() => change({ collection: id, section: '', category: '', tag: '' })}
              />
              {label}
            </label>
          ))}
        </fieldset>
        <div className="res-filter-anchor" ref={filterAnchor}>
          <button
            type="button"
            className="res-filter-trigger"
            ref={filterTrigger}
            aria-haspopup="dialog"
            aria-expanded={!!layer}
            aria-controls={layer ? filterId : undefined}
            onClick={() => {
              if (layer) closeFilters();
              else setLayer(window.matchMedia(sheetWidth).matches ? 'sheet' : 'popover');
            }}
          >
            <SlidersHorizontal size={19} aria-hidden />
            更多筛选
          </button>
          {layer === 'popover' && (
            <div
              className="res-filter-panel"
              ref={popover}
              id={filterId}
              role="dialog"
              aria-labelledby={filterId + '-title'}
            >
              {fields}
            </div>
          )}
          {layer === 'sheet' && (
            <dialog
              className="res-filter-panel res-filter-sheet"
              ref={sheet}
              id={filterId}
              aria-labelledby={filterId + '-title'}
              onCancel={(event) => {
                event.preventDefault();
                closeFilters();
              }}
              onPointerDown={(event) => {
                pressedBackdrop.current = event.target === event.currentTarget;
              }}
              onClick={(event) => {
                if (pressedBackdrop.current && event.target === event.currentTarget) closeFilters();
                pressedBackdrop.current = false;
              }}
            >
              <div className="res-sheet-content">{fields}</div>
            </dialog>
          )}
        </div>
      </div>
      {active.length > 0 && (
        <ul className="res-active" aria-label="当前筛选">
          {active.map(({ key, label }) => (
            <li key={key}>
              <button
                type="button"
                aria-label={'移除' + label}
                onClick={() => {
                  change({ [key]: '' });
                  filterTrigger.current?.focus({ preventScroll: true });
                }}
              >
                {label}
                <X size={16} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="res-list-bar">
        {(results.length > 0 || pending) && (
          <strong role="status">{pending ? '正在加载资料' : results.length + ' 条资料'}</strong>
        )}
        <div className="res-list-links">
          {results.length > 0 && (q || collection || active.length > 0) && (
            <button type="button" onClick={resetAndFocus}>
              清除筛选
            </button>
          )}
          {canEdit && (
            <>
              <a href={manage + '&new=1' + (byId.has(section) ? '&section=' + section : '')}>新建资料</a>
              <a href={manage}>{role === 'admin' ? '管理资料与分区' : '管理资料'}</a>
            </>
          )}
          {workspace && <a href="/work/resources?team=1">队内资料</a>}
          <a href="/community/contribute?ref=resources">投稿资料</a>
          <CopyLink
            clipboard={clipboard}
            id="$filters"
            title="当前资料列表"
            href={'/resources' + query(filter)}
            caption="分享列表"
          />
        </div>
      </div>
      {failed && <p role="alert">工作区资料暂时未载入，请稍后刷新。</p>}
      <section className="res-results" aria-label="资料列表" aria-busy={pending}>
        {!pending && !results.length && (
          <div className="res-empty">
            <p role="status">{group.length ? '没有匹配的资料' : '这个分类还没有资料'}</p>
            <button className="btn ink" onClick={resetAndFocus}>
              查看全部资料
            </button>
          </div>
        )}
        {results.map((r) => (
          <ResourceRow
            key={r.id}
            r={r}
            duplicate={titleCounts.get(r.title)! > 1}
            section={byId.get(r.section ?? '') ?? '通用资料'}
            canEdit={canEdit}
            params={query(filter)}
            clipboard={clipboard}
          />
        ))}
      </section>
      <div className="res-related">
        <a href="/community/question?ref=resources">向战队提问</a>
        <a href="/tool">开源工具</a>
        {items.some((i) => i.id === 'rubber-band') && <a href="/tool/rubber-band">试用皮筋生成器</a>}
      </div>
    </div>
  );
}
