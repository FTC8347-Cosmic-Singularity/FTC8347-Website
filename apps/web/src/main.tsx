import { useIdentity } from './identity';
import { DecisionLayer } from './decision';
import { lazy, Suspense, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { path, query, labels, useApi, web, workspace, type Site, type Account, type Content } from './api';
import { Header, Links, Notice, AccountPanel } from './shell';
import { Collection, Article } from './content';
import '@fontsource/barlow-condensed/latin-800.css';
import './theme.css';
import './frame.css';
import './flightDeck.css';
import { useMotion } from './motion';
const Studio = lazy(() => import('./studio'));
function LoginResult({ user }: { user?: Account }) {
  const failure = query.get('error');
  if (failure) {
    const messages = new Map([
      [
        'INVITATION_REQUIRED',
        '这个身份还没有绑定网站账号。已有账号请先登录网站管理，再到「我的身份」绑定。新队员请联系管理员获取邀请。',
      ],
      ['LOGIN_CANCELLED', '已取消授权。需要时可以重新登录。'],
      ['IDENTITY_IN_USE', '这个身份已绑定，请使用原账号登录。'],
      ['AWAITING_APPROVAL', '入队申请正在等待管理员复核。'],
      [
        'INVITATION_INVALID',
        '网站或工作区邀请有误、已过期、已撤回或已使用。已提交申请请等待复核，否则请联系管理员重发。',
      ],
      ['FLOW_EXPIRED', '登录请求已过期，请从本页重新开始。'],
      ['REAUTH_REQUIRED', '绑定前请先退出并重新登录网站账号。'],
    ]);
    return <p role="alert">{messages.get(failure) ?? '未完成身份验证，请重新登录或联系管理员。'}</p>;
  }
  const status = query.get('status');
  if (status === 'pending' || status === 'recovery_pending')
    return (
      <p role="status">
        {status === 'pending' ? '入队' : '身份恢复'}
        申请已提交。管理员复核通过后，用刚才的账号登录，无需再次输入邀请码。
      </p>
    );
  if (user && status === 'linked')
    return <p role="status">绑定完成。可在「我的身份」中查看已绑定的登录方式。</p>;
  return null;
}
function canOpen(user: Account, site: Site) {
  // Accounts also provides personal identity settings for non-admin users.
  if (path === '/accounts') return true;
  if (path === '/archive') return site.features.members && user.roles.includes('archivist');
  // Archivists edit public profiles via a document link from the private archive.
  return (
    user.roles.some((r) => r === 'publisher' || r === 'editor') ||
    (!!query.get('id') && !query.has('media') && user.roles.includes('archivist'))
  );
}
function App() {
  useMotion();
  const site = useApi<Site>('/site'),
    user = useIdentity(true);
  const member = !!user.value?.roles.length;
  const collection = ['/members', '/posts', '/seasons', '/resources', '/search'].includes(path);
  const work = ['/studio', '/archive', '/accounts'].includes(path),
    auth = path === '/auth/complete',
    team = path === '/resources' && query.has('team'),
    checkingUser = !user.value && !user.error;
  const detail = useApi<Content>(
    collection || work || auth || (checkingUser && path.startsWith('/resources/'))
      ? null
      : (member && path.startsWith('/resources/') ? '/team' : '') +
          '/resolve?path=' +
          encodeURIComponent(path),
  );
  const c = detail.value;
  const emptyHome = workspace && path === '/' && detail.error?.status === 404;
  const account = auth || emptyHome || work || (team && !member);
  useEffect(() => {
    document.title = [
      path !== '/' && (c?.title || labels[path.slice(1)]),
      site.value?.site?.title || 'Cosmic Singularity · FTC 8347',
    ]
      .filter(Boolean)
      .join(' | ');
  }, [site.value, c]);
  const unified =
    workspace &&
    path === '/accounts' &&
    user.value?.github &&
    user.value.portal &&
    user.value.roles.includes('admin');
  useEffect(() => {
    if (unified) location.replace('/manage?tab=accounts&view=team');
  }, [unified]);
  if (unified) return <p role="status">正在进入网站管理…</p>;
  if (!site.value || (path === '/' && !c && !detail.error) || (account && checkingUser))
    return site.error ? (
      <Notice error={site.error} />
    ) : (
      <div className="boot" role="status">
        <img src={web('/orbit.svg')} alt="正在加载" />
      </div>
    );
  const data = site.value;
  return (
    <>
      <Header site={data} user={user.value} home={path === '/' && c?.blocks?.[0]?.type === 'hero'} />
      <main className="crew">
        {account ? (
          <div className="wrap paper workspace-pane">
            <Suspense fallback={<Notice />}>
              {work && user.value && canOpen(user.value, data) ? (
                <Studio site={data} user={user.value} />
              ) : (
                <div className="stack work-profile">
                  {workspace && (
                    <a className="crew-home" href="/">
                      ← 返回战队官网
                    </a>
                  )}
                  <h1>{emptyHome ? '队内工作区' : team ? '队内资料' : labels[path.slice(1)]}</h1>
                  {work && user.value && <p role="alert">当前账号无权访问此页面。</p>}
                  {user.error && user.error.status !== 401 && <p role="alert">{user.error.message}</p>}
                  {auth && <LoginResult user={user.value} />}
                  <AccountPanel site={data} user={user.value} />
                </div>
              )}
            </Suspense>
          </div>
        ) : path === '/resources' && checkingUser ? (
          <Notice />
        ) : collection ? (
          <Collection site={data} signed={member} />
        ) : c ? (
          <Article site={data} content={c} />
        ) : (
          <Notice error={detail.error} />
        )}
      </main>
      <div className="fd-base">
        <a href={web('/')}>{data.site?.title}</a>
        <Links links={data.navigation.footer} />
        {data.site?.contact && !data.site.contact.endsWith('@example.org') && (
          <a href={'mailto:' + data.site.contact}>联系战队</a>
        )}
      </div>
    </>
  );
}
window.addEventListener('pageshow', (e) => {
  if (e.persisted) location.reload();
});
createRoot(document.getElementById('root')!).render(
  <DecisionLayer>
    <App />
  </DecisionLayer>,
);
