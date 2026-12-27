import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  LogOut,
  Menu as MenuIcon,
  Search,
  UserRound,
  X,
} from 'lucide-react';
import {
  api,
  labels,
  path,
  query,
  useApi,
  web,
  workspace,
  type Site,
  type Menu,
  type Account,
  type LoginMethods,
  type Link,
  type RequestError,
} from './api';
import { invitationHint, invitationPath, mayBeWebsitePrefix, parseInvitation } from './invitations';
import { InvitationField } from './InvitationField';
import { Tooltip } from './Tooltip';
export function Notice({ error }: { error?: RequestError }) {
  return (
    <section className="wrap notice" role="status">
      {!error ? (
        '正在加载…'
      ) : (
        <>
          <h2>{error.status === 404 ? '内容不存在或已停止公开' : error.message}</h2>
          <div className="row">
            <a className="btn" href="/">
              {workspace ? '返回官网' : '返回首页'}
            </a>
            <button className="btn ink" onClick={() => location.reload()}>
              重新加载
            </button>
          </div>
        </>
      )}
    </section>
  );
}
export function Target({
  link,
  children,
  className,
}: {
  link: Link;
  children?: ReactNode;
  className?: string;
}) {
  return link.href ? (
    <a
      className={className}
      aria-current={
        link.href === path || (link.href !== '/' && path.startsWith(link.href + '/')) ? 'page' : undefined
      }
      href={web(link.href)}
    >
      {children || link.label}
    </a>
  ) : (
    <span>
      {link.label} · {link.closedText}
    </span>
  );
}
export function Links({ links }: { links: Menu[] }) {
  return links.map((m, i) => (
    <div key={i} className="navitem">
      {m.target && <Target link={{ ...m.target, label: m.label }} />}
      {!!m.children.length && (
        <details>
          <summary aria-label={m.label + '子菜单'}>
            {!m.target && m.label}
            <ChevronDown size={18} />
          </summary>
          <div>
            {m.children.map((l, j) => (
              <Target key={j} link={l} />
            ))}
          </div>
        </details>
      )}
    </div>
  ));
}
export function Brand({ site, light = false }: { site: Site; light?: boolean }) {
  return (
    <a
      className="brand"
      data-long={(site.site?.teamNumber?.length || 0) > 5 || undefined}
      aria-label={workspace ? '工作区首页' : '返回首页'}
      href={web('/')}
    >
      <img
        data-orbit={!site.site?.logo?.url || undefined}
        src={site.site?.logo?.url || web(light ? '/orbit-ink.svg' : '/orbit.svg')}
        alt=""
      />
      <span>{site.site?.teamNumber || '8347'}</span>
    </a>
  );
}
export function Modal({
  title,
  close,
  children,
  returnFocus,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  returnFocus?: HTMLElement | null;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const backdrop = useRef<{ pointer: number; x: number; y: number; released: boolean } | null>(null);
  useLayoutEffect(() => {
    const d = ref.current!;
    const active = document.activeElement;
    const source = returnFocus ?? (active instanceof HTMLElement ? active : null);
    const left = window.scrollX;
    const top = window.scrollY;
    d.showModal();
    d.querySelector<HTMLInputElement>('.search input')?.focus({ preventScroll: true });
    return () => {
      const dismissing = d.open && d.contains(document.activeElement);
      d.close();
      const current = document.activeElement;
      if (
        source?.isConnected &&
        (current === document.body || (dismissing && returnFocus && current === active))
      )
        source.focus({ preventScroll: true });
      if (dismissing && source?.isConnected && (window.scrollX !== left || window.scrollY !== top))
        window.scrollTo({ left, top, behavior: 'instant' });
    };
  }, []);

  function isBackdrop(dialog: HTMLDialogElement, x: number, y: number) {
    const bounds = dialog.getBoundingClientRect();
    return x < bounds.left || x >= bounds.right || y < bounds.top || y >= bounds.bottom;
  }

  return (
    <dialog
      aria-label={title}
      ref={ref}
      data-shared-modal=""
      data-drawer={title === '全部栏目' || title === '导航' || undefined}
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        close();
      }}
      onClose={(event) => {
        if (event.target === event.currentTarget && !event.currentTarget.open) close();
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Tab' || event.defaultPrevented) return;
        const dialog = event.currentTarget;
        if (event.target instanceof Element && event.target.closest('dialog') !== dialog) return;
        const controls = Array.from(
          dialog.querySelectorAll<HTMLElement>(
            'a[href], button, input, select, textarea, summary, [tabindex], [contenteditable="true"]',
          ),
        ).filter(
          (element) =>
            element.tabIndex >= 0 &&
            !element.matches(':disabled') &&
            !element.closest('[inert]') &&
            element.getClientRects().length &&
            getComputedStyle(element).visibility === 'visible',
        );
        const first = controls[0];
        const last = controls.at(-1);
        const current = document.activeElement;
        const boundary = event.shiftKey ? first : last;
        if (current !== boundary && controls.some((element) => element === current)) return;
        event.preventDefault();
        const next = event.shiftKey ? last : first;
        if (!next) return;
        next.focus({ preventScroll: true });
        const bounds = dialog.getBoundingClientRect();
        const item = next.getBoundingClientRect();
        const header = dialog.querySelector('.modal > .split:first-child');
        const top =
          header && getComputedStyle(header).position === 'sticky'
            ? header.getBoundingClientRect().bottom
            : bounds.top;
        if (next === first) dialog.scrollTop = 0;
        else if (item.bottom > bounds.bottom) dialog.scrollTop += item.bottom - bounds.bottom;
        else if (item.top < top) dialog.scrollTop -= top - item.top;
      }}
      onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0) return;
        const outside =
          event.target === event.currentTarget &&
          isBackdrop(event.currentTarget, event.clientX, event.clientY);
        backdrop.current = outside
          ? { pointer: event.pointerId, x: event.clientX, y: event.clientY, released: false }
          : null;
        if (outside) event.preventDefault();
      }}
      onPointerMove={(event) => {
        const press = backdrop.current;
        if (
          press?.pointer === event.pointerId &&
          Math.hypot(event.clientX - press.x, event.clientY - press.y) > 8
        )
          backdrop.current = null;
      }}
      onPointerUp={(event) => {
        if (backdrop.current?.pointer !== event.pointerId) return;
        backdrop.current.released = isBackdrop(event.currentTarget, event.clientX, event.clientY);
      }}
      onPointerCancel={(event) => {
        if (backdrop.current?.pointer === event.pointerId) backdrop.current = null;
      }}
      onClick={(event) => {
        const dismiss =
          backdrop.current?.released && event.target === event.currentTarget && event.detail > 0;
        backdrop.current = null;
        if (dismiss) close();
      }}
    >
      <div className="modal stack">
        <div className="split">
          <h2>{title}</h2>
          <button type="button" className="icon" aria-label="关闭" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
import { Badge, Identity } from './identity';
export function AccountPanel({ user, site }: { user?: Account; site: Site }) {
  const { value, error } = useApi<LoginMethods>('/auth/providers');
  const [msg, set] = useState(''),
    [busy, wait] = useState(false),
    [accepting, accept] = useState(false),
    [invite, code] = useState('');
  const invitation = parseInvitation(invite);
  const usingInvite = !user && accepting;
  const toWebsite = usingInvite && invitation.kind === 'website';
  const blocked = usingInvite && invitation.kind !== 'workspace';
  const summary = toWebsite
    ? '网站邀请'
    : invitation.kind === 'workspace' && !mayBeWebsitePrefix(invite)
      ? '工作区邀请'
      : '';
  async function act(kind: string, id?: string) {
    if (busy || (kind === 'login' && blocked)) return;
    wait(true);
    set('');
    try {
      if (kind === 'logout') {
        await api('/auth/logout', {});
        location.replace('/');
      } else if (!workspace && kind === 'demo') {
        await api('/auth/demo', { as: id });
        location.reload();
      } else {
        const r = await api<{ url: string }>(`/auth/${id}/start`, {
          bind: !!user,
          invitation: usingInvite ? invitation.code : undefined,
        });
        location.assign(r.url);
      }
    } catch (e) {
      set((e as Error).message);
      wait(false);
    }
  }
  return (
    <>
      {workspace && !user && (
        <a className="btn ink" href="/manage">
          登录或注册访客账号 <ArrowRight />
        </a>
      )}
      {user && (
        <>
          {user.github ? (
            <>
              <Identity user={user} />
              {!(user.portal && user.roles.includes('admin')) && (
                <a className="btn ink" href="/manage?account">
                  账号详情 <ArrowRight />
                </a>
              )}
              {user.portal && (
                <a className="btn ink" href="/manage">
                  网站管理 <ArrowRight />
                </a>
              )}
            </>
          ) : (
            <strong>{user.label}</strong>
          )}
          {user.roles.some((x) => ['publisher', 'editor'].includes(x)) && (
            <a className="btn ink" href={web('/studio')}>
              内容工作台 <ArrowRight />
            </a>
          )}
          {site.features.members && user.roles.includes('archivist') && (
            <a className="btn ink" href={web('/archive')}>
              内部队员档案 <ArrowRight />
            </a>
          )}
          {!(workspace && user.github && user.portal && user.roles.includes('admin')) && (
            <a className="btn ink" href={web('/accounts')}>
              {user.roles.includes('admin') ? '账号管理' : '我的身份'} <ArrowRight />
            </a>
          )}
          {user.roles.length > 0 && site.features.resources && (
            <a className="btn outline" href={web('/resources?team=1')}>
              队内资料
            </a>
          )}
        </>
      )}
      {!value ? (
        error ? (
          <p role="alert">{error.message}</p>
        ) : (
          <p role="status">正在加载登录方式…</p>
        )
      ) : !workspace && value.demo ? (
        <>
          {!user && (
            <>
              <p>本机演示使用临时账号，重启后清空。请勿录入真实队员资料。</p>
              {Object.entries({ owner: '管理者', editor: '编辑', member: '队员', archivist: '档案员' }).map(
                ([key, name]) => (
                  <button className="btn ink" disabled={busy} key={key} onClick={() => act('demo', key)}>
                    {name}演示 <ArrowRight />
                  </button>
                ),
              )}
            </>
          )}
        </>
      ) : (
        <>
          {!user && value.providers.length > 0 && (
            <details
              className="provider-invite"
              onToggle={(e) => {
                accept(e.currentTarget.open);
                set('');
                if (!e.currentTarget.open) code('');
              }}
            >
              <summary>使用工作区邀请码</summary>
              <InvitationField
                summary={summary}
                busy={busy}
                value={invite}
                edit={(value) => {
                  code(value);
                  set('');
                }}
              />
              <div role="status">
                {toWebsite ? (
                  workspace ? (
                    <a href={invitationPath(invitation.code)}>继续注册网站账号 →</a>
                  ) : (
                    '这是网站邀请，请在发出邀请的官网注册。'
                  )
                ) : invitation.kind === 'workspace' ? (
                  <p>{!summary && '网站邀请码请继续输入至 64 位。'}工作区邀请需本人授权，再由管理员复核。</p>
                ) : invitation.kind === 'incomplete' ? (
                  <p>{invitationHint}</p>
                ) : (
                  workspace && <a href={invitationPath('')}>使用网站邀请注册 →</a>
                )}
              </div>
            </details>
          )}
          {!user?.github &&
            !toWebsite &&
            value.providers.map((p) => (
              <button
                key={p.id}
                className="btn ink"
                disabled={busy || blocked}
                onClick={() => act('login', p.id)}
              >
                {user ? '绑定' : '使用'} {p.label}
                {!user && (usingInvite ? ' 继续' : ' 登录')}
              </button>
            ))}
          {!workspace && !user && !value.providers.length && <p>尚未配置登录服务。</p>}
        </>
      )}
      {user && (
        <button className="btn" disabled={busy} onClick={() => act('logout')}>
          退出登录 <LogOut size={18} />
        </button>
      )}
      {msg && <p role="alert">{msg}</p>}
    </>
  );
}
export function SearchBox() {
  return (
    <form action={web('/search')} className="row search">
      <input
        type="search"
        name="q"
        placeholder="搜索文章、队员、赛季与资料"
        aria-label="关键词"
        defaultValue={query.get('q') || ''}
        required
        maxLength={100}
      />
      <button className="btn" aria-label="提交搜索">
        <Search />
      </button>
    </form>
  );
}
export function Header({ site, user }: { site: Site; user?: Account; home: boolean }) {
  const [panel, open] = useState('');
  const source = useRef<HTMLElement | null>(null);
  function show(name: string, trigger: HTMLElement) {
    source.current = trigger;
    open(name);
  }
  const menus =
    site.navigation.header.length || !workspace
      ? site.navigation.header
      : ['posts', 'members', 'seasons', 'resources']
          .filter((key) => key === 'posts' || site.features[key])
          .map((key) => ({
            label: labels[key],
            target: { label: labels[key], href: '/' + key },
            children: [],
          }));
  const navigation = (
    <nav className="fd-work-links">
      {workspace && <a href="/">返回官网</a>}
      <Links links={menus} />
    </nav>
  );
  return (
    <>
      <header className="fd-bar fd-work">
        <Brand site={site} />
        {navigation}
        <div className="tools">
          <Tooltip text="站内搜索">
            {(trigger) => (
              <button
                {...trigger}
                aria-label="搜索"
                aria-haspopup="dialog"
                onClick={(event) => show('站内搜索', event.currentTarget)}
              >
                <Search />
              </button>
            )}
          </Tooltip>
          <button
            className="account"
            aria-label={user ? '我的账号' : '队员登录'}
            aria-haspopup="dialog"
            onClick={(event) => show(user ? '我的账号' : '队员登录', event.currentTarget)}
          >
            {user?.github ? (
              <Badge user={user} />
            ) : (
              <>
                <UserRound size={20} />
                <span>{user ? '我的账号' : '队员登录'}</span>
              </>
            )}
          </button>
          <Tooltip text="全部栏目">
            {(trigger) => (
              <button
                {...trigger}
                aria-label="导航"
                aria-haspopup="dialog"
                aria-expanded={panel === '导航'}
                onClick={(event) => show('导航', event.currentTarget)}
              >
                <MenuIcon />
              </button>
            )}
          </Tooltip>
        </div>
      </header>
      {panel && (
        <Modal title={panel} close={() => open('')} returnFocus={source.current}>
          {panel === '导航' ? (
            navigation
          ) : panel === '站内搜索' ? (
            <SearchBox />
          ) : (
            <AccountPanel site={site} user={user} />
          )}
        </Modal>
      )}
    </>
  );
}
export function Pager({ page, pages }: { page: number; pages: number }) {
  function url(i: number) {
    const params = new URLSearchParams(query);
    params.set('page', String(i));
    return '?' + params;
  }
  return pages > 1 ? (
    <div className="pager row">
      {page > 1 && (
        <a className="icon" aria-label="上一页" href={url(page - 1)}>
          <ArrowLeft />
        </a>
      )}
      {page} / {pages}
      {page < pages && (
        <a className="icon" aria-label="下一页" href={url(page + 1)}>
          <ArrowRight />
        </a>
      )}
    </div>
  ) : null;
}
