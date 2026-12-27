import { FirstBoard } from './firstBoard';
import { Selection } from './selection';
import { useState } from 'react';
import { ArrowRight, CalendarDays, ChevronLeft, ChevronRight, Newspaper } from 'lucide-react';
import { Memories } from './library';
import { SectionIcon } from './sectionIcon';
import type { Entry, PageProps } from './model';
import './front.css';

type Front = PageProps & { visible: string[] };
const byDate = (a: Entry, b: Entry) => (b.date || '').localeCompare(a.date || '');
const dateKey = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' });

export function Dispatch({ items, visible }: Pick<Front, 'items' | 'visible'>) {
  const [index, select] = useState(0);
  const today = dateKey.format(new Date());
  const events = visible.includes('events')
    ? items
        .filter((i) => i.kind === 'event' && i.date && i.date >= today)
        .sort((a, b) => byDate(b, a))
        .slice(0, 3)
    : [];
  const news = visible.includes('news')
    ? items
        .filter((i) => i.kind === 'news')
        .sort(byDate)
        .slice(0, 3)
    : [];
  const set = events.length ? events : news;
  if (!set.length) return null;
  const active = index % set.length;
  const current = set[active];
  const event = current.kind === 'event';
  const Glyph = event ? CalendarDays : Newspaper;
  const move = (step: number) => select((i) => (i + step + set.length) % set.length);
  return (
    <section className="dispatch" aria-label="最新日程与新闻">
      <div aria-live="polite" aria-atomic="true">
        <a href={(event ? '/events/' : '/news/') + encodeURIComponent(current.id)} key={current.id}>
          <span className="dispatch-type">
            <Glyph size={20} aria-hidden />
            {event ? (active === 0 ? '下一场' : '即将举行') : '战队动态'}
          </span>
          {current.date && <time dateTime={current.date}>{current.date.replaceAll('-', '.')}</time>}
          <strong>{current.title}</strong>
          <ArrowRight size={19} aria-hidden />
        </a>
      </div>
      {set.length > 1 && (
        <div className="dispatch-pages">
          <button aria-label="上一条动态" onClick={() => move(-1)}>
            <ChevronLeft aria-hidden />
          </button>
          <button aria-label="下一条动态" onClick={() => move(1)}>
            <ChevronRight aria-hidden />
          </button>
        </div>
      )}
    </section>
  );
}

function SeasonsPreview({ items }: Pick<Front, 'items'>) {
  const seasons = items
    .filter((i) => i.kind === 'season')
    .sort((a, b) => (b.category || '').localeCompare(a.category || ''));
  const [id, choose] = useState('');
  const season = seasons.find((s) => s.id === id) ?? seasons[0];
  if (!season) return null;
  const robots = items.filter((i) => i.related === season.id && i.kind === 'robot');
  const results = items.filter((i) => i.related === season.id && i.kind === 'result');
  const orionPhoto =
    robots.some((r) => r.id === 'orion-v1') && items.some((i) => i.id === 'feishu-engineering-notes');
  const photo = season.image || (orionPhoto ? '/mech/orion-i.webp' : '');
  const caption = season.image ? '' : orionPhoto ? 'ORION I 整车实拍' : '机构示意';
  return (
    <section className="season-index home-season">
      <div className="home-season-head">
        <h2>赛季档案</h2>
        {seasons.length > 1 && (
          <Selection className="segments" label="选择赛季">
            {seasons.map((s) => (
              <button key={s.id} aria-pressed={s.id === season.id} onClick={() => choose(s.id)}>
                {s.category && /^\d{4}$/.test(s.category)
                  ? `${s.category}–${Number(s.category) + 1}`
                  : s.category || s.title}
              </button>
            ))}
          </Selection>
        )}
      </div>
      <a href={'/seasons/' + encodeURIComponent(season.id)} className="season-view" aria-live="polite">
        <div key={season.id}>
          <strong>{season.title}</strong>
          {!!robots.length && (
            <ul>
              {robots.map((r) => (
                <li key={r.id}>{r.title}</li>
              ))}
            </ul>
          )}
          <span>
            {results.length ? `赛季记录 · ${results.length} 站` : '查看赛季记录'}
            <ArrowRight aria-hidden />
          </span>
        </div>
        <img
          key={season.id + '-art'}
          className={photo ? 'season-photo' : 'season-assembly'}
          src={photo || '/assembly-gear.webp'}
          loading="lazy"
          alt=""
        />
        {caption && <small className="season-illustration-caption">{caption}</small>}
      </a>
    </section>
  );
}

export function FrontPage(props: Front) {
  const { visible, items, sections } = props;
  const news = items
    .filter((i) => i.kind === 'news')
    .sort(byDate)
    .slice(0, 4);
  const tool = items.find((i) => i.kind === 'tool');
  const lead = news[0];
  return (
    <div className="wrap fd-feed" id="feed">
      {visible.includes('matches') && <FirstBoard />}
      {visible.includes('seasons') && <SeasonsPreview items={items} />}
      {visible.includes('news') && lead && (
        <section className="home-journal">
          <h2>战队动态</h2>
          <a className="home-journal-lead" href={'/news/' + encodeURIComponent(lead.id)}>
            {lead.image && <img src={lead.image} alt="" loading="lazy" />}
            <div>
              {lead.date && <time dateTime={lead.date}>{lead.date}</time>}
              <h3>{lead.title}</h3>
            </div>
            <ArrowRight size={25} aria-hidden />
          </a>
          <div className="home-journal-index">
            {news.slice(1).map((i) => (
              <a href={'/news/' + encodeURIComponent(i.id)} key={i.id}>
                {i.date && <time dateTime={i.date}>{i.date}</time>}
                <h3>{i.title}</h3>
              </a>
            ))}
            <a className="home-journal-more" href="/news">
              全部新闻 <ArrowRight size={18} aria-hidden />
            </a>
          </div>
        </section>
      )}
      {visible.includes('media') && <Memories {...props} />}
      <div className="home-workshop">
        {visible.includes('resources') && (
          <section className="home-file-index">
            <div>
              <h2>资料分享</h2>
              <a href="/resources">
                全部资料 <ArrowRight size={18} aria-hidden />
              </a>
            </div>
            <div>
              {sections?.map((s) => (
                <a key={s.id} href={'/resources?section=' + s.id}>
                  <SectionIcon id={s.id} />
                  {s.name}
                </a>
              ))}
            </div>
          </section>
        )}
        {tool && visible.includes('tool') && (
          <a className="home-workbench" href="/tool">
            <img alt="" src="/assembly-pulley.webp" loading="lazy" width={486} height={408} />
            <div>
              <span>开源工具</span>
              <h2>{tool.title}</h2>
            </div>
            <ArrowRight size={28} aria-hidden />
          </a>
        )}
      </div>
    </div>
  );
}
