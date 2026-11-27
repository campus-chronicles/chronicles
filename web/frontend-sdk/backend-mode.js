/* Connects the existing Campus Chronicles interface to the Node/Express + PostgreSQL API. */
(() => {
  const api=window.CCAPI; if(!api?.enabled) return;
  const $=s=>document.querySelector(s);
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const labels={dev:'DEV',junior:'JUNIOR DEV',admin:'ADMIN',user:'USER'};
  let current=null, allContent=[], guest=false, registering=false;
  const isMod=()=>!!current&&['admin','dev','junior'].includes(current.role);
  const can=k=>!!current&&(current.role==='dev'||current.role==='junior'||(current.role==='admin'&&current.permissions?.[k]!==false));
  const notify=(msg)=>{const el=$('#g-msg')||$('#g-note');if(el)el.textContent=msg;else alert(msg);};
  const storyDate=x=>{try{return new Date(x).toLocaleDateString('en',{day:'numeric',month:'short'});}catch{return '';}};
  function mapItem(x){
    const body=Array.isArray(x.body)?x.body:[];
    const plain=body.join(' ').replace(/<[^>]*>/g,' ');
    return {...x,title:esc(x.title),hook:esc(x.hook),author:esc(x.author),body:body.map(esc),date:storyDate(x.publishedAt||x.createdAt),read:Math.max(1,Math.round(plain.split(/\s+/).filter(Boolean).length/200))};
  }
  async function loadContent(){
    const result=await api.stories(); allContent=result.items||[];
    STORIES=allContent.filter(x=>x.status==='PUBLISHED').map(mapItem);
    renderGrid();applyFilter(false);
    const hash=location.hash.slice(1);if(hash&&byId(hash))route();
  }
  function showGate(){
    $('#gate').hidden=false;document.body.classList.add('locked');$('#g-main').hidden=false;$('#g-form').hidden=true;
    $('#g-note').textContent='Sign in to submit stories and keep your reading history. Published stories can be browsed without an account.';
  }
  function enter(){
    $('#gate').hidden=true;document.body.classList.remove('locked');
    $('#signout').hidden=!current;$('#admin-open').hidden=!(current&&isMod());const acc=$('#account-open');if(acc)acc.hidden=!current;
    $('#guestclock').hidden=true;
  }
  async function restore(){
    try{current=await api.refresh();window.CCAuth=current;enter();return;}catch{}
    showGate();
  }
  async function login(){
    const email=$('#g-email').value.trim(),password=$('#g-password').value;
    if(!email||!password){notify('Enter your email and password.');return;}
    $('#g-go').disabled=true;
    try{current=await api.login(email,password);window.CCAuth=current;await loadContent();enter();$('#g-name').value=current.name||'';}
    catch(e){notify(e.message);}finally{$('#g-go').disabled=false;}
  }
  async function createAccount(){
    const name=$('#g-name').value.trim(),email=$('#g-email').value.trim(),password=$('#g-password').value;
    if(!name||!email||password.length<12){notify('Enter your name, a valid email and a password of at least 12 characters.');return;}
    $('#g-create').disabled=true;
    try{const reg=await api.register(name,email,password);current=await api.login(email,password);window.CCAuth=current;await loadContent();enter();}
    catch(e){notify(e.message);}finally{$('#g-create').disabled=false;}
  }
  const TABS=[['overview','Overview',1],['moderation','Review queue',1],['stories','Stories',1],['users','People',1],['activity','Activity',1],['mine','My stories',0],['account','Account',0]];
  function showAdmin(tab){if(!current)return;const mod=isMod();tab=typeof tab==='string'?tab:(mod?'overview':'mine');
    $('.admin-tabs').innerHTML=TABS.filter(t=>mod||!t[2]).map(t=>`<button class="admin-tab" data-tab="${t[0]}">${t[1]}</button>`).join('');
    $('#admin-title').textContent=mod?'Publication management':'Your account';
    $('#admin').hidden=false;document.body.classList.add('locked');renderAdmin(tab);}
  function closeAdmin(){ $('#admin').hidden=true;if($('#reader').hidden&&$('#editor').hidden)document.body.classList.remove('locked'); }
  function rankActions(u,devCount,juniorCount){
    const a=[];
    if(u.id===current.id){if(u.role!=='user')a.push('<button data-self-demote>Demote myself</button>');return a.join('');}
    if(u.role==='user'&&can('manageUsers')&&can('manageAdmins'))a.push(`<button data-role="admin" data-user="${esc(u.id)}">Make admin</button>`);
    if(u.role==='admin'&&can('manageAdmins'))a.push(`<button data-role="user" data-user="${esc(u.id)}">Remove admin</button>`);
    if(current.role==='dev'){
      if(u.role!=='dev'&&devCount<4)a.push(`<button data-role="dev" data-user="${esc(u.id)}">Make DEV</button>`);
      if(u.role!=='junior'&&juniorCount<10)a.push(`<button data-role="junior" data-user="${esc(u.id)}">Make Junior DEV</button>`);
      if(u.role==='dev')a.push(`<button data-role="user" data-user="${esc(u.id)}">Remove DEV</button>`);
      if(u.role==='junior')a.push(`<button data-role="user" data-user="${esc(u.id)}">Remove Junior DEV</button>`);
    }
    if(can('manageUsers')&&u.role==='user'||current.role==='dev'&&u.role!=='dev')a.push(`<button class="danger" data-delete-user="${esc(u.id)}">Delete</button>`);
    return a.join('');
  }
  async function renderAdmin(tab='overview'){
    document.querySelectorAll('.admin-tab').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));
    $('#admin-rank').textContent=`SIGNED IN AS ${current.email} · ${labels[current.role]}`;
    const c=$('#admin-content');c.innerHTML='<p>Loading secure records…</p>';
    try{
      if(tab==='overview'){
        const [stories,people,limits]=await Promise.all([api.stories(),can('manageUsers')?api.users():Promise.resolve({items:[]}),can('manageUsers')?api.limits():Promise.resolve(null)]);
        c.innerHTML=`<div class="admin-stats"><article><span>Published content</span><strong>${stories.items.length}</strong></article><article><span>Members</span><strong>${people.items.length}</strong></article><article><span>DEV accounts</span><strong>${limits?.dev.used??'—'}/${limits?.dev.max??4}</strong></article><article><span>Junior DEV</span><strong>${limits?.junior.used??'—'}/10</strong></article></div><div class="admin-note"><strong>Shared database</strong><p>Accounts, stories, permissions and reading records are stored centrally and stay in sync across devices.</p></div><h3>Developer allocation</h3><p class="mono">DEV: ${limits?.dev.used??'—'} of 4 total · Junior DEV: ${limits?.junior.used??'—'} of 10 total</p><button class="pill" data-tab="moderation">Open review queue</button>`;
      } else if(tab==='stories'){
        if(!can('manageStories'))throw Error('Your rank cannot manage stories.');
        const r=await api.allStories();allContent=r.items||[];
        c.innerHTML=`<div class="admin-toolbar"><div><h3>Story & article library</h3><p class="mono">${r.items.length} published items and drafts</p></div><button class="pill" data-new-story>New story</button></div>${r.items.map(s=>`<article class="manage-row"><div><strong>${esc(s.title)}</strong><p class="mono">${esc(s.kind)} · ${esc(s.status)} · ${esc(s.topic)} · ${esc(s.author)}</p></div><div class="row-actions"><button data-edit-story="${esc(s.id)}">Edit</button><button class="danger" data-remove-story="${esc(s.id)}">Delete</button></div></article>`).join('')||'<p>No content yet.</p>'}`;
      } else if(tab==='users'){
        if(!can('manageUsers'))throw Error('Your rank cannot manage users.');
        const [r,l]=await Promise.all([api.users(),api.limits()]);
        c.innerHTML=`<div class="admin-toolbar"><div><h3>People & permissions</h3><p class="mono">${r.items.length} accounts · DEV ${l.dev.used}/4 · Junior DEV ${l.junior.used}/10</p></div></div>${r.items.map(u=>`<article class="manage-row user-row"><div><strong>${esc(u.name)}</strong><p class="mono">${esc(u.email)} · <b>${labels[u.role]}</b> · ${u.active?'ACTIVE':'DISABLED'}</p><p class="mono">Created ${new Date(u.createdAt).toLocaleDateString()} · Last active ${u.lastSeen?new Date(u.lastSeen).toLocaleString():'—'}</p></div><div class="row-actions">${can('viewHistory')?`<button data-history="${esc(u.id)}">History</button>`:''}${rankActions(u,l.dev.used,l.junior.used)}</div>${current.role==='dev'&&u.role==='admin'?`<div class="permission-box"><span class="mono">ADMIN PERMISSIONS</span>${[['manageStories','Stories'],['manageUsers','Users'],['manageAdmins','Admins'],['viewHistory','Reading history'],['viewActivity','Activity log']].map(([k,lbl])=>`<label><input type="checkbox" data-permission="${k}" data-user="${esc(u.id)}" ${u.permissions?.[k]!==false?'checked':''}> ${lbl}</label>`).join('')}</div>`:''}</article>`).join('')||'<p>No accounts yet.</p>'}`;
      } else if(tab==='moderation'){
        if(!can('manageStories'))throw Error('Your role cannot review stories.');
        const r=await api.queue('PENDING_REVIEW');
        c.innerHTML=`<div class="admin-toolbar"><div><h3>Review queue</h3><p class="mono">${r.items.length} waiting for review</p></div></div>${r.items.map(s=>`<article class="manage-row"><div><strong>${esc(s.title)}</strong><p class="mono">${esc(s.topic)} · by ${esc(s.submitterName||s.author)} · submitted ${new Date(s.createdAt).toLocaleString()}</p></div><div class="row-actions"><button data-review="${esc(s.id)}">Review</button></div></article>`).join('')||'<p>Nothing is waiting for review.</p>'}`;
      } else if(tab==='review'){
        const s=await api.reviewDetails(window.__ccReview);
        c.innerHTML=`<div class="row-actions" style="justify-content:flex-start"><button data-tab="moderation">← Back to queue</button></div><h3>${esc(s.title)}</h3><p class="mono">${esc(s.status)} · ${esc(s.topic)} · by ${esc(s.submitterName||s.author)} (${esc(s.submitterEmail||'unknown')}) · submitted ${new Date(s.createdAt).toLocaleString()}</p><div class="admin-note">${s.body.map(p=>`<p>${esc(p)}</p>`).join('')}</div><h3>Previous decisions</h3>${s.decisions.map(d=>`<p class="mono">${esc(d.decision)} by ${esc(d.moderator)} · ${new Date(d.at).toLocaleString()}${d.note?' — '+esc(d.note):''}</p>`).join('')||'<p class="mono">None yet.</p>'}<label class="lab" for="mod-note">Moderation note</label><textarea id="mod-note" maxlength="2000" rows="3" placeholder="Optional note (shown to the author)"></textarea><p class="hint" id="mod-msg" role="status"></p><div class="row-actions"><button class="pill" data-decide="approve">Approve &amp; publish</button><button class="danger" data-decide="reject">Reject</button></div>`;
      } else if(tab==='mine'){
        const r=await api.myStories();
        const label={PENDING_REVIEW:'Waiting for review',PUBLISHED:'Published',REJECTED:'Not published',DRAFT:'Draft'};
        c.innerHTML=`<div class="admin-toolbar"><div><h3>My stories</h3><p class="mono">${r.items.length} submitted</p></div><button class="pill" data-new-story>Write a story</button></div>${r.items.map(s=>`<article class="manage-row"><div><strong>${esc(s.title)}</strong><p class="mono">${esc(label[s.status]||s.status)} · ${new Date(s.createdAt).toLocaleDateString()}</p>${s.status==='REJECTED'&&s.moderationNote?`<p>Editor's note: ${esc(s.moderationNote)}</p>`:''}</div><div class="row-actions">${s.status!=='PUBLISHED'?`<button data-edit-mine="${esc(s.id)}">Revise &amp; resubmit</button><button class="danger" data-delete-mine="${esc(s.id)}">Withdraw</button>`:''}</div></article>`).join('')||'<p>You haven\'t submitted any stories yet.</p>'}`;
        window.__ccMine=r.items;
      } else if(tab==='account'){
        const [me,h]=await Promise.all([api.me(),api.myHistory()]);current=me;window.CCAuth=me;
        c.innerHTML=`<h3>Account</h3><p class="mono">${esc(me.email)} · ${labels[me.role]} · ${me.emailVerified?'EMAIL VERIFIED':'EMAIL NOT VERIFIED'}</p>${me.emailVerified?'':'<div class="row-actions" style="justify-content:flex-start"><button data-send-verify>Send verification email</button></div>'}<label class="lab" for="acc-name">Display name</label><input id="acc-name" maxlength="80" value="${esc(me.name)}"><div class="row-actions" style="justify-content:flex-start"><button data-save-name>Save name</button></div><h3>Change password</h3><label class="lab" for="acc-cur">Current password</label><input id="acc-cur" type="password" autocomplete="current-password"><label class="lab" for="acc-new">New password (12+ characters)</label><input id="acc-new" type="password" minlength="12" autocomplete="new-password"><div class="row-actions" style="justify-content:flex-start"><button data-save-password>Change password</button></div><p class="hint" id="acc-msg" role="status"></p><h3>Reading history</h3>${h.items.map(x=>`<p class="mono">${new Date(x.readAt).toLocaleString()} — ${esc(x.title)}</p>`).join('')||'<p class="mono">Nothing read yet.</p>'}`;
      } else if(tab==='activity'){
        if(!can('viewActivity'))throw Error('Your rank cannot view the activity log.');
        const r=await api.activity();c.innerHTML=`<h3>Activity log</h3><p class="mono">Latest ${r.items.length} recorded actions.</p>${r.items.map(x=>`<article class="manage-row"><div><strong>${esc(x.action)}</strong><p>${esc(x.detail)}</p><p class="mono">${esc(x.actor)} · ${labels[x.role]||x.role} · ${new Date(x.at).toLocaleString()}</p></div></article>`).join('')||'<p>No activity recorded yet.</p>'}`;
      }
    }catch(e){c.innerHTML=`<p class="hint">${esc(e.message)}</p>`;}
  }
  async function refreshAfterContent(){await loadContent();}
  async function submitStory(){
    const title=$('#e-title').value.trim(),body=$('#e-body').value.trim(),topic=document.querySelector('[data-cat][aria-pressed="true"]')?.dataset.cat;
    if(!title||!body||!topic){$('#e-msg').textContent='Add a title, choose a category and write the story.';return;}
    const paragraphs=body.split(/\n\s*\n/).map(x=>x.trim()).filter(Boolean);
    const plain=body.replace(/\s+/g,' ');
    const input={kind:isMod()?($('#e-kind')?.value||'story'):'story',title,hook:$('#e-hook').value.trim()||plain.slice(0,120),body:paragraphs,topic,author:$('#e-author').value.trim()||current.name,};
    try{const made=await api.submitStory(input);$('#editor').hidden=true;document.body.classList.remove('locked');await refreshAfterContent();
      if(made.status==='PENDING_REVIEW'){alert('Thanks! Your story was submitted and is waiting for review. You can follow its status under My account.');}
      else $('#stories-h').scrollIntoView({behavior:'smooth'});}
    catch(e){$('#e-msg').textContent=e.message;}
  }
  async function init(){
    $('#g-signin').onclick=()=>{$('#g-main').hidden=true;$('#g-form').hidden=false;$('#g-password').focus();};
    $('#g-back').onclick=showGate;$('#g-go').onclick=login;$('#g-create').onclick=createAccount;
    $('#g-guest').onclick=()=>{guest=true;enter();};$('#signout').onclick=async()=>{await api.logout().catch(()=>{});current=null;window.CCAuth=null;showGate();};
    $('#admin-open').onclick=()=>showAdmin('overview');const acc=$('#account-open');if(acc)acc.onclick=()=>showAdmin('mine');
    const fg=$('#g-forgot');if(fg)fg.onclick=async()=>{const em=$('#g-email').value.trim();if(!em){notify('Enter your email above first.');return;}try{const r=await api.forgot(em);notify(r.message);}catch(e){notify(e.message);}};
    document.addEventListener('click',async e=>{
      if(e.target.closest('[data-admin-close]')){closeAdmin();return;}
      const t=e.target.closest('button');if(!t)return;
      if(t.dataset.tab){e.preventDefault();await renderAdmin(t.dataset.tab);return;}
      if(t.closest('[data-write]')&&!current){e.preventDefault();e.stopImmediatePropagation();showGate();return;}
      if(t.matches('#e-save')){e.preventDefault();e.stopImmediatePropagation();await submitStory();return;}
      if(t.dataset.del){e.preventDefault();e.stopImmediatePropagation();if(!can('manageStories'))return alert('Not permitted.');if(!confirm('Delete this story?'))return;try{await api.deleteStory(t.dataset.del);location.hash='';await refreshAfterContent();}catch(x){alert(x.message);}return;}
      if(t.dataset.review){e.preventDefault();window.__ccReview=t.dataset.review;await renderAdmin('review');return;}
      if(t.dataset.decide){e.preventDefault();const note=$('#mod-note').value;if(t.dataset.decide==='reject'&&!note.trim()&&!confirm('Reject without a note?'))return;try{await api.decide(window.__ccReview,t.dataset.decide,note);await loadContent();await renderAdmin('moderation');}catch(x){$('#mod-msg').textContent=x.message;}return;}
      if(t.dataset.editMine){e.preventDefault();const item=(window.__ccMine||[]).find(x=>x.id===t.dataset.editMine);if(!item)return;const title=prompt('Title',item.title);if(title===null)return;const hook=prompt('Teaser',item.hook);if(hook===null)return;const body=prompt('Story paragraphs separated by blank lines',item.body.join('\n\n'));if(body===null)return;try{await api.updateStory(item.id,{kind:'story',title,hook,body:body.split(/\n\s*\n/).filter(Boolean),topic:item.topic});await renderAdmin('mine');}catch(x){alert(x.message);}return;}
      if(t.dataset.deleteMine){e.preventDefault();if(!confirm('Withdraw this story?'))return;try{await api.deleteStory(t.dataset.deleteMine);await renderAdmin('mine');}catch(x){alert(x.message);}return;}
      if(t.dataset.sendVerify!==undefined){e.preventDefault();try{const r=await api.sendVerification();$('#acc-msg').textContent=r.message;}catch(x){$('#acc-msg').textContent=x.message;}return;}
      if(t.dataset.saveName!==undefined){e.preventDefault();try{await api.updateProfile($('#acc-name').value);await renderAdmin('account');$('#acc-msg').textContent='Name saved.';}catch(x){$('#acc-msg').textContent=x.message;}return;}
      if(t.dataset.savePassword!==undefined){e.preventDefault();try{const r=await api.changePassword($('#acc-cur').value,$('#acc-new').value);$('#acc-cur').value='';$('#acc-new').value='';$('#acc-msg').textContent=r.message;}catch(x){$('#acc-msg').textContent=x.message;}return;}
      if(t.dataset.newStory){e.preventDefault();closeAdmin();openEditor();return;}
      if(t.dataset.removeStory){e.preventDefault();if(!confirm('Delete this content permanently?'))return;try{await api.deleteStory(t.dataset.removeStory);await renderAdmin('stories');await refreshAfterContent();}catch(x){alert(x.message);}return;}
      if(t.dataset.editStory){e.preventDefault();const item=allContent.find(x=>x.id===t.dataset.editStory);if(!item)return;const title=prompt('Title',item.title);if(title===null)return;const hook=prompt('Teaser',item.hook);if(hook===null)return;const body=prompt('Body paragraphs separated by blank lines',item.body.join('\n\n'));if(body===null)return;try{await api.updateStory(item.id,{kind:item.kind,title,hook,body:body.split(/\n\s*\n/).filter(Boolean),topic:item.topic,author:item.author,status:item.status});await loadContent();await renderAdmin('stories');}catch(x){alert(x.message);}return;}
      if(t.dataset.user&&t.dataset.role){try{await api.setRole(t.dataset.user,t.dataset.role);current=await api.me();window.CCAuth=current;await renderAdmin('users');}catch(x){alert(x.message);}return;}
      if(t.dataset.selfDemote!==undefined){try{await api.setRole(current.id,'user');current=await api.me();window.CCAuth=current;closeAdmin();enter();}catch(x){alert(x.message);}return;}
      if(t.dataset.deleteUser){if(!confirm('Delete this account and its reading history?'))return;try{await api.deleteUser(t.dataset.deleteUser);await renderAdmin('users');}catch(x){alert(x.message);}return;}
      if(t.dataset.history){try{const h=await api.history(t.dataset.history);alert(`${h.user.name} — Reading history\n\n${h.items.map(x=>`${new Date(x.readAt).toLocaleString()} — ${x.title}`).join('\n')||'No reading history yet.'}`);}catch(x){alert(x.message);}return;}
    },true);
    document.addEventListener('change',async e=>{const el=e.target;if(!el.matches('[data-permission]'))return;const row=el.closest('.manage-row');const checks=[...row.querySelectorAll('[data-permission]')];const permissions=Object.fromEntries(checks.map(x=>[x.dataset.permission,x.checked]));try{await api.setPermissions(el.dataset.user,permissions);}catch(x){alert(x.message);el.checked=!el.checked;}});
    window.CCAuth=null;window.CCPermitted=can;window.CCLog=()=>{};
    window.logRead=async id=>{if(!current)return;try{await api.recordRead(id);}catch(e){console.warn(e.message);}};
    try{await loadContent();}catch(e){console.warn(e.message);}
    await restore();
  }
  window.CCBackendMode={init};
})();
