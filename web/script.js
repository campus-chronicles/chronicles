/* ---------- Content ---------- */
const TOPICS = { campus:"School Life", science:"Science", tech:"Tech", clubs:"Clubs", sports:"Sports", arts:"Arts" };
let STORIES = [];
try {
  const sv = localStorage.getItem("cc-stories");
  const seeded = localStorage.getItem("cc-seeded-v1");
  STORIES = sv ? JSON.parse(sv) : [];
  if (!seeded) {
    if (!Array.isArray(STORIES) || STORIES.length === 0) STORIES = window.CC_STORY_SEED || [];
    localStorage.setItem("cc-seeded-v1", "1");
    localStorage.setItem("cc-stories", JSON.stringify(STORIES));
  }
  if (!Array.isArray(STORIES)) STORIES = [];
  STORIES = STORIES.filter(x=>x&&TOPICS[x.topic]);
} catch(e) { STORIES = window.CC_STORY_SEED || []; }

/* ---------- State & helpers ---------- */
const $ = (s) => document.querySelector(s);
const state = { filter:"all", liked:new Set(), saved:new Set(), lastFocus:null, scrollY:0 };
const tint = (t) => `style="--tb:var(--t-${t})"`;
const byId = (id) => STORIES.find((s) => s.id === id);
const icon = (d) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICONS = {
  heart: icon('<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>'),
  mark:  icon('<path d="M6 4h12v17l-6-4-6 4z"/>'),
  link:  icon('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1"/>'),
  close: icon('<path d="M6 6l12 12M18 6L6 18"/>'),
  trash: icon('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>')
};

/* ---------- Home: chips + grid ---------- */
function buildChips() {
  const wrap = $("#chips");
  const items = [["all", "All"], ...Object.entries(TOPICS)];
  wrap.insertAdjacentHTML("beforeend", items.map(([k, v]) =>
    `<button class="chip" type="button" data-f="${k}" aria-pressed="${k === "all"}">${v}</button>`).join(""));
  wrap.addEventListener("click", (e) => {
    const b = e.target.closest(".chip"); if (!b) return;
    state.filter = b.dataset.f; applyFilter(true);
  });
  window.addEventListener("resize", () => moveBg(false));
}
function moveBg(animate) {
  const bg = $("#chipbg"), on = document.querySelector('.chip[aria-pressed="true"]');
  if (!on) return;
  bg.classList.toggle("on", animate);
  bg.style.width = on.offsetWidth + "px"; bg.style.height = on.offsetHeight + "px";
  bg.style.transform = `translate(${on.offsetLeft}px,${on.offsetTop}px)`;
}
function renderGrid() {
  $("#grid").innerHTML = STORIES.map((s) => `
    <button class="card art" type="button" data-id="${s.id}" data-t="${s.topic}" ${tint(s.topic)}>
      <span class="tag">${TOPICS[s.topic]}</span>
      <h3>${s.title}</h3><p>${s.hook}</p>
      <span class="mono">${s.author}, ${s.read} min read</span>
    </button>`).join("");
}
function applyFilter(animate) {
  document.querySelectorAll(".chip").forEach((c) => c.setAttribute("aria-pressed", c.dataset.f === state.filter));
  let n = 0;
  document.querySelectorAll(".card").forEach((c) => {
    const show = state.filter === "all" || c.dataset.t === state.filter;
    c.hidden = !show; if (show) n++;
  });
  setCount(n);
  const em = $("#empty");
  em.textContent = STORIES.length ? "Nothing here yet. Try another topic." : "The board is waiting for its first story. Why not share yours with “Write a story”?";
  em.style.display = n ? "none" : "block";
  moveBg(animate);
}

const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
function setCount(n){
  const roll = $("#roll"); $("#unit").textContent = n === 1 ? "story" : "stories";
  [...roll.children].slice(0, -1).forEach(el => el.remove());
  const cur = roll.lastElementChild;
  if (cur.textContent === String(n)) return;
  const nx = document.createElement("span"); nx.textContent = n; roll.appendChild(nx);
  if (reduce) { cur.remove(); return; }
  cur.animate([{ transform:"translateY(0)", opacity:1 }, { transform:"translateY(-110%)", opacity:0 }], { duration:280, easing:"cubic-bezier(.4,0,.2,1)", fill:"forwards" });
  nx.animate([{ transform:"translateY(110%)", opacity:0 }, { transform:"translateY(0)", opacity:1 }], { duration:520, easing:"cubic-bezier(.34,1.45,.64,1)", fill:"backwards" }).finished.then(() => cur.remove()).catch(() => {});
}

/* ---------- Reader ---------- */
function bodyHtml(parts) {
  return parts.map((p, i) => p.startsWith("## ") ? `<h3>${p.slice(3)}</h3>`
    : p.startsWith("> ") ? `<blockquote>${p.slice(2)}</blockquote>`
    : `<p${i === 0 ? ' class="r-lede"' : ""}>${p}</p>`).join("");
}
function openReader(id) {
  const s = byId(id); if (!s) return;
  if (window.logRead) window.logRead(id);
  const next = STORIES[(STORIES.indexOf(s) + 1) % STORIES.length];
  const liked = state.liked.has(id), saved = state.saved.has(id);
  const sheet = $("#sheet");
  sheet.innerHTML = `
    <div class="r-top" ${tint(s.topic)}>
      <span class="tag">${TOPICS[s.topic]}</span>
      <button class="x" type="button" data-close aria-label="Close story">${ICONS.close}</button>
      <div class="bar"><i id="bari"></i></div>
    </div>
    <article class="r-art" ${tint(s.topic)}>
      <p class="r-meta">${s.author}, ${s.date}, ${s.read} min read</p>
      <h1 id="r-title">${s.title}</h1>
      ${bodyHtml(s.body)}
    </article>
    ${next.id !== id ? `<button class="more" type="button" data-open="${next.id}" ${tint(next.topic)}>
      <span class="tag">Up next</span><h3>${next.title}</h3>
    </button>` : ""}
    <div class="actions">
      <button class="act" type="button" data-act="like" data-like="${id}" aria-pressed="${liked}">${ICONS.heart}<span>Like</span></button>
      <button class="act" type="button" data-act="save" data-save="${id}" aria-pressed="${saved}">${ICONS.mark}<span>Save</span></button>
      <button class="act grow" type="button" data-copy>${ICONS.link}<span>Copy link</span></button>
      ${window.CCPermitted && window.CCPermitted("manageStories") ? `<button class="act" type="button" data-del="${id}" aria-label="Delete story">${ICONS.trash}<span>Delete</span></button>` : ""}
    </div>`;
  if ($("#reader").hidden) { state.lastFocus = document.activeElement; state.scrollY = window.scrollY; }
  $("#reader").hidden = false; document.body.classList.add("locked");
  sheet.scrollTop = 0; sheet.focus({ preventScroll:true });
}
function closeReader() {
  if ($("#reader").hidden) return;
  $("#reader").hidden = true; document.body.classList.remove("locked");
  window.scrollTo(0, state.scrollY);
  if (state.lastFocus) state.lastFocus.focus({ preventScroll:true });
}

/* ---------- Events ---------- */
document.addEventListener("click", (e) => {
  const t = e.target;
  const card = t.closest(".card"), open = t.closest("[data-open]");
  if (card) location.hash = card.dataset.id;
  else if (open) location.hash = open.dataset.open;
  else if (t.closest("[data-close]")) location.hash = "";
  else if (t.closest("[data-like]")) toggle(t.closest("[data-like]"), state.liked, "like");
  else if (t.closest("[data-save]")) toggle(t.closest("[data-save]"), state.saved, "save");
  else if (t.closest("[data-copy]")) copyLink(t.closest("[data-copy]"));
});
function toggle(btn, set, key) {
  const id = btn.dataset[key];
  set.has(id) ? set.delete(id) : set.add(id);
  btn.setAttribute("aria-pressed", set.has(id));
}
async function copyLink(btn) {
  const label = btn.querySelector("span");
  try { await navigator.clipboard.writeText(location.href); label.textContent = "Copied"; }
  catch (err) { label.textContent = "Copy from the address bar"; }
  setTimeout(() => (label.textContent = "Copy link"), 1800);
}
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#reader").hidden) location.hash = ""; });
$("#sheet").addEventListener("scroll", () => {
  const s = $("#sheet"), i = $("#bari"); if (!i) return;
  const max = s.scrollHeight - s.clientHeight;
  i.style.transform = `scaleX(${max > 0 ? s.scrollTop / max : 0})`;
}, { passive:true });

/* ---------- Editor ---------- */
const esc = (t) => t.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
let edTopic = null, edFocus = null;
function openEditor() {
  edTopic = null; edFocus = document.activeElement;
  $("#edsheet").innerHTML = `
    <div class="r-top"><span class="tag" style="--tb:var(--t-web)">New story</span>
      <button class="x" type="button" data-edclose aria-label="Close editor">${ICONS.close}</button></div>
    <div class="ed">
      <label class="lab" for="e-title">Title shown on the board</label>
      <input id="e-title" maxlength="90" placeholder="Give your story a title" autocomplete="off">
      <label class="lab" for="e-kind">Content type</label>
      <select id="e-kind"><option value="story">Story</option><option value="article">Article</option></select>
      <span class="lab">Category</span>
      <div class="opts" id="e-cats">${Object.entries(TOPICS).map(([k, v]) => `<button class="opt" type="button" data-cat="${k}" aria-pressed="false">${v}</button>`).join("")}</div>
      <label class="lab" for="e-hook">Short teaser (optional)</label>
      <input id="e-hook" maxlength="120" placeholder="One line that makes people click" autocomplete="off">
      <label class="lab" for="e-author">Your name (optional)</label>
      <input id="e-author" maxlength="40" placeholder="Anonymous" autocomplete="name">
      <label class="lab" for="e-body">Story</label>
      <textarea id="e-body" rows="9" placeholder="Start writing. Leave a blank line between paragraphs. Begin a line with ## for a heading or &gt; for a pull quote."></textarea>
      <p class="hint" id="e-msg" role="status" aria-live="polite"></p>
      <button class="pill" type="button" id="e-save">Save story</button>
    </div>`;
  $("#editor").hidden = false; document.body.classList.add("locked");
  $("#edsheet").scrollTop = 0; $("#e-title").focus({ preventScroll:true });
}
function closeEditor() {
  if ($("#editor").hidden) return;
  $("#editor").hidden = true;
  if ($("#reader").hidden) document.body.classList.remove("locked");
  if (edFocus) edFocus.focus({ preventScroll:true });
}
function saveStory() {
  const title = $("#e-title").value.trim(), body = $("#e-body").value.trim(), msg = $("#e-msg");
  if (!title) { msg.textContent = "Add a title first."; $("#e-title").focus(); return; }
  if (!edTopic) { msg.textContent = "Pick a category."; return; }
  if (!body) { msg.textContent = "Write something in the story."; $("#e-body").focus(); return; }
  const parts = body.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean).map((p) =>
    p.startsWith("## ") ? "## " + esc(p.slice(3)) : p.startsWith("> ") ? "> " + esc(p.slice(2)) : esc(p).replace(/\n/g, "<br>"));
  const plain = body.replace(/^(## |> )/gm, "").replace(/\s+/g, " ");
  const hook = $("#e-hook").value.trim() || (plain.length > 110 ? plain.slice(0, 107).trimEnd() + "…" : plain);
  const d = new Date();
  STORIES.unshift({ id:"s" + Date.now(), topic:edTopic, title:esc(title), hook:esc(hook),
    author:esc($("#e-author").value.trim() || "Anonymous"),
    date:d.getDate() + " " + d.toLocaleString("en", { month:"short" }),
    read:Math.max(1, Math.round(plain.split(" ").length / 200)), body:parts });
  try { localStorage.setItem("cc-stories", JSON.stringify(STORIES)); } catch (e) {}
  state.filter = "all"; renderGrid(); applyFilter(true);
  if(window.CCLog)window.CCLog('Published story',title);
  closeEditor(); $("#stories-h").scrollIntoView({ behavior:reduce ? "auto" : "smooth" });
}
document.addEventListener("click", (e) => {
  const t = e.target, cat = t.closest("[data-cat]");
  if (t.closest("[data-write]")) openEditor();
  else if (t.closest("[data-edclose]")) closeEditor();
  else if (cat) { edTopic = cat.dataset.cat; document.querySelectorAll("[data-cat]").forEach((b) => b.setAttribute("aria-pressed", b === cat)); $("#e-msg").textContent = ""; }
  else if (t.closest("#e-save")) saveStory();
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#editor").hidden) closeEditor(); });

/* ---------- Router: #story-id opens the reader, anything else closes it ---------- */
function route() {
  const id = location.hash.slice(1);
  if (byId(id)) openReader(id); else closeReader();
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-del]"); if (!b) return;
  if (!window.CCPermitted || !window.CCPermitted('manageStories')) { alert("Only management users can delete stories."); return; }
  const label = b.querySelector("span");
  if (b.dataset.sure !== "1") {
    b.dataset.sure = "1"; label.textContent = "Tap again to delete"; b.style.background = "#B23A55"; b.style.color = "#fff";
    setTimeout(() => { delete b.dataset.sure; label.textContent = "Delete"; b.style.background = ""; b.style.color = ""; }, 3000);
    return;
  }
  STORIES = STORIES.filter((x) => x.id !== b.dataset.del);
  if(window.CCLog)window.CCLog('Deleted story',b.dataset.del);
  try { localStorage.setItem("cc-stories", JSON.stringify(STORIES)); } catch (err) {}
  location.hash = ""; renderGrid(); applyFilter(false);
});
window.addEventListener("hashchange", route);

buildChips(); renderGrid(); applyFilter(false); route();
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => moveBg(false));

/* ---------- Welcome gate: sign in or 24h guest trial ---------- */
(() => {
  if (window.CCAPI?.enabled) return;
  const DAY = 24 * 60 * 60 * 1000, KG = "cc-guest-start", KA = "cc-auth";
  const ck = (k) => decodeURIComponent((document.cookie.match(new RegExp("(?:^|; )" + k + "=([^;]*)")) || [])[1] || "");
  const setBoth = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} document.cookie = `${k}=${encodeURIComponent(v)};max-age=315360000;path=/;SameSite=Lax`; };
  const getBoth = (k) => { let v = null; try { v = localStorage.getItem(k); } catch (e) {} return v || ck(k) || null; };
  const user = () => { try { return JSON.parse(getBoth(KA)); } catch (e) { return null; } };
  const guestStart = () => Number(getBoth(KG)) || 0;
  const expired = () => guestStart() && Date.now() - guestStart() >= DAY;
  const gate = $("#gate"), clock = $("#guestclock"), out = $("#signout");
  let tick;

  function showGate() {
    gate.hidden = false; document.body.classList.add("locked");
    $("#g-main").hidden = false; $("#g-form").hidden = true;
    const g = $("#g-guest"), dead = expired();
    g.disabled = dead;
    $("#g-note").style.color = dead ? "#B23A55" : "var(--muted)";
    $("#g-note").textContent = dead
      ? "Your 24-hour guest access has ended on this device. Sign in to keep reading."
      : "Guests get 24 hours of free browsing. Sign in any time for unlimited access.";
    $("#g-signin").focus({ preventScroll: true });
  }
  function enter() {
    gate.hidden = true; document.body.classList.remove("locked");
    clearInterval(tick);
    if (user()) { clock.hidden = true; out.hidden = false; return; }
    out.hidden = true; clock.hidden = false; check();
    tick = setInterval(check, 15000);
  }
  function check() {
    if (user()) return;
    const left = guestStart() + DAY - Date.now();
    if (left <= 0) { clearInterval(tick); clock.hidden = true; closeReader(); closeEditor(); showGate(); return; }
    const h = Math.floor(left / 36e5), m = Math.floor(left % 36e5 / 6e4);
    clock.textContent = `Guest: ${h}h ${m}m left`;
  }

  $("#g-guest").onclick = () => { if (expired()) return showGate(); if (!guestStart()) setBoth(KG, Date.now()); enter(); };
  $("#g-signin").onclick = () => { $("#g-main").hidden = true; $("#g-form").hidden = false; $("#g-name").focus(); };
  $("#g-back").onclick = showGate;
  $("#g-go").onclick = () => {
    const name = $("#g-name").value.trim(), email = $("#g-email").value.trim();
    if (!name) { $("#g-msg").textContent = "Enter your name."; return; }
    if (!/^\S+@\S+\.\S+$/.test(email)) { $("#g-msg").textContent = "Enter a valid email."; return; }
    setBoth(KA, JSON.stringify({ name, email }));
    enter();
  };
  out.onclick = () => { setBoth(KA, ""); showGate(); };

  // keep cookie/localStorage copies in sync so clearing only one doesn't reset the trial
  if (guestStart()) setBoth(KG, guestStart());
  user() ? enter() : (guestStart() && !expired() ? enter() : showGate());
})();

/* ---------- Local management demo (not secure authentication) ---------- */
(() => {
  if (window.CCAPI?.enabled) return;
  const DB = { users:'cc-users-v1', logs:'cc-activity-v1' };
  const read = (k, fallback=[]) => { try { const v=JSON.parse(localStorage.getItem(k)); return v ?? fallback; } catch { return fallback; } };
  const write = (k,v) => { try { localStorage.setItem(k,JSON.stringify(v)); } catch(e) { alert('This browser could not save the change.'); } };
  const escHtml = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const emailKey = e => String(e||'').trim().toLowerCase();
  const rankLabel = r => ({dev:'DEV',junior:'JUNIOR DEV',admin:'ADMIN',user:'USER'}[r] || 'USER');
  let activeTab='overview';
  const getUsers=()=>read(DB.users,[]), getLogs=()=>read(DB.logs,[]);
  const current=()=>window.CCAuth || null;
  function log(action, detail='') {
    const u=current(); const rows=getLogs();
    rows.unshift({id:Date.now()+Math.random(),at:new Date().toISOString(),actor:u?.email||'visitor',role:u?.role||'guest',action,detail});
    write(DB.logs,rows.slice(0,500));
  }
  function saveUsers(rows){write(DB.users,rows);}
  function syncCurrent(){
    let auth=null; try{auth=JSON.parse(localStorage.getItem('cc-auth')||'null')}catch{}
    if(!auth?.email){window.CCAuth=null;$('#admin-open').hidden=true;return;}
    const email=emailKey(auth.email); let users=getUsers(); let u=users.find(x=>x.email===email);
    if(!u){u={id:'u-'+Date.now(),name:auth.name||email.split('@')[0],email,role:'user',created:new Date().toISOString(),history:[],permissions:{manageStories:true,manageUsers:true,manageAdmins:true,viewHistory:true}};}
    // The requested initial developer is a local demo seed. Anyone able to enter this email can impersonate it.
    if(email==='jordan.agaba@student.rusinga.ac.ke'&&!localStorage.getItem('cc-dev-seeded-v1')) {u.role='dev';u.permissions={manageStories:true,manageUsers:true,manageAdmins:true,viewHistory:true};localStorage.setItem('cc-dev-seeded-v1','1');}
    u.name=auth.name||u.name; u.lastSeen=new Date().toISOString();
    users=users.filter(x=>x.email!==email); users.push(u); saveUsers(users); window.CCAuth=u;
    $('#admin-open').hidden=!['admin','dev','junior'].includes(u.role);
  }
  function logRead(id){const u=current(); if(!u)return; const rows=getUsers(),x=rows.find(v=>v.email===u.email); if(!x)return; x.history=x.history||[]; x.history.unshift({storyId:id,at:new Date().toISOString()}); x.history=x.history.slice(0,200); saveUsers(rows); window.CCAuth=x;}
  window.logRead=logRead;
  function permitted(key){const u=current(); if(!u)return false; if(u.role==='dev'||u.role==='junior')return true; if(u.role==='admin')return u.permissions?.[key]!==false; return false;}
  window.CCPermitted=permitted; window.CCLog=log;
  function showAdmin(){if(!['admin','dev','junior'].includes(current()?.role))return;$('#admin').hidden=false;document.body.classList.add('locked');renderAdmin();}
  function closeAdmin(){ $('#admin').hidden=true; if($('#reader').hidden&&$('#editor').hidden)document.body.classList.remove('locked'); }
  function setTab(t){activeTab=t;document.querySelectorAll('.admin-tab').forEach(b=>b.classList.toggle('active',b.dataset.tab===t));renderAdmin();}
  function countRole(role){return getUsers().filter(u=>u.role===role).length;}
  function renderAdmin(){
    const me=current(); if(!me)return; $('#admin-rank').textContent=`SIGNED IN AS ${me.email} · ${rankLabel(me.role)}`;
    const users=getUsers(),logs=getLogs(),content=$('#admin-content');
    if(activeTab==='overview') content.innerHTML=`<div class="admin-stats"><article><span>Stories</span><strong>${STORIES.length}</strong></article><article><span>Members</span><strong>${users.length}</strong></article><article><span>Admins</span><strong>${countRole('admin')}</strong></article><article><span>Recent actions</span><strong>${logs.length}</strong></article></div><div class="admin-note"><strong>Local demo mode</strong><p>Accounts, stories and audit history are stored only in this browser. They do not sync to other devices and can be edited by anyone with browser access.</p></div><h3>Role limits</h3><p class="mono">Up to 3 additional DEV accounts (4 including the seeded developer) and 10 JUNIOR DEV accounts.</p><button class="pill" data-tab="stories">Manage stories</button>`;
    if(activeTab==='stories'&&!permitted('manageStories')){content.innerHTML='<p>Your account does not have permission to manage stories.</p>';return;}
    if(activeTab==='stories') content.innerHTML=`<div class="admin-toolbar"><div><h3>Story library</h3><p class="mono">${STORIES.length} stories stored in this browser</p></div><button class="pill" data-new-story>New story</button></div>${STORIES.map(s=>`<article class="manage-row"><div><strong>${escHtml(s.title)}</strong><p class="mono">${escHtml(TOPICS[s.topic]||s.topic)} · ${escHtml(s.author)}</p></div><div class="row-actions"><button data-edit-story="${escHtml(s.id)}">Edit</button><button class="danger" data-remove-story="${escHtml(s.id)}">Delete</button></div></article>`).join('')||'<p>No stories yet.</p>'}`;
    if(activeTab==='users'&&!permitted('manageUsers')){content.innerHTML='<p>Your account does not have permission to manage users.</p>';return;}
    if(activeTab==='users') content.innerHTML=`<div class="admin-toolbar"><div><h3>People & permissions</h3><p class="mono">Promotions and removals are local demo actions.</p></div></div>${users.map(u=>`<article class="manage-row user-row"><div><strong>${escHtml(u.name)}</strong><p class="mono">${escHtml(u.email)} · <b>${rankLabel(u.role)}</b></p><p class="mono">${permitted('viewHistory')?(u.history||[]).length+' reads · ':''}Last active ${u.lastSeen?new Date(u.lastSeen).toLocaleString():'—'}</p></div><div class="row-actions">${permitted('viewHistory')?`<button data-history="${escHtml(u.email)}">History</button>`:''}${u.email!==me.email?roleActions(u,me):'<button data-self-demote>Demote myself</button>'}</div>${me.role==='dev'&&u.role==='admin'?`<div class="permission-box"><span class="mono">ADMIN PERMISSIONS</span>${[['manageStories','Stories'],['manageUsers','Users'],['manageAdmins','Admins'],['viewHistory','Reading history']].map(([k,l])=>`<label><input type="checkbox" data-permission="${k}" data-email="${escHtml(u.email)}" ${u.permissions?.[k]!==false?'checked':''}> ${l}</label>`).join('')}</div>`:''}</article>`).join('')||'<p>No registered users yet. Users appear after signing in on this browser.</p>'}`;
    if(activeTab==='activity'&&!permitted('viewHistory')){content.innerHTML='<p>Your account does not have permission to view activity.</p>';return;}
    if(activeTab==='activity') content.innerHTML=`<h3>Activity log</h3><p class="mono">Latest ${logs.length} recorded actions on this browser.</p>${logs.map(l=>`<article class="manage-row"><div><strong>${escHtml(l.action)}</strong><p>${escHtml(l.detail)}</p><p class="mono">${escHtml(l.actor)} · ${rankLabel(l.role)} · ${new Date(l.at).toLocaleString()}</p></div></article>`).join('')||'<p>No activity recorded yet.</p>'}`;
  }
  function roleActions(u,me){
    const out=[];
    if(u.role==='user'&&permitted('manageUsers'))out.push(`<button data-promote-admin="${escHtml(u.email)}">Make admin</button>`);
    if(u.role==='admin'&&permitted('manageAdmins'))out.push(`<button data-demote="${escHtml(u.email)}">Remove admin</button>`);
    if(me.role==='dev'&&u.role!=='dev'&&countRole('dev')<4)out.push(`<button data-promote-dev="${escHtml(u.email)}">Make DEV</button>`);
    if(me.role==='dev'&&u.role!=='junior'&&countRole('junior')<10)out.push(`<button data-promote-junior="${escHtml(u.email)}">Make junior DEV</button>`);
    if(me.role==='dev'&&u.role==='dev')out.push(`<button data-demote-dev="${escHtml(u.email)}">Remove DEV</button>`);
    if(me.role==='dev'&&u.role==='junior')out.push(`<button data-demote-junior="${escHtml(u.email)}">Remove junior DEV</button>`);
    if(permitted('manageUsers')&&u.role==='user')out.push(`<button class="danger" data-delete-user="${escHtml(u.email)}">Delete user</button>`);
    if(me.role==='dev'&&u.role==='admin')out.push(`<button class="danger" data-delete-user="${escHtml(u.email)}">Delete user</button>`);
    return out.join('');
  }
  function updateRole(email,role){const rows=getUsers(),u=rows.find(x=>x.email===email);if(!u)return;u.role=role;saveUsers(rows);log(`Changed ${email} to ${rankLabel(role)}`);renderAdmin();}
  $('#admin-open').addEventListener('click',showAdmin);
  document.addEventListener('click',e=>{
    const b=e.target.closest('button');if(!b)return;
    if(b.matches('[data-admin-close]')){closeAdmin();return;}
    if(b.dataset.tab){setTab(b.dataset.tab);return;}
    if(b.hasAttribute('data-new-story')){closeAdmin();openEditor();return;}
    if(b.dataset.editStory){if(!permitted('manageStories'))return alert('Your permissions do not allow story management.');const s=byId(b.dataset.editStory);if(!s)return;const title=prompt('Story title',s.title);if(title===null)return;const hook=prompt('Short teaser',s.hook);if(hook===null)return;const body=prompt('Story paragraphs (separate with blank lines)',s.body.join('\n\n'));if(body===null)return;s.title=escHtml(title);s.hook=escHtml(hook);s.body=body.split(/\n\s*\n/).filter(Boolean).map(x=>escHtml(x));localStorage.setItem('cc-stories',JSON.stringify(STORIES));renderGrid();applyFilter(false);log('Edited story',s.title);renderAdmin();return;}
    if(b.dataset.removeStory){if(!permitted('manageStories'))return alert('Your permissions do not allow story management.');if(!confirm('Delete this story permanently from this browser?'))return;STORIES=STORIES.filter(x=>x.id!==b.dataset.removeStory);localStorage.setItem('cc-stories',JSON.stringify(STORIES));renderGrid();applyFilter(false);log('Deleted story',b.dataset.removeStory);renderAdmin();return;}
    if(b.dataset.history){if(!permitted('viewHistory'))return alert('Your permissions do not allow reading-history access.');const u=getUsers().find(x=>x.email===b.dataset.history);const hist=(u?.history||[]).map(h=>`${new Date(h.at).toLocaleString()} — ${byId(h.storyId)?.title||h.storyId}`).join('\n');alert(`${u?.name||u?.email} — Reading history\n\n${hist||'No reading history yet.'}`);log('Viewed reading history',b.dataset.history);return;}
    if(b.dataset.promoteAdmin)updateRole(b.dataset.promoteAdmin,'admin');
    else if(b.dataset.demote)updateRole(b.dataset.demote,'user');
    else if(b.dataset.promoteDev)updateRole(b.dataset.promoteDev,'dev');
    else if(b.dataset.promoteJunior)updateRole(b.dataset.promoteJunior,'junior');
    else if(b.dataset.demoteDev)updateRole(b.dataset.demoteDev,'user');
    else if(b.dataset.demoteJunior)updateRole(b.dataset.demoteJunior,'user');
    else if(b.dataset.deleteUser){if(!confirm(`Delete ${b.dataset.deleteUser} from this browser?`))return;saveUsers(getUsers().filter(x=>x.email!==b.dataset.deleteUser));log('Deleted user',b.dataset.deleteUser);renderAdmin();}
    else if(b.hasAttribute('data-self-demote')){updateRole(current().email,'user');window.CCAuth=getUsers().find(x=>x.email===current().email);$('#admin-open').hidden=true;closeAdmin();}
  });
  document.addEventListener('change',e=>{const el=e.target;if(!el.matches('[data-permission]'))return;const rows=getUsers(),u=rows.find(x=>x.email===el.dataset.email);if(!u||current()?.role!=='dev')return;u.permissions=u.permissions||{};u.permissions[el.dataset.permission]=el.checked;saveUsers(rows);log('Changed admin permission',`${u.email}: ${el.dataset.permission} ${el.checked?'enabled':'disabled'}`);});
  // Keep the initial developer account and current account reflected in the local user directory.
  syncCurrent();
  const loginButton=$('#g-go');loginButton.addEventListener('click',()=>{setTimeout(()=>{syncCurrent();log('Signed in');},0);});
  $('#signout').addEventListener('click',()=>{window.CCAuth=null;$('#admin-open').hidden=true;});
  document.addEventListener('click',e=>{if(e.target.closest('[data-write]'))log('Opened story editor');});
  window.addEventListener('storage',e=>{if(e.key==='cc-stories'){STORIES=read('cc-stories',[]);renderGrid();applyFilter(false);}});
})();

if (window.CCAPI?.enabled && window.CCBackendMode) window.CCBackendMode.init();
