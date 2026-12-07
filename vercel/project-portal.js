const css = `
:root{font:16px system-ui,sans-serif;color:#15342a;background:#f2f6f3;font-synthesis:none}*{box-sizing:border-box}
body{margin:0}header{background:#102f25;color:#fff;padding:23px 24px}header div,main{max-width:920px;margin:auto}
main{padding:26px 18px 50px}header strong{font-size:1.3rem}section{background:#fff;border:1px solid #dce7df;border-radius:14px;padding:22px;margin-bottom:18px}
h1,h2{margin-top:0}input,textarea,button{font:inherit;padding:9px 11px;border:1px solid #b9ccc0;border-radius:8px}label{display:grid;gap:5px;margin:0 0 13px;font-weight:650}
button{background:#0e674c;color:#fff;cursor:pointer}button:disabled{opacity:.65;cursor:wait}a{color:#0e674c}ul{padding-left:20px}li{margin:10px 0}
[hidden]{display:none!important}#notice{min-height:1.4em}small{display:block;color:#546a61}form{max-width:34rem}
`;

export function portalPage(authenticated) {
  const body = authenticated ? `
    <section><h1>Projects</h1><p>Open a project to manage its UAT and Live master data and files.</p><ul id="projects"></ul><button id="signout" type="button">Sign out</button></section>
    <section><h2>Create a project</h2><form id="create"><label>Project name<input name="name" maxlength="120" required></label>
    <label>Organizations <small>Enter one plant, company code or organization per line.</small><textarea name="scopes" rows="3" maxlength="1600"></textarea></label>
    <button>Create project</button></form></section>` : `
    <section id="sign-in"><h1>Sign in</h1><p>Sign in with your email, or open the one-time link shared by your project owner.</p>
    <form id="login"><label>Email<input name="email" type="email" autocomplete="username" maxlength="254" required></label><label>Password<input name="password" type="password" autocomplete="current-password" maxlength="256" required></label><button>Sign in</button></form>
    <form id="invite-sign-in" hidden>
      <p>Use your temporary password for a new account or password reset. Existing users accepting an invitation use their current password.</p>
      <label>Temporary or current password<input type="password" name="password" autocomplete="current-password" maxlength="256" required></label>
      <label>New password <small>Required for new accounts and resets. Use at least 12 characters.</small><input type="password" name="newPassword" autocomplete="new-password" maxlength="256"></label>
      <button>Accept invitation and sign in</button></form>
    <details id="owner-sign-in"><summary>Project owner access</summary>
    <form id="owner"><label>Owner access code<input type="password" name="code" maxlength="250" autocomplete="current-password" required></label><button>Sign in</button></form>
    </details></section>`;
  return shell(body + '<p id="notice" role="status"></p><script type="module" src="/api/projects?action=portal-client"></script>');
}
function shell(content) {
  return '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Master Data Tracker</title><style>' + css + '</style><header><div><strong>Master Data Tracker</strong></div></header><main>' + content + '</main></html>';
}
export const portalClient = String.raw`
const notice = document.querySelector('#notice');
async function call(action, data) {
  const response = await fetch('/api/projects?action=' + action, data ? { method:'POST', headers:{'Content-Type':'application/json'},body:JSON.stringify(data) } : {});
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}
async function loadProjects() {
  const list = document.querySelector('#projects');
  if (!list) return;
  const projects = await call('list');
  list.replaceChildren();
  for (const project of projects) {
    const row = document.createElement('li');
    const link = document.createElement('a');
    link.href = '/?project=' + encodeURIComponent(project.id);
    link.textContent = project.name;
    row.append(link);
    list.append(row);
  }
  if (!projects.length) list.append('No projects assigned yet.');
}
const invite = document.querySelector('#invite-sign-in');
const value = new URLSearchParams(location.hash.slice(1)).get('invite');
if (invite && value) {
  invite.hidden = false;
  document.querySelector('#owner-sign-in').hidden = true;
  document.querySelector('#login').hidden = true;
  history.replaceState(null, '', location.pathname + location.search);
}
if (invite) invite.onsubmit = async event => {
  event.preventDefault();
  const button = invite.querySelector('button');
  button.disabled = true;
  try { await call('verify', { ...Object.fromEntries(new FormData(invite)), token:value }); location.replace('/'); }
  catch (error) { notice.textContent = error.message; }
  finally { button.disabled = false; }
};
const login = document.querySelector('#login');
if (login) login.onsubmit = async event => {
  event.preventDefault();
  const button = login.querySelector('button');
  button.disabled = true;
  try { await call('login', Object.fromEntries(new FormData(login))); location.replace('/'); }
  catch (error) { notice.textContent = error.message; }
  finally { button.disabled = false; }
};
const owner = document.querySelector('#owner');
if (owner) owner.onsubmit = async event => {
  event.preventDefault();
  const button = owner.querySelector('button');
  button.disabled = true;
  try { await call('owner', Object.fromEntries(new FormData(owner))); location.replace('/'); }
  catch (error) { notice.textContent = error.message; }
  finally { button.disabled = false; }
};
const create = document.querySelector('#create');
if (create) create.onsubmit = async event => {
  event.preventDefault();
  create.querySelector('button').disabled = true;
  try {
    const project = await call('create', Object.fromEntries(new FormData(create)));
    location.assign('/?project=' + encodeURIComponent(project.id));
  } catch (error) { notice.textContent = error.message; }
  finally { create.querySelector('button').disabled = false; }
};
const signout = document.querySelector('#signout');
if (signout) signout.onclick = async () => {
  try { await call('logout', {}); location.assign('/'); }
  catch (error) { notice.textContent = error.message; }
};
loadProjects().catch(error => { notice.textContent = error.message; });
`;
