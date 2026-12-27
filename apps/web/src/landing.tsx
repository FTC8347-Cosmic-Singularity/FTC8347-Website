import { Badge, GithubAccount, useIdentity } from './identity';
import { DecisionLayer } from './decision';
import { rememberRow, useReadingPosition } from './portal/readingPosition';
import { createRoot } from 'react-dom/client';
import { FlightDeck } from './flightDeck';
import { ArrowUpRight, UserRound, Search } from 'lucide-react';
import { lazy, Suspense, useState, useEffect } from 'react';
import type { Site } from './api';
import { Hero } from './hero';
import { Dispatch, FrontPage } from './portal/front';
import { LogoContext } from './portal/logo';

import '@fontsource/barlow-condensed/latin-800.css';
import './theme.css';
import './frame.css';
import { useMotion } from './motion';
import './portal/portal.css';
import { pages } from './portal/schema';
import { Find } from './portal/find';
import { usePublicIndex } from './portal/publicIndex';
import { type PublicData, request, reason } from './portal/client';
import { Team, News, Media, Resources } from './portal/library';
import { Seasons, Tool } from './portal/engineering';
import { Events, Support, BrandPage } from './portal/outreach';
import { Community } from './portal/community';
import './flightDeck.css';
import type { PageProps } from './portal/model';
const Manage = lazy(() => import('./portal/manage'));
const MatchCenter = lazy(() =>
  import('./portal/matches').then((module) => ({ default: module.MatchCenter })),
);
const [, page, slug = ''] = location.pathname.split('/');
const titles: Record<string, string> = { ...pages, manage: '网站管理', search: '站内搜索' };
const heading = Object.hasOwn(titles, page) ? titles[page] : page ? '页面不存在' : '首页';
const sections: Record<string, React.ComponentType<PageProps>> = {
  team: Team,
  news: News,
  media: Media,
  seasons: Seasons,
  events: Events,
  support: Support,
  brand: BrandPage,
  resources: Resources,
  tool: Tool,
};
function Reviewed() {
  const { rows } = usePublicIndex(!slug);
  const kind: Record<string, string> = {
    news: 'post',
    resources: 'resource',
    team: 'profile',
    seasons: 'season',
  };
  if (slug || (page && !kind[page])) return null;
  const visible = page ? rows.filter((i) => i.kind === kind[page]) : rows.slice(0, 6);
  if (!visible.length) return null;
  return (
    <section className="wrap piece paper">
      <h2>{page ? '更多' + pages[page] : '最新发布'}</h2>
      {visible.map((i) => (
        <a key={i.path} className="entry" href={'/work' + i.path}>
          <h3>{i.title}</h3>
          <p>{i.summary}</p>
          <ArrowUpRight className="go" />
        </a>
      ))}
    </section>
  );
}
function Shell({ githubOnly, items, wall, workspace, sections: departments }: PublicData) {
  useReadingPosition();
  useMotion();
  const { value: user, error } = useIdentity(!!githubOnly);
  const waiting = githubOnly && !user && !error;
  const account =
    githubOnly &&
    (!user?.portal ||
      new URLSearchParams(location.search).has('account') ||
      location.hash.startsWith('#invite'));
  const title = page === 'manage' && account ? (user ? '我的账号' : '登录或注册') : heading;
  const link = githubOnly && !(user?.portal && user.roles.includes('admin')) ? '/manage?account' : '/manage';
  const caption = githubOnly ? (waiting ? '…' : user ? '我的账号' : '登录 / 注册') : '登录与管理';
  const home = items.find((i) => i.kind === 'home'),
    name = home?.title || 'FTC Robotics',
    team = home?.category || 'FTC';
  const nav = items.find((i) => i.kind === 'navigation')?.tags ?? Object.keys(pages);
  const site: Site = {
    site: {
      title: name,
      teamNumber: team,
      logo: home?.url ? { url: home.url, thumbnail: home.url, alt: name } : undefined,
      summary: '',
    },
    navigation: { header: [], footer: [] },
    features: {},
    categories: [],
    currentSeason: null,
  };
  const props = { team, name, slug, items, sections: departments, workspace };
  const visible = Object.keys(pages).filter(
    (id) => nav.includes(id) || (id === 'matches' && nav.includes('events') && !nav.includes('matches')),
  );
  const current = items.find((i) => i.id === slug);
  useEffect(() => {
    document.title = [current?.title, page && title, name + ' · FTC ' + team].filter(Boolean).join(' | ');
  }, [name, team, current, title]);
  const Section = Object.hasOwn(sections, page) ? sections[page] : undefined;
  return (
    <LogoContext.Provider value={home?.url || '/orbit.svg'}>
      <FlightDeck
        route={page}
        visible={visible}
        title={title}
        team={team}
        logo={home?.url || '/orbit.svg'}
        workspace={workspace}
        detail={!!slug}
        account={
          <a
            className="account"
            href={link}
            aria-label={user ? undefined : githubOnly ? caption : '登录与网站管理'}
          >
            {user ? (
              <Badge user={user} />
            ) : (
              <>
                <UserRound size={20} />
                <span>{caption}</span>
              </>
            )}
          </a>
        }
      >
        <main id="content" tabIndex={-1} onClickCapture={rememberRow} data-page={page || 'home'}>
          {!page ? (
            <>
              <Hero
                site={site}
                dispatch={<Dispatch items={items} visible={visible} />}
                city={home?.extra || ''}
                block={{
                  id: 'intro',
                  type: 'hero',
                  heading: name,
                  body: home?.body || 'FIRST 科技挑战赛机器人战队',
                  image: home?.image ? { url: home.image, alt: '', thumbnail: home.image } : undefined,
                  buttons: [
                    { label: '赛事中心', href: '/matches' },
                    { label: '了解战队', href: '/team' },
                    { label: '赛季档案', href: '/seasons' },
                  ].filter((a) => visible.includes(a.href.slice(1))),
                }}
              />
              <FrontPage {...props} visible={visible} />
            </>
          ) : page === 'matches' ? (
            <Suspense
              fallback={
                <p className="wrap" role="status">
                  正在打开赛事中心…
                </p>
              }
            >
              <MatchCenter />
            </Suspense>
          ) : (
            <>
              <div className="fd-sheet paper">
                {page === 'community' ? (
                  <Community {...props} wall={wall} />
                ) : page === 'manage' ? (
                  <Suspense
                    fallback={
                      <div className="port-desk">
                        <p className="port-loading" role="status">
                          正在加载…
                        </p>
                      </div>
                    }
                  >
                    {waiting ? (
                      <p role="status">正在核验账号…</p>
                    ) : account ? (
                      error && error.status !== 401 ? (
                        <p role="alert">{error.message}</p>
                      ) : (
                        <GithubAccount key={user?.id} user={user} />
                      )
                    ) : (
                      <Manage key={user?.id} github={githubOnly} />
                    )}
                  </Suspense>
                ) : page === 'search' ? (
                  <Find {...props} />
                ) : Section ? (
                  <Section {...props} />
                ) : (
                  <section className="stack">
                    <h2>找不到这个页面</h2>
                    <a className="call" href="/search">
                      站内搜索 <Search size={20} />
                    </a>
                    <a href="/">返回首页</a>
                  </section>
                )}
              </div>
            </>
          )}
          {workspace && (!page || ['team', 'news', 'seasons'].includes(page)) && <Reviewed />}
        </main>
      </FlightDeck>
    </LogoContext.Provider>
  );
}
function Portal() {
  const [data, set] = useState<PublicData>(),
    [error, warn] = useState('');
  useEffect(() => {
    request<PublicData>('site')
      .then(set)
      .catch((e) => warn(reason(e)));
  }, []);
  if (error)
    return (
      <main className="wrap paper stack">
        <p role="alert">{error}</p>
        <button className="btn ink" onClick={() => location.reload()}>
          重新加载
        </button>
      </main>
    );
  return data ? (
    <Shell {...data} />
  ) : (
    <div className="boot" role="status">
      <img alt="正在加载" src="/orbit.svg" />
    </div>
  );
}
window.addEventListener('pageshow', (e) => {
  if (e.persisted) location.reload();
});
createRoot(document.getElementById('root')!).render(
  <DecisionLayer>
    <Portal />
  </DecisionLayer>,
);
