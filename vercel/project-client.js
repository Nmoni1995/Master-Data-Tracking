export const projectClient = String.raw`
const params = new URLSearchParams(location.search);
const project = params.get('project');
const opening = params.get('tracker') === 'opening';
const selectedTracker = opening ? '&tracker=opening' : '';
const base = '/api/projects?project=' + encodeURIComponent(project) + selectedTracker;
const labels = {
  template: 'Template',
  received: opening ? 'Received opening balances' : 'Received master',
  uploaded: opening ? 'Uploaded opening balances' : 'Uploaded master',
  'upload-result': 'Upload result or error log',
  'confirmation-sent': 'Confirmation sent',
  confirmation: 'Client confirmation or sign-off',
  amended: 'Amended version',
  other: 'Other'
};
const make = (tag, text) => {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  return element;
};
async function jsonCall(action, query = '', config) {
  const response = await fetch(base + '&action=' + action + query, config);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}
const dialog = make('dialog');
dialog.innerHTML = '<form id="tracker-file-form"><h2>Files</h2><p id="tracker-file-context"></p>' +
  '<div id="tracker-file-list"></div><fieldset id="tracker-file-controls"><legend>Upload a file</legend>' +
  '<div class="fields"><label>File type<select name="category" required></select></label>' +
  '<label>File · up to 4 MB<input name="file" type="file" accept=".xlsx,.xlsm,.xls,.csv,.pdf,.docx,.doc,.eml,.msg,.png,.jpg,.jpeg,.webp,.txt,.zip" required></label></div></fieldset>' +
  '<p id="tracker-file-message" role="status"></p><div class="actions"><button type="button" class="btn" id="tracker-file-close">Close</button><button type="submit" class="btn primary" id="tracker-file-submit">Upload</button></div></form>';
document.body.append(dialog);
const form = dialog.querySelector('form');
const list = dialog.querySelector('#tracker-file-list');
const feedback = dialog.querySelector('#tracker-file-message');
const controls = dialog.querySelector('#tracker-file-controls');
const submit = dialog.querySelector('#tracker-file-submit');
const close = dialog.querySelector('#tracker-file-close');
for (const [key, label] of Object.entries(labels)) form.elements.category.add(new Option(label, key));
close.onclick = () => dialog.close();
dialog.addEventListener('cancel', event => { if (close.disabled) event.preventDefault(); });
let current;
async function loadFiles(context) {
  const files = await jsonCall('files', context.query);
  if (current !== context || !dialog.open) return;
  list.replaceChildren();
  if (!files.length) list.append(make('p','No files attached.'));
  for (const item of files) {
    const row = make('p');
    const link = make('a', item.filename);
    link.href = base + '&action=download&file=' + encodeURIComponent(item.id);
    row.append(make('strong', labels[item.category] + ' · '), link,
      make('small', ' · ' + new Date(item.created_at).toLocaleString() + ' · ' + new Intl.NumberFormat().format(item.size_bytes) + ' bytes'));
    list.append(row);
  }
}
window.openTrackerFiles = (item, phase) => {
  const context = { query:'&phase=' + encodeURIComponent(phase) + '&entry=' + encodeURIComponent(item.id) };
  current = context;
  dialog.querySelector('h2').textContent = item.name + ' files';
  dialog.querySelector('#tracker-file-context').textContent = phase === 'uat' ? 'UAT phase' : 'Live phase';
  form.reset();
  list.replaceChildren();
  feedback.textContent = item.revision ? '' : 'Save this object with Edit before adding files.';
  controls.hidden = !item.revision;
  controls.disabled = !item.revision;
  submit.hidden = !item.revision;
  dialog.showModal();
  if (item.revision) loadFiles(context).catch(error => { if (current === context) feedback.textContent = error.message; });
};
form.onsubmit = async event => {
  event.preventDefault();
  const data = new FormData(form);
  if (!data.get('file')?.size || data.get('file').size > 4000000) {
    feedback.textContent = 'Choose a file of up to 4 MB.';
    return;
  }
  submit.disabled = close.disabled = true;
  try {
    await jsonCall('files', current.query, { method:'POST', body:data });
    form.elements.file.value = '';
    feedback.textContent = 'File uploaded.';
    await loadFiles(current);
  } catch (error) { feedback.textContent = error.message; }
  finally { submit.disabled = close.disabled = false; }
};
async function showInvites() {
  const info = await jsonCall('access');
  if (info.role === 'shared') {
    const key = 'trackerRecentProjects';
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? '[]');
      const recent = Array.isArray(saved) ? saved.filter(item => item?.id !== project) : [];
      localStorage.setItem(key, JSON.stringify([{ id:project, name:info.name }, ...recent].slice(0,20)));
    } catch {}
    const copy = make('button', 'Copy project link');
    copy.className = 'btn';
    copy.type = 'button';
    copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(location.origin + '/?project=' + encodeURIComponent(project) + selectedTracker);
        copy.textContent = 'Link copied';
      } catch {
        copy.textContent = 'Copy link from the address bar';
      }
    };
    document.querySelector('.heading .actions').prepend(copy);
    return;
  }
  if (info.role !== 'owner') return;
  const action = make('button', 'Users');
  action.className = 'btn';
  action.type = 'button';
  document.querySelector('.heading .actions').prepend(action);
  const panel = make('dialog');
  panel.innerHTML = '<form><h2>Users</h2><p>Invited teammates can view and edit this project.</p><ul id="project-user-list" aria-label="Project users"></ul><fieldset id="invite-controls"><legend>Create a private invite</legend><label>Email address<input name="email" type="email" required maxlength="254"></label><label id="invite-result" hidden>One-time invite link<input name="link" readonly></label></fieldset><p role="status"></p><div class="actions"><button type="button" class="btn">Close</button><button class="btn primary">Create invite link</button></div></form>';
  document.body.append(panel);
  const invite = panel.querySelector('form');
  const message = invite.querySelector('[role=status]');
  const inviteControls = invite.querySelector('#invite-controls');
  inviteControls.hidden = !info.canInvite;
  inviteControls.disabled = !info.canInvite;
  invite.querySelector('.primary').hidden = !info.canInvite;
  const resultField = invite.querySelector('#invite-result');
  const linkField = invite.elements.link;
  linkField.onclick = () => linkField.select();
  const users = panel.querySelector('#project-user-list');
  function revealLink(result) {
    linkField.value = result.link;
    resultField.hidden = false;
    linkField.focus();
    linkField.select();
    message.textContent = 'Share this link privately. It expires in 24 hours and can be used once.';
  }
  async function loadUsers() {
    const { accounts } = await jsonCall('users');
    users.replaceChildren();
    for (const account of accounts) users.append(make('li', account.email + ' · ' + account.role + ' · ' + account.status));
  }
  action.onclick = () => {
    invite.reset();
    resultField.hidden = true;
    message.textContent = '';
    users.replaceChildren();
    panel.showModal();
    loadUsers().catch(error => { message.textContent = error.message; });
  };
  invite.querySelector('button[type=button]').onclick = () => panel.close();
  invite.onsubmit = async event => {
    event.preventDefault();
    const button = invite.querySelector('.primary');
    button.disabled = true;
    resultField.hidden = true;
    try {
      const result = await jsonCall('invite', '', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(Object.fromEntries(new FormData(invite))) });
      revealLink(result);
      await loadUsers();
    } catch (error) { message.textContent = error.message; }
    finally { button.disabled = false; }
  };
}
showInvites().catch(console.error);
`;
