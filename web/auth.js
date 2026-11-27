(async () => {
  const $ = (s) => document.querySelector(s), api = window.CCAPI, qs = new URLSearchParams(location.search);
  const mode = qs.get('mode'), token = qs.get('token') || '';
  const msg = (t, ok) => { const m = $('#a-msg'); m.textContent = t; m.style.color = ok ? '#2E7D4F' : ''; };
  const form = () => { $('#a-fields').hidden = false; };
  if (token) history.replaceState(null, '', location.pathname + '?mode=' + encodeURIComponent(mode || '')); // keep the token out of history/referrers
  try {
    if (mode === 'verify') {
      $('#a-title').textContent = 'Verifying your email…';
      const r = await api.verifyEmail(token); $('#a-title').textContent = 'Email verified'; msg(r.message, true);
    } else if (mode === 'reset') {
      $('#a-title').textContent = 'Choose a new password'; form();
      $('#a-go').onclick = async () => {
        if ($('#a-pw').value !== $('#a-pw2').value) return msg('Passwords do not match.');
        try { const r = await api.reset(token, $('#a-pw').value); $('#a-fields').hidden = true; msg(r.message, true); } catch (e) { msg(e.message); }
      };
    } else if (mode === 'setup') {
      $('#a-title').textContent = 'First-time setup';
      const st = await api.setupStatus();
      $('#a-lede').textContent = 'Create the password for the original DEV account (' + st.email + ').';
      if (!st.available) { msg('Setup is not available: it was already completed, or SETUP_TOKEN is not configured on the server.'); return; }
      form(); $('#a-tokenbox').hidden = false; $('#a-namebox').hidden = false;
      $('#a-go').onclick = async () => {
        if ($('#a-pw').value !== $('#a-pw2').value) return msg('Passwords do not match.');
        try { const r = await api.setupDev($('#a-token').value, $('#a-pw').value, $('#a-name').value.trim() || undefined); $('#a-fields').hidden = true; msg(r.message, true); } catch (e) { msg(e.message); }
      };
    } else { msg('This link is not valid.'); }
  } catch (e) { $('#a-title').textContent = 'Campus Chronicles'; msg(e.message); }
})();
