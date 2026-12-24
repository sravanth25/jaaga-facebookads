import React, { useEffect, useState } from 'react';
import App from '../../App';
import { api } from '../../lib/api';
import { errorBox, primary } from '../../lib/ui';

type State = 'loading' | 'login' | 'setup' | 'in' | 'offline';

export const LoginGate: React.FC = () => {
  const [state, setState] = useState<State>('loading');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ loggedIn: boolean; ready: boolean }>('/auth/status')
      .then((s) => setState(s.loggedIn ? 'in' : s.ready ? 'login' : 'setup'))
      .catch(() => setState('offline'));
    const ended = () => setState((s) => (s === 'in' ? 'login' : s));
    window.addEventListener('session-ended', ended);

    // Older screens call fetch directly, so watch those for an expired login too
    const original = window.fetch;
    window.fetch = async (...args) => {
      const res = await original(...args);
      const url = String(args[0] instanceof Request ? args[0].url : args[0]);
      if (res.status === 401 && url.includes('/api/') && !url.includes('/api/auth/')) ended();
      return res;
    };
    return () => {
      window.fetch = original;
      window.removeEventListener('session-ended', ended);
    };
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/auth/login', { body: { password } });
      setPassword('');
      setState('in');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    setState('login');
  };

  if (state === 'in') return <App onLogout={logout} />;

  return (
    <main className="min-h-screen flex items-center justify-center bg-slate-950 p-4 text-slate-900">
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
        <h1 className="text-lg font-bold">Ads & Leads Dashboard</h1>
        {state === 'loading' && <p className="mt-3 text-sm text-slate-600">Loading...</p>}
        {state === 'offline' && <p className="mt-3 text-sm text-slate-600">The server did not answer. Reload the page to try again.</p>}
        {state === 'setup' && (
          <p className="mt-3 text-sm text-slate-600">
            Add <code className="font-mono font-bold">APP_PASSWORD</code> (at least 12 characters) in Cloudflare under Settings, Variables and Secrets. The
            dashboard stays locked until then so nobody else can see your leads.
          </p>
        )}
        {state === 'login' && (
          <form onSubmit={submit} className="mt-4 space-y-4">
            <label className="block text-sm font-semibold">
              Password
              <input
                type="password"
                autoComplete="current-password"
                autoFocus
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 font-normal focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </label>
            {error && <p role="alert" className={errorBox.replace(/dark:\S+/g, '')}>{error}</p>}
            <button className={`${primary} w-full py-2.5`} disabled={busy}>{busy ? 'Logging in...' : 'Log in'}</button>
          </form>
        )}
      </div>
    </main>
  );
};
