import { Selection } from './selection';
import { Course, series } from './course';
import { returnUrl } from './readingPosition';
import { useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpRight, Play } from 'lucide-react';
import type { Entry, PageProps } from './model';
import './library.css';
import { saveFile, downloadableBlock, isFeishuLink } from './downloads';
import { DownloadAction } from './transfers';
import { ResourceShelf } from './resources';
import { Lesson, lessonFiles } from './lesson';

const routes: Record<string, string> = {
  team: '/team',
  member: '/team',
  timeline: '/team',
  news: '/news',
  resource: '/resources',
  photo: '/media',
  video: '/media',
  season: '/seasons',
  robot: '/seasons',
  mechanism: '/seasons',
  event: '/events',
  tool: '/tool',
};
const labels: Record<string, string> = {
  team: '战队介绍',
  member: '队员',
  timeline: '战队时间轴',
  news: '战队动态',
  resource: '资料',
  photo: '照片',
  video: '视频',
  season: '赛季',
  robot: '机器人',
  mechanism: '机构',
  event: '活动',
  tool: '工具',
};
const detailLink = (item: Entry) => routes[item.kind] + '/' + encodeURIComponent(item.id);
const formLink = (form: string, id: string) => '/community/' + form + '?ref=' + encodeURIComponent(id);
const newest = (a: Entry, b: Entry) => (b.date ?? '').localeCompare(a.date ?? '', 'zh', { numeric: true });
const isLeader = (entry: Entry) => /^(领导团队|管理层|领导层|leadership)$/i.test(entry.category ?? '');

function publicUrl(value?: string) {
  if (!value || !/^(https:\/\/|\/files\/)/.test(value)) return;
  try {
    const parsed = new URL(value, 'https://local.invalid');
    if (value.startsWith('/') && !parsed.pathname.startsWith('/files/')) return;
    return value;
  } catch {
    return;
  }
}

function picture(entry: Entry) {
  return publicUrl(entry.image) || (entry.kind === 'photo' ? publicUrl(entry.url) : undefined);
}

function NewsImage({ entry, linked = false }: { entry: Entry; linked?: boolean }) {
  const src = publicUrl(entry.image);
  const [failed, setFailed] = useState('');
  if (!src || failed === src) return null;
  const image = <img src={src} alt={linked ? entry.title : ''} onError={() => setFailed(src)} />;
  return linked ? (
    <a className="story-key-image" href={src} aria-label={'查看原图 · ' + entry.title}>
      {image}
    </a>
  ) : (
    image
  );
}

function Attachment({ item }: { item: Entry }) {
  const url = publicUrl(item.url);
  if (!url || (item.kind === 'photo' && url === picture(item))) return null;
  const local = url.startsWith('/');
  const pdf = /\.pdf(?:$|[?#])/i.test(url);
  const host = local ? '' : new URL(url).hostname;
  const feishu = isFeishuLink(url);
  const name = feishu
    ? '在飞书打开原文'
    : item.kind === 'video'
      ? '打开视频'
      : pdf
        ? '阅读 PDF'
        : host === 'github.com'
          ? '查看代码仓库'
          : host === 'ftc-events.firstinspires.org'
            ? '查看 FIRST 官方记录'
            : local
              ? '打开文件'
              : '访问原站';
  return (
    <div className="row lib-actions">
      <a
        className="btn ink"
        href={url}
        target={feishu ? '_blank' : undefined}
        rel={feishu ? 'noreferrer' : undefined}
      >
        {name}
        <ArrowUpRight size={20} aria-hidden />
      </a>
      {item.restrictedLink && (
        <p className="lib-source-access">原文需在{feishu ? '飞书' : '来源站点'}登录或取得权限。</p>
      )}
      {local && item.kind !== 'video' && (
        <DownloadAction className="btn outline" filename={item.title} href={url} caption="下载文件" />
      )}
    </div>
  );
}

function Reading({ body }: { body: string }) {
  // Named code fences are optional. Ordinary editor text stays plain text.
  const blocks = body.replace(/\r\n/g, '\n').split(downloadableBlock);
  return (
    <div className="lib-reading">
      {blocks.map((part, i) => {
        if (i % 3 === 1)
          return (
            <div className="lib-source" key={i}>
              <DownloadAction
                className="btn"
                filename={part}
                caption={'下载 ' + part}
                generate={() => saveFile(part, blocks[i + 1])}
              />
              <pre>
                <code>{blocks[i + 1]}</code>
              </pre>
            </div>
          );
        if (i % 3 === 2 || !part.trim()) return null;
        return part
          .trim()
          .split(/\n{2,}/)
          .map((paragraph, j) =>
            paragraph.startsWith('##') ? (
              <h3 key={i + '-' + j}>{paragraph.replace(/^#+\s*/, '')}</h3>
            ) : paragraph.startsWith('```') ? (
              <pre key={i + '-' + j}>{paragraph.replace(/^```[^\n]*\n?|\n?```$/g, '')}</pre>
            ) : (
              <p className="copy" key={i + '-' + j}>
                {paragraph.split(/(https:\/\/[a-zA-Z0-9./_-]+)/g).map((part, k) =>
                  k % 2 ? (
                    <a key={k} href={part}>
                      {part}
                    </a>
                  ) : (
                    part
                  ),
                )}
              </p>
            ),
          );
      })}
    </div>
  );
}

function Connections({ item, items }: { item: Entry; items: Entry[] }) {
  const links = items
    .filter(
      (other) =>
        other.id !== item.id &&
        Object.hasOwn(routes, other.kind) &&
        (other.id === item.related ||
          other.related === item.id ||
          (item.kind === 'news' && other.kind === 'news' && item.related && other.related === item.related)),
    )
    .sort(newest);
  if (!links.length) return null;
  return (
    <section className="piece lib-connections">
      <h2>{item.category === '项目跟进' ? '项目记录' : '相关内容'}</h2>
      {links.map((link) => (
        <a key={link.id} href={detailLink(link)} className="lib-link">
          <span>{[link.date, labels[link.kind]].filter(Boolean).join(' · ')}</span>
          <strong>{link.title}</strong>
          <ArrowRight aria-hidden />
        </a>
      ))}
    </section>
  );
}

function Detail({
  list,
  items,
  slug,
  path,
  back,
}: {
  list: Entry[];
  items: Entry[];
  slug: string;
  path: string;
  back: string;
}) {
  const item = list.find((entry) => entry.id === slug);
  const backLink = (
    <a className="lib-back" href={returnUrl(path)}>
      <ArrowLeft aria-hidden />
      返回{back}
    </a>
  );
  if (!item)
    return (
      <section className="piece lib-root">
        {backLink}
        <h2>未找到这条内容</h2>
        <p>链接可能有误，或内容已撤下。</p>
      </section>
    );
  const url = publicUrl(item.url);
  const image = picture(item);
  const guide = item.kind === 'resource' && lessonFiles(item.id)?.find(([file]) => file.endsWith('.pdf'));
  const video = item.kind === 'video' && url && /\.(mp4|webm|ogv|mov)(?:$|[?#])/i.test(url);
  const news = item.kind === 'news';
  const meta = [item.date, item.category || labels[item.kind], item.extra, ...(item.tags ?? [])].filter(
    Boolean,
  );
  return (
    <div className={news ? 'lib-root story-article' : 'lib-root'}>
      {backLink}
      <article className="piece">
        {news ? <h1>{item.title}</h1> : <h2>{item.title}</h2>}
        <p className="lib-meta">
          {meta.map((label, i) => (
            <span key={i}>{label}</span>
          ))}
        </p>
        {news ? (
          <NewsImage entry={item} linked />
        ) : video ? (
          <video
            className="lib-view"
            controls
            playsInline
            preload="metadata"
            poster={image}
            src={url}
            aria-label={item.title}
          />
        ) : (
          image && (
            <a className="lib-original" href={image} aria-label={'查看原图 · ' + item.title}>
              <img className="lib-view" src={image} alt={item.title} />
            </a>
          )
        )}
        {item.id === series ? (
          <Course />
        ) : item.id === 'feishu-engineering-notes' ? (
          <div className="course-notes">
            {Array.from({ length: 6 }, (_, i) => (
              <img
                loading="lazy"
                key={i}
                src={'/mech/E01-' + (i + 1) + '.webp'}
                alt={'ORION I 机械工笔 · 第 ' + (i + 1) + ' 页'}
              />
            ))}
          </div>
        ) : !news ? (
          <Attachment item={item} />
        ) : null}
        {item.kind === 'resource' && <Lesson key={item.id} id={item.id} />}
        {item.body && <Reading body={item.body} />}
        {news && <Attachment item={item} />}
        {guide && <PdfPreview title={guide[1]} url={'/8347-' + guide[0]} />}
        {item.kind === 'resource' && url?.startsWith('/files/') && /\.pdf(?:$|[?#])/i.test(url) && (
          <PdfPreview title={item.title} url={url} />
        )}
        {item.kind === 'resource' && (
          <div className="row lib-actions">
            <a className="btn outline" href={formLink('feedback', item.id)}>
              反馈资料问题
            </a>
            <a className="btn outline" href={formLink('question', item.id)}>
              向战队提问
            </a>
          </div>
        )}
        {item.kind === 'news' && item.category === '项目跟进' && (
          <a className="btn outline" href={formLink('engineering', item.id)}>
            提出工程问题
          </a>
        )}
      </article>
      <Connections item={item} items={items} />
    </div>
  );
}

function PdfPreview({ title, url }: { title: string; url: string }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="lib-pdf-preview" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>在站内阅读 PDF</summary>
      {open && <iframe className="lib-pdf" title={title} src={url} loading="lazy" />}
    </details>
  );
}

export function Team({ items, team, name, slug }: PageProps) {
  const list = items.filter((item) => routes[item.kind] === '/team');
  if (slug) return <Detail {...{ list, items, slug }} path="/team" back="战队介绍" />;
  const intro = list.filter((item) => item.kind === 'team');
  const history = list.filter((item) => item.kind === 'timeline').sort((a, b) => newest(b, a));
  const members = list.filter((item) => item.kind === 'member');
  const engineeringNotes = items.find(
    (item) => item.kind === 'resource' && item.id === 'feishu-engineering-notes',
  );
  const code = items.find((item) => item.kind === 'resource' && item.id === '8347-guangzhou');
  const projects = [engineeringNotes, code].filter((item): item is Entry => Boolean(item));
  return (
    <div className="team-editorial">
      <div className="team-opening">
        <article className="team-intro">
          <p className="team-number">FTC #{team}</p>
          <h2>{name}</h2>
          {intro.map((i) => (
            <section key={i.id}>
              {i.title !== name && <h3>{i.title}</h3>}
              {picture(i) && <img src={picture(i)} alt={i.title} />}
              {i.body && <Reading body={i.body} />}
              <Attachment item={i} />
            </section>
          ))}
        </article>
        {!!projects.length && (
          <section className="team-projects">
            <h2>工程项目</h2>
            {engineeringNotes && (
              <figure>
                <div className="team-cad">
                  <img
                    src="/mech/E01-2.webp"
                    alt="ORION I 的麦轮、轮侧传动和车架 CAD"
                    width={1500}
                    height={2122}
                  />
                </div>
                <figcaption>ORION I 底盘 CAD</figcaption>
              </figure>
            )}
            {projects.map((project) => (
              <a key={project.id} href={detailLink(project)}>
                {project.title}
                <ArrowRight size={19} aria-hidden />
              </a>
            ))}
          </section>
        )}
      </div>
      {[true, false].map((leader) => {
        const group = members.filter((i) => isLeader(i) === leader);
        return group.length ? (
          <section key={String(leader)}>
            <h2>{leader ? '领导团队' : '队员'}</h2>
            <div className="team-members">
              {group.map((i) => (
                <a key={i.id} href={detailLink(i)}>
                  {picture(i) && <img alt="" src={picture(i)} />}
                  <h3>{i.title}</h3>
                  <p>{[i.extra, ...(i.tags ?? [])].filter(Boolean).join(' · ')}</p>
                  <p>{i.body}</p>
                </a>
              ))}
            </div>
          </section>
        ) : null;
      })}
      {!!history.length && (
        <section className="team-history">
          <h2>战队时间轴</h2>
          <ol>
            {history.map((i) => (
              <li key={i.id}>
                <a href={detailLink(i)}>
                  {i.date && (
                    <time className={/^\d{4}$/.test(i.date) ? 'team-history-year' : undefined}>{i.date}</time>
                  )}
                  <h3>{i.title}</h3>
                  {i.body && <p>{i.body}</p>}
                </a>
              </li>
            ))}
          </ol>
        </section>
      )}
      <div className="team-actions">
        <a className="btn" href={formLink('join', intro[0]?.id || team)}>
          申请加入 {team}
        </a>
        <a href="/seasons">
          探索赛季档案 <ArrowRight size={19} aria-hidden />
        </a>
        <a href={formLink('question', team)}>向战队提问</a>
      </div>
    </div>
  );
}

function Photos({ list, query = '' }: { list: Entry[]; query?: string }) {
  return (
    <div className="lib-gallery">
      {list.map((item) => (
        <a key={item.id} href={detailLink(item) + query}>
          <div className="lib-frame">
            {picture(item) && <img loading="lazy" alt="" src={picture(item)} />}
            {item.kind === 'video' && (
              <span>
                <Play aria-hidden />
                视频
              </span>
            )}
          </div>
          <h3>{item.title}</h3>
          <p>{[item.date, item.category, item.extra, ...(item.tags ?? [])].filter(Boolean).join(' · ')}</p>
        </a>
      ))}
    </div>
  );
}

export function Memories({ items }: PageProps) {
  const list = items
    .filter((entry) => entry.kind === 'photo' && picture(entry))
    .sort(newest)
    .slice(0, 3);
  if (!list.length) return null;
  return (
    <section className="piece lib-root lib-strip">
      <div className="split">
        <h2>战队影像</h2>
        <a href="/media?type=photo">
          查看相册 <ArrowRight aria-hidden />
        </a>
      </div>
      <Photos list={list} />
    </section>
  );
}

const indexNames = { '/resources': '资料库', '/news': '新闻公告', '/media': '影像中心' };
const unique = (values: string[]) => Array.from(new Set(values.filter(Boolean)));
type Filters = { q: string; category: string; tag: string; type: string };
const clear: Filters = { q: '', category: '', tag: '', type: '' };
function filterQuery(filters: Filters) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
  return params.size ? '?' + params.toString() : '';
}

function NewsStories({ list, query }: { list: Entry[]; query: string }) {
  const lead = query ? undefined : list.find((item) => item.pinned) || list[0];
  const briefs = list.filter((item) => item !== lead);
  return (
    <div className={lead ? 'story-index story-index-featured' : 'story-index'}>
      {lead && (
        <article className="story-lead">
          <a href={detailLink(lead)}>
            <NewsImage key={lead.id} entry={lead} />
            {lead.date && <time>{lead.date}</time>}
            <h2>{lead.title}</h2>
            {(lead.summary || lead.body) && <p>{lead.summary || lead.body?.split('\n')[0]}</p>}
            <ArrowRight className="story-lead-arrow" aria-hidden />
          </a>
        </article>
      )}
      {!!briefs.length && (
        <ul className="story-briefs">
          {briefs.map((item) => (
            <li key={item.id}>
              <a href={detailLink(item) + query}>
                {item.date && <time>{item.date}</time>}
                <h2>{item.title}</h2>
                {(item.summary || item.body) && <p>{item.summary || item.body?.split('\n')[0]}</p>}
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Catalog({ items, slug, path }: PageProps & { path: keyof typeof indexNames }) {
  const list = items
    .filter((entry) => routes[entry.kind] === path && (entry.kind !== 'photo' || picture(entry)))
    .sort(newest);
  const media = path === '/media';

  const [filters, setFilters] = useState<Filters>(() => {
    const params = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
    return {
      q: params.get('q') ?? '',
      category: params.get('category') ?? '',
      tag: params.get('tag') ?? '',
      type: media ? (params.get('type') ?? '') : '',
    };
  });
  function change(patch: Partial<Filters>) {
    const next = { ...filters, ...patch };
    setFilters(next);
    if (location.pathname === path || location.pathname === path + '/') {
      history.replaceState(history.state, '', path + filterQuery(next) + location.hash);
    }
  }
  const query = filterQuery(filters);
  const back = indexNames[path];
  if (slug) return <Detail {...{ list, items, slug, back }} path={path + query} />;
  const { q, category, tag, type } = filters;
  const typed = list.filter((item) => !type || type === item.kind);
  const groups = unique([...typed.map((item) => item.category || ''), category]);
  const tags = unique([...typed.flatMap((item) => item.tags ?? []), tag]);
  const terms = q.toLowerCase().trim().split(/\s+/);
  function matchesFilter(item: Entry) {
    if (category && category !== item.category) return false;
    if (tag && !item.tags?.includes(tag)) return false;
    const fields = [item.title, item.body, item.date, item.category, item.extra, ...(item.tags ?? [])]
      .join(' ')
      .toLowerCase();
    return terms.every((word) => fields.includes(word));
  }
  const matches = typed.filter(matchesFilter);
  const total = matches.length;
  const filterFields = (
    <>
      <select
        aria-label="分类"
        value={category}
        onChange={(e) => change({ category: e.target.value, tag: '' })}
      >
        <option value="">全部分类</option>
        {groups.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
      <select aria-label="标签" value={tag} onChange={(e) => change({ tag: e.target.value })}>
        <option value="">全部标签</option>
        {tags.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
    </>
  );
  return (
    <div className={media ? 'fd-journal' : 'fd-journal story-journal'}>
      {media && (
        <Selection className="media-tabs" label="媒体类型">
          {['', 'photo', 'video'].map((x, i) => (
            <button
              key={x}
              aria-pressed={type === x}
              onClick={() => change({ type: x, category: '', tag: '' })}
            >
              {['全部', '图片相册', '视频中心'][i]}
            </button>
          ))}
        </Selection>
      )}
      <div className={media ? 'fd-filter' : 'story-search'} role="search" aria-label={back}>
        <input
          type="search"
          aria-label={'搜索' + back}
          placeholder="查找标题、正文或标签"
          value={q}
          onChange={(e) => change({ q: e.target.value })}
        />
        {media ? (
          filterFields
        ) : (
          <details className="story-filters">
            <summary>
              筛选
              {[category, tag].filter(Boolean).length ? `（${[category, tag].filter(Boolean).length}）` : ''}
            </summary>
            <div>{filterFields}</div>
          </details>
        )}
        {Object.values(filters).some(Boolean) && <button onClick={() => change(clear)}>清除筛选</button>}
      </div>
      {(!total || media || query) && (
        <p role="status">
          {total
            ? total + ' 条记录'
            : list.length
              ? '没有匹配的内容'
              : media
                ? '暂无公开影像'
                : '暂无公开新闻'}
        </p>
      )}
      {media ? <Photos list={matches} query={query} /> : <NewsStories list={matches} query={query} />}
      <div className="fd-steps">
        <a href="/seasons">赛季档案 ↗</a>
        <a href="/community/contribute">战队投稿 ↗</a>
        <a href="/community/engineering">提出工程问题 ↗</a>
      </div>
    </div>
  );
}
export function Resources(props: PageProps & { workspace?: boolean }) {
  const { items, slug } = props;
  if (slug)
    return (
      <Detail
        list={items.filter((i) => i.kind === 'resource')}
        items={items}
        slug={
          slug === 'feishu-solidworks-basics'
            ? series
            : slug === 'feishu-ftc-quickstart'
              ? 'ftc-intro-video'
              : slug
        }
        path={'/resources' + location.search}
        back="资料库"
      />
    );
  return <ResourceShelf {...props} />;
}
export function News(props: PageProps) {
  return <Catalog {...props} path="/news" />;
}
export function Media(props: PageProps) {
  return <Catalog {...props} path="/media" />;
}
