/* Campus Chronicles browser API client.
   Access token lives in memory only; the long-lived session is an HttpOnly refresh cookie set by the API. */
(() => {
  const base = String(window.CC_API_BASE || '').replace(/\/$/, '');
  let token = '';
  let refreshing = null;
  const enc = encodeURIComponent;
  async function raw(path, options = {}, auth = true) {
    const headers = { 'Content-Type': 'application/json', 'X-CC-CSRF': '1', ...(auth && token ? { Authorization: `Bearer ${token}` } : {}) };
    let response;
    try { response = await fetch(base + path, { ...options, headers, credentials: 'include' }); }
    catch { throw new Error('Could not reach the Campus Chronicles server. Check your connection and try again.'); }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) { const e = new Error(data.detail || `Request failed (${response.status})`); e.status = response.status; throw e; }
    return data;
  }
  async function request(path, options = {}) {
    if (!base) throw new Error('Backend URL is not configured. Edit frontend-sdk/api-config.js.');
    try { return await raw(path, options); }
    catch (e) {
      if (e.status !== 401 || !token) throw e;
      try { await api.refresh(); } catch { token = ''; throw e; }
      return raw(path, options);
    }
  }
  const json = (method, body) => ({ method, body: JSON.stringify(body ?? {}) });
  const api = {
    enabled: !!base,
    get token() { return token; },
    register: (name, email, password) => request('/api/auth/register', json('POST', { name, email, password })),
    async login(email, password) { const r = await raw('/api/auth/login', json('POST', { email, password }), false); token = r.accessToken; return r.user; },
    async refresh() {
      refreshing ??= raw('/api/auth/refresh', { method: 'POST' }, false).then((r) => { token = r.accessToken; return r.user; }).finally(() => { refreshing = null; });
      return refreshing;
    },
    async logout() { try { await raw('/api/auth/logout', { method: 'POST' }, false); } finally { token = ''; } },
    me: () => request('/api/auth/me'),
    updateProfile: (name) => request('/api/auth/me', json('PATCH', { name })),
    changePassword: (currentPassword, newPassword) => request('/api/auth/password', json('POST', { currentPassword, newPassword })),
    sendVerification: () => request('/api/auth/verify-email/send', json('POST')),
    verifyEmail: (t) => raw('/api/auth/verify-email', json('POST', { token: t }), false),
    forgot: (email) => raw('/api/auth/forgot', json('POST', { email }), false),
    reset: (t, newPassword) => raw('/api/auth/reset', json('POST', { token: t, newPassword }), false),
    setupStatus: () => raw('/api/setup/status', {}, false),
    setupDev: (t, password, name) => raw('/api/setup/dev', json('POST', { token: t, password, name }), false),
    stories: (kind) => request('/api/stories' + (kind ? '?kind=' + enc(kind) : '')),
    allStories: () => request('/api/stories/all'),
    myStories: () => request('/api/stories/mine'),
    getStory: (id) => request('/api/stories/' + enc(id)),
    submitStory: (story) => request('/api/stories', json('POST', story)),
    updateStory: (id, story) => request('/api/stories/' + enc(id), json('PUT', story)),
    deleteStory: (id) => request('/api/stories/' + enc(id), { method: 'DELETE' }),
    queue: (status) => request('/api/moderation/queue' + (status ? '?status=' + enc(status) : '')),
    reviewDetails: (id) => request('/api/moderation/stories/' + enc(id)),
    decide: (id, decision, note) => request('/api/moderation/stories/' + enc(id) + '/decision', json('POST', { decision, note })),
    myHistory: () => request('/api/history'),
    recordRead: (storyId) => request('/api/history', json('POST', { storyId })),
    users: () => request('/api/users'),
    setRole: (id, role) => request('/api/users/' + enc(id) + '/role', json('PATCH', { role })),
    setPermissions: (id, permissions) => request('/api/users/' + enc(id) + '/permissions', json('PATCH', { permissions })),
    setStatus: (id, active) => request('/api/users/' + enc(id) + '/status', json('PATCH', { active })),
    deleteUser: (id) => request('/api/users/' + enc(id), { method: 'DELETE' }),
    history: (id) => request('/api/users/' + enc(id) + '/history'),
    activity: () => request('/api/admin/activity'),
    limits: () => request('/api/admin/limits'),
  };
  window.CCAPI = api;
})();
