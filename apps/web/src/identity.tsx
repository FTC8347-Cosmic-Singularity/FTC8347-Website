import { useEffect, useState } from 'react';
import { Github, ArrowUpRight, LogOut } from 'lucide-react';
import { api, useApi, type Account } from './api';
import { roles } from './portal/forms';
import { parseInvitation, invitationHint } from './invitations';
import { InvitationField } from './InvitationField';
import { request, reason } from './portal/client';

export function useIdentity(enabled: boolean) {
  const current = useApi<Account>(enabled ? '/auth/me' : null);
  useEffect(() => {
    if (!enabled) return;
    const check = () => {
      if (document.visibilityState === 'visible') current.refresh();
    };
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }, [enabled, current.refresh]);
  return current;
}
function Avatar({ user }: { user: Account }) {
  const [broken, set] = useState(false);
  const id = user.github?.id;
  return id && !broken && /^\d+$/.test(id) ? (
    <img
      className="gh-avatar"
      alt=""
      referrerPolicy="no-referrer"
      src={'https://avatars.githubusercontent.com/u/' + id + '?s=160'}
      onError={() => set(true)}
    />
  ) : (
    <b className="gh-avatar">{(user.github?.login || user.label).slice(0, 1).toUpperCase()}</b>
  );
}
const handle = (user: Account) =>
  user.github?.login ? '@' + user.github.login : user.github ? 'GitHub #' + user.github.id : user.label;
const role = (user: Account) =>
  user.roles.map((r) => roles[r] || r).join(' · ') || (user.portal ? '收件员' : '访客');
export function Badge({ user }: { user: Account }) {
  return (
    <>
      <Avatar user={user} />
      <span className="gh-id">
        <b>{handle(user)}</b>
        <small>{role(user).split(' · ')[0]}</small>
      </span>
    </>
  );
}
export function Identity({ user }: { user: Account }) {
  const gh = user.github;
  return (
    <div className="gh-profile">
      <Avatar user={user} />
      <div>
        <h2>{handle(user)}</h2>
        <strong>{role(user)}</strong>
        {gh && (
          <>
            <p>GitHub 姓名　{gh.name || (gh.login ? '未填写' : '重新登录后同步')}</p>
            <p>GitHub ID　{gh.id}</p>
          </>
        )}
        {user.roles.length > 0 && user.label !== handle(user) && <p>队内名称　{user.label}</p>}
      </div>
    </div>
  );
}
export function GithubAccount({ user }: { user?: Account }) {
  const initial = new URLSearchParams(location.hash.slice(1)).get('invite');
  const [input, edit] = useState(initial ?? ''),
    [busy, set] = useState(false),
    [message, warn] = useState('');
  const code = parseInvitation(input);
  const [summary, describe] = useState('');
  useEffect(() => {
    let active = true;
    describe('');
    warn('');
    if (code.kind === 'website')
      request<{ role: string }>('invitation', { invite: code.code })
        .then((r) => {
          if (active) describe('网站邀请 · ' + roles[r.role]);
        })
        .catch((e) => {
          if (active) warn(reason(e));
        });
    return () => {
      active = false;
    };
  }, [code.code, code.kind]);
  async function act(action: 'login' | 'invite' | 'logout') {
    if (busy) return;
    set(true);
    warn('');
    try {
      if (action === 'logout') {
        await api('/auth/logout', {});
        location.replace('/');
        return;
      }
      const { url } = await api<{ url: string }>(
        '/auth/github/start',
        action === 'invite' ? { invitation: code.code } : {},
      );
      location.assign(url);
    } catch (e) {
      warn(reason(e));
      set(false);
    }
  }
  return (
    <section className="stack gh-account">
      {user ? (
        <>
          <Identity user={user} />
          <div className="row">
            {user.portal && (
              <a className="btn ink" href="/manage">
                网站管理 <ArrowUpRight />
              </a>
            )}
            {user.roles.length > 0 && (
              <>
                {!(user.portal && user.roles.includes('admin')) && (
                  <a className="btn ink" href="/work/accounts">
                    {user.roles.includes('admin') ? '账号管理' : '我的身份'} <ArrowUpRight />
                  </a>
                )}
                <a className="btn outline" href="/work/resources?team=1">
                  队内资料
                </a>
              </>
            )}
            <a href="/" className="btn outline">
              返回首页
            </a>
          </div>
        </>
      ) : (
        <>
          <h2>使用 GitHub 加入</h2>
          <p>首次授权自动注册访客账号，无需邀请码。已有账号会直接登录。</p>
          {(!input || !code.code) && (
            <button className="btn ink" disabled={busy} onClick={() => act('login')}>
              <Github /> 用 GitHub 登录或注册
            </button>
          )}
        </>
      )}
      {!user?.roles.length && !user?.portal && (
        <details open={initial !== null}>
          <summary>使用队伍邀请</summary>
          <div className="stack">
            <InvitationField
              busy={busy}
              value={input}
              edit={(value) => {
                edit(value);
                history.replaceState(null, '', location.pathname + location.search);
              }}
              summary={summary}
            />
            {code.kind === 'workspace' ? (
              <p>工作区邀请需要管理员复核。</p>
            ) : code.kind === 'incomplete' ? (
              <p>{invitationHint}</p>
            ) : null}
            <button
              className="btn ink"
              disabled={busy || !code.code || (code.kind === 'website' && !summary)}
              onClick={() => act('invite')}
            >
              <Github /> 用 GitHub 接受邀请
            </button>
          </div>
        </details>
      )}
      {message && <p role="alert">{message}</p>}
      {user && (
        <button className="btn outline" disabled={busy} onClick={() => act('logout')}>
          <LogOut />
          退出登录
        </button>
      )}
    </section>
  );
}
