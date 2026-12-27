import { ArrowUp, Menu, Search } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Modal } from './shell';
import { Tooltip } from './Tooltip';
import { pages } from './portal/schema';

const groups = [
  { label: '竞赛', routes: ['matches', 'seasons', 'events'] },
  { label: '队伍', routes: ['team', 'news', 'media', 'brand'] },
  { label: '技术资料', routes: ['resources', 'tool'] },
  { label: '参与', routes: ['community', 'support'] },
];
const surface: Record<string, string> = {
  tool: 'pulley',
  media: 'lens',
  brand: 'emblem',
};
type FrameProps = {
  children: ReactNode;
  route: string;
  visible: string[];
  title: string;
  team: string;
  logo: string;
  account: ReactNode;
  workspace?: boolean;
  detail?: boolean;
};

export function FlightDeck({
  children,
  route,
  visible,
  title,
  team,
  logo,
  account,
  workspace,
  detail,
}: FrameProps) {
  const [open, menu] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    function restoreMenu() {
      const { menuScroll, ...rest } = history.state ?? {};
      if (!Number.isFinite(menuScroll)) return;
      history.replaceState(rest, '');
      window.scrollTo({ top: menuScroll, behavior: 'instant' });
      menuButton.current?.focus({ preventScroll: true });
    }
    if (
      performance
        .getEntriesByType('navigation')
        .some((entry) => (entry as PerformanceNavigationTiming).type === 'back_forward')
    )
      restoreMenu();
    const restoreCached = (event: PageTransitionEvent) => {
      if (event.persisted) restoreMenu();
    };
    window.addEventListener('pageshow', restoreCached);
    return () => window.removeEventListener('pageshow', restoreCached);
  }, []);
  const [atTop, setAtTop] = useState(() => window.scrollY < 24);
  useEffect(() => {
    if (route) return;
    const marker = document.getElementById('fd-top-marker');
    if (!marker) return;
    const observer = new IntersectionObserver(([entry]) => setAtTop(entry.isIntersecting));
    observer.observe(marker);
    return () => observer.disconnect();
  }, [route]);
  const sections = groups
    .map((g) => ({ ...g, routes: g.routes.filter((r) => visible.includes(r)) }))
    .filter((g) => g.routes.length);
  const primary = ['matches', 'team', 'resources', 'community'].filter((p) => visible.includes(p));
  if (route && visible.includes(route) && !primary.includes(route)) primary.push(route);
  const object = surface[route];
  return (
    <div className={route ? 'fd fd-inside' : 'fd fd-home'} data-route={route || 'home'} id="top">
      {!route && <div className="fd-top-marker" id="fd-top-marker" aria-hidden="true" />}
      <a href="#content" className="skip-content">
        跳到正文
      </a>
      <div className="fd-body">
        <header className="fd-bar" data-cover={!route && atTop ? '' : undefined}>
          <a className="fd-brand" href="/" aria-label={'FTC ' + team + ' 首页'}>
            <img src={logo} alt="" />
            <b>{team}</b>
          </a>
          <nav aria-label="主要栏目">
            {primary.map((key) => (
              <a key={key} href={'/' + key} aria-current={key === route ? 'page' : undefined}>
                {pages[key]}
              </a>
            ))}
          </nav>
          <div className="tools">
            <Tooltip<HTMLAnchorElement> text="站内搜索">
              {(trigger) => (
                <a
                  {...trigger}
                  href="/search"
                  aria-label="搜索"
                  aria-current={route === 'search' ? 'page' : undefined}
                >
                  <Search size={20} aria-hidden />
                </a>
              )}
            </Tooltip>
            {account}
            <button
              className="fd-menu-trigger"
              ref={menuButton}
              aria-label="导航"
              aria-haspopup="dialog"
              aria-expanded={open}
              onClick={() => menu(true)}
            >
              <Menu size={21} aria-hidden />
              <span>菜单</span>
            </button>
          </div>
        </header>
        {open && (
          <Modal title="全部栏目" close={() => menu(false)}>
            <nav
              className="fd-map"
              aria-label="栏目目录"
              onClick={(event) => {
                if (
                  event.defaultPrevented ||
                  event.button !== 0 ||
                  event.metaKey ||
                  event.ctrlKey ||
                  event.altKey ||
                  event.shiftKey
                )
                  return;
                if (!(event.target instanceof Element) || !event.target.closest('a[href]')) return;
                history.replaceState({ ...history.state, menuScroll: window.scrollY }, '');
                menu(false);
              }}
            >
              {sections.map((group) => (
                <section key={group.label}>
                  <h3>{group.label}</h3>
                  {group.routes.map((key) => (
                    <a key={key} href={'/' + key} aria-current={key === route ? 'page' : undefined}>
                      {pages[key]}
                    </a>
                  ))}
                </section>
              ))}
              {workspace && (
                <section>
                  <a className="fd-map-work" href="/work/">
                    队员工作区
                  </a>
                </section>
              )}
            </nav>
          </Modal>
        )}
        {route && !detail && route !== 'matches' && route !== 'manage' && (
          <div className="fd-title">
            <h1>{title}</h1>
            {object && (
              <div className="fd-object" aria-hidden>
                <img alt="" src={'/assembly-' + object + '.webp'} width={560} height={360} />
              </div>
            )}
          </div>
        )}
        {children}
        <footer className="fd-base">
          <a href="/" className="fd-footer-brand" aria-label={'Cosmic Singularity 首页'}>
            <img src={logo} alt="" width={64} height={48} />
            <span>
              <b>#{team}</b> Cosmic Singularity
            </span>
          </a>
          <nav aria-label="页脚导航">
            {workspace && <a href="/work/">队员工作区</a>}
            {visible.includes('support') && <a href="/support">加入与合作</a>}
            {visible.includes('brand') && <a href="/brand">品牌中心</a>}
          </nav>
          <a href="#top" className="fd-to-top">
            <ArrowUp size={19} aria-hidden /> 返回顶部
          </a>
        </footer>
      </div>
    </div>
  );
}
