const phaseNames = { uat: 'UAT', live: 'Live' };
const statuses = ['Not started', 'In preparation', 'Ready to load', 'Loaded', 'Validated', 'Signed off', 'Blocked'];
const modules = ['Cross-functional', 'Finance & Controlling', 'Procurement & Inventory', 'Sales', 'Manufacturing', 'Quality Management', 'Maintenance', 'Warehouse'];
const scopes = ['Cross-plant', '1000 · Company Code', '1000 · Sales Organization', '1000 · Purchasing Organization', '1110 · Pannala', '1120 · Marawila', '1200 · Head office'];
const checklist = [
  ['bp-supplier', 'Supplier business partners', 2, 3],
  ['bp-customer', 'Customer business partners', 3, 2],
  ['product', 'Product master and plant extensions', 2, 0],
  ['purchase', 'Purchasing info records', 2, 3],
  ['source', 'Source lists', 2, 0],
  ['price', 'Sales pricing condition records', 3, 2],
  ['gl', 'G/L accounts', 1, 1],
  ['cost-center', 'Cost centers', 1, 1],
  ['profit-center', 'Profit centers', 1, 1],
  ['asset', 'Fixed asset master', 1, 1],
  ['batch', 'Batch master records', 2, 0],
  ['bom', 'Bills of material', 4, 0],
  ['routing', 'Routings or master recipes', 4, 0],
  ['work-center', 'Work centers or resources', 4, 0],
  ['version', 'Production versions', 4, 0],
  ['mic', 'Master inspection characteristics', 5, 0],
  ['inspection', 'Inspection plans', 5, 0],
  ['catalog', 'Inspection catalogs and selected sets', 5, 0],
  ['functional-location', 'Functional locations', 6, 0],
  ['equipment', 'Equipment master', 6, 0],
  ['measuring', 'Measuring points', 6, 0],
  ['task-list', 'Maintenance task lists', 6, 0],
  ['maintenance-plan', 'Maintenance plans', 6, 0],
  ['warehouse-product', 'Warehouse product extensions', 7, 0],
  ['storage-bin', 'Storage bins', 7, 0],
].map(([id, name, module, scope]) => ({ id, name, module: modules[module], scope: scopes[scope] }));

const openingChecklist = [
  ['ob-general-ledger', 'General ledger opening balances', 1],
  ['ob-receivables', 'Customer open items', 1],
  ['ob-payables', 'Supplier open items', 1],
  ['ob-fixed-assets', 'Fixed asset opening values', 1],
  ['ob-inventory', 'Inventory quantities and values', 2],
  ['ob-bank-cash', 'Bank and cash opening balances', 1],
  ['ob-reconciliation', 'Opening balance reconciliation', 1]
];

const milestoneLabels = {
  templateShared: 'Initial template shared',
  expectedReceipt: 'Master file expected',
  actualReceipt: 'Master file received',
  uploaded: 'Uploaded to SAP',
  sentForConfirmation: 'Sent for confirmation',
  confirmed: 'Confirmed'
};
const historyLabels = { amendments: 'Amendments', revisions: 'Revisions' };
const validDate = date => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)
  && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;

const blank = { milestones: {}, amendments: [], revisions: [], owner: '', due: '', status: 'Not started', planned: null, loaded: null, validated: null, notes: '', revision: 0, updated: '' };
const json = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

async function tracker(request, env, url) {
  const phase = url.searchParams.get('phase');
  const project = env.TRACKER_PROJECT;
  const allowedScopes = project?.scopes ?? scopes;
  if (!Object.hasOwn(phaseNames, phase)) return json({ error: 'Select UAT or Live.' }, 400);

  if (request.method === 'GET') {
    const { results } = await env.DB.prepare('SELECT id, data, revision, updated_at FROM tracker_entries WHERE phase = ?').bind(phase).all();
    const saved = new Map(results.map(row => [row.id, { ...blank, ...JSON.parse(row.data), id: row.id, revision: row.revision, updated: row.updated_at }]));
    const starter = env.TRACKER_KIND === 'opening'
      ? openingChecklist.map(([id, name, module]) => ({ id, name, module: modules[module], scope: allowedScopes[0] }))
      : project && !project.seeded ? [] : checklist;
    const defaults = starter.map(item => {
      const entry = saved.get(item.id);
      saved.delete(item.id);
      return entry ?? { ...blank, ...item };
    });
    return json([...defaults, ...saved.values()]);
  }

  if (request.method !== 'POST') return json({ error: 'Method unavailable.' }, 405);
  if (request.headers.get('Origin') !== url.origin) return json({ error: 'Open the tracker to save changes.' }, 403);
  const raw = await request.text();
  if (raw.length > 500000) return json({ error: 'Shorten this entry before saving.' }, 413);
  let input;
  try { input = JSON.parse(raw); } catch { return json({ error: 'Invalid entry.' }, 400); }
  if (!input || typeof input !== 'object') return json({ error: 'Invalid entry.' }, 400);
  const clean = field => typeof input[field] === 'string' ? input[field].trim() : '';
  const data = { name: clean('name'), owner: clean('owner'), module: clean('module'), scope: clean('scope'), status: clean('status'), due: clean('due'), notes: clean('notes') };
  if (!data.name || data.name.length > 120 || data.owner.length > 100 || data.notes.length > 2000 || !modules.includes(data.module) || !allowedScopes.includes(data.scope) || !statuses.includes(data.status)) return json({ error: 'Check the object name, module, scope, status and field lengths.' }, 400);
  if (data.due && !validDate(data.due)) return json({ error: 'Enter a valid due date.' }, 400);
  data.milestones = {};
  for (const [key, label] of Object.entries(milestoneLabels)) {
    const date = input.milestones?.[key] ?? '';
    if (date !== '' && !validDate(date)) return json({ error: label + ' must be a valid date.' }, 400);
    if (date) data.milestones[key] = date;
  }
  for (const [key, label] of Object.entries(historyLabels)) {
    const entries = input[key] ?? [];
    if (!Array.isArray(entries) || entries.length > 100) return json({ error: label + ' can contain up to 100 entries.' }, 400);
    const history = [];
    for (const entry of entries) {
      const details = typeof entry?.details === 'string' ? entry.details.trim() : '';
      if (!validDate(entry?.date) || !details || details.length > 1000) {
        return json({ error: 'Enter a valid date and up to 1,000 characters of details for each entry in ' + label.toLowerCase() + '.' }, 400);
      }
      history.push({ date: entry.date, details });
    }
    data[key] = history;
  }
  for (const field of ['planned', 'loaded', 'validated']) {
    const count = input[field];
    if (count !== null && (!Number.isSafeInteger(count) || count < 0 || count > 1000000000)) return json({ error: 'Enter whole record counts of 0 to 1,000,000,000.' }, 400);
    data[field] = count;
  }
  if (data.validated !== null && data.loaded !== null && data.validated > data.loaded) return json({ error: 'Validated records cannot exceed loaded records.' }, 400);
  const id = input.id || crypto.randomUUID();
  const revision = input.revision;
  if (typeof id !== 'string' || !/^[a-z0-9-]{1,70}$/.test(id) || !Number.isSafeInteger(revision) || revision < 0) return json({ error: 'Invalid entry revision.' }, 400);
  const updated = new Date().toISOString();
  const payload = JSON.stringify(data);
  const result = revision === 0
    ? await env.DB.prepare('INSERT INTO tracker_entries (phase,id,data,revision,updated_at) VALUES (?,?,?,1,?) ON CONFLICT DO NOTHING').bind(phase, id, payload, updated).run()
    : await env.DB.prepare('UPDATE tracker_entries SET data = ?, revision = revision + 1, updated_at = ? WHERE phase = ? AND id = ? AND revision = ?').bind(payload, updated, phase, id, revision).run();
  if (!result.meta.changes) return json({ error: 'This entry changed after you opened it. Close this form and refresh before editing again.' }, 409);
  return json({ ...data, id, revision: revision + 1, updated });
}

export default {
  async fetch(request, env = {}) {
    const url = new URL(request.url);
    if (url.pathname === '/api/tracker') {
      try { return await tracker(request, env, url); }
      catch (error) {
        console.error('Tracker request failed', error);
        return json({ error: 'The tracker could not reach its database. Try again shortly.' }, 503);
      }
    }
    if (url.pathname !== '/') return new Response('Page unavailable', { status: 404 });
    return new Response(renderPage(env.TRACKER_PROJECT, env.TRACKER_LEGACY, env.TRACKER_KIND), { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex' } });
  }
};

const escapeHTML = value => value.replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[character]);

function renderPage(project, legacy, kind = 'master') {
  const opening = kind === 'opening';
  const title = opening ? 'Opening Balances Tracker' : 'Master Data Tracker';
  const projectUrl = project ? '/?project=' + encodeURIComponent(project.id) : '';
  const active = value => value === kind ? ' aria-current="page"' : '';
  const trackerNav = project ? '<nav class="trackers" aria-label="Project trackers">' +
    '<a href="' + projectUrl + '"' + active('master') + '>Master Data</a>' +
    '<a href="' + projectUrl + '&amp;tracker=opening"' + active('opening') + '>Opening Balances</a></nav>' :
    legacy ? '<nav class="trackers" aria-label="Project trackers"><a href="/?legacy=1" aria-current="page">Master Data</a>' +
    '<a href="/?new=opening#create-shared">Set up Opening Balances</a></nav>' : '';
  const labels = opening ? { ...milestoneLabels, expectedReceipt:'Opening balance file expected', actualReceipt:'Opening balance file received' } : milestoneLabels;
  const projectName = escapeHTML(project?.name ?? 'Kandetiya Agro');
  const orgBadge = project && !project.seeded
    ? project.scopes.map(name => '<span>' + escapeHTML(name) + '</span>').join('')
    : '<span>1000 · Company code</span><span>1110 · Pannala</span><span>1120 · Marawila</span><span>1200 · Head office</span>';
  return String.raw`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${projectName} | ${title}</title>
<style>
:root{font:16px system-ui,sans-serif;color:#15342a;background:#f2f6f3;--ink:#15342a;--muted:#546a61;--line:#dce7df;--green:#0e674c;--white:#fff}
*{box-sizing:border-box}body{margin:0}button,input,select,textarea{font:inherit}button{cursor:pointer}button:disabled{opacity:.55;cursor:wait}button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible{outline:3px solid #58ad8f;outline-offset:2px}
.wrap{width:min(1440px,calc(100% - 64px));margin:auto}header{background:#102f25;color:#fff;border-bottom:1px solid #315146}.brand{min-height:68px;display:flex;align-items:center;gap:12px}.mark{display:grid;place-items:center;width:38px;height:38px;border-radius:11px;background:#aee9c6;color:#12382b;font-weight:850}.brand strong{display:block}.brand small{display:block;color:#c4ded2}.hero{background:radial-gradient(ellipse at 89% 15%,#20553f 0%,#133c2e 45%,#102f25 86%);color:white;padding:36px 0 68px}.hero h1{font-size:clamp(2.1rem,5vw,3.4rem);letter-spacing:-.055em;margin:10px 0 10px;line-height:1.04}.hero p{color:#d2e9df;margin:0}.org{font-size:.875rem;color:#d2e9df;display:flex;flex-wrap:wrap;gap:10px 18px;margin-top:20px}.org span{border:1px solid #4d7161;border-radius:7px;padding:6px 9px}
 .trackers{display:flex;gap:7px;flex-wrap:wrap;margin-top:21px}.trackers a{font-size:.9rem;color:#e0f5e9;text-decoration:none;padding:8px 13px;border:1px solid #4d7161;border-radius:8px}.trackers a[aria-current=page]{background:#e0f5e9;color:#15342a;font-weight:750}
main{margin-top:-35px!important;padding-bottom:45px}.panel{background:white;border:1px solid var(--line);border-radius:15px;box-shadow:0 5px 20px #163d2710}.phasebar{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:11px 16px}.tabs{display:flex;gap:6px;background:#edf4ef;border-radius:9px;padding:4px}.tabs button{min-width:82px;border:0;background:transparent;padding:8px 16px;color:var(--muted);font-weight:700;border-radius:7px}.tabs button[aria-pressed=true]{background:#fff;color:var(--green);box-shadow:0 1px 5px #173a2420}.phase-label{color:var(--muted);font-size:.875rem}
.metrics{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin:17px 0}.metric{padding:15px 18px;min-height:104px}.metric span{font-size:.875rem;color:var(--muted)}.metric strong{display:block;font-size:1.9rem;letter-spacing:-.04em;margin:4px 0}.metric .sub{font-size:.8rem}.metric.alert strong{color:#963c32}
.workspace{overflow:hidden}.heading,.filters{padding:16px 18px;display:flex;justify-content:space-between;gap:12px;align-items:center;flex-wrap:wrap}.heading h2{font-size:1.25rem;margin:0 0 3px}.heading p{font-size:.875rem;margin:0;color:var(--muted)}.actions{display:flex;gap:8px;flex-wrap:wrap}.btn{border:1px solid #cbdcd1;background:white;border-radius:8px;padding:8px 12px;color:var(--ink);font-size:.875rem;font-weight:700}.primary{background:#0e674c;color:white;border-color:#0e674c}.filters{border-top:1px solid var(--line);justify-content:flex-start;padding-block:12px}.filters input{flex:1;min-width:190px}.filters select{max-width:245px}input,select,textarea{color:var(--ink);background:white;border:1px solid #bfcfc5;border-radius:8px;padding:8px 10px;min-width:0}.filters input,.filters select{font-size:.875rem}.filters select,form select{appearance:none;padding-right:30px;background-image:linear-gradient(45deg,transparent 50%,#526b60 50%),linear-gradient(135deg,#526b60 50%,transparent 50%);background-position:calc(100% - 16px) 50%,calc(100% - 11px) 50%;background-size:5px 5px;background-repeat:no-repeat}.table-wrap{overflow:auto}table{width:100%;border-collapse:collapse;min-width:965px;text-align:left}th{background:#edf4ef;color:#39564b;font-weight:700}td,th{font-size:.875rem;padding:12px 11px;border-bottom:1px solid var(--line)}td:first-child,th:first-child{padding-left:18px}td:last-child,th:last-child{padding-right:18px}td small{display:block;color:var(--muted);margin-top:4px}.record{font-weight:700}.pill{display:inline-block;font-size:.875rem;background:#eef2ef;padding:4px 8px;border-radius:6px;white-space:nowrap}.pill.done{background:#dff4e6;color:#166544}.pill.blocked{background:#fce9e6;color:#963c32}.pill.active{background:#e8f0fc;color:#224c85}.pill.ready{background:#fbf0d3;color:#755011}.overdue{color:#963c32;font-weight:700}.message.saved{color:var(--green)}.message{margin:12px 18px;color:#963c32}.empty{text-align:center;padding:34px 16px;color:var(--muted)}footer{padding:14px 18px;color:var(--muted);font-size:.875rem}
dialog{width:min(620px,calc(100% - 28px));padding:0;border:1px solid var(--line);border-radius:15px;color:var(--ink);box-shadow:0 20px 60px #102f2550;max-height:90vh}dialog::backdrop{background:#102f2590}form{padding:22px}form h2{margin:0 0 5px}form p{margin:0 0 15px;color:var(--muted)}.fields{display:grid;grid-template-columns:1fr 1fr;gap:12px}.counts{grid-column:1/-1;display:grid;grid-template-columns:repeat(3,1fr);gap:12px}.wide{grid-column:1/-1}label{display:grid;gap:5px;font-size:.875rem;font-weight:650}form .actions{justify-content:flex-end;margin-top:18px}textarea{resize:vertical}#form-error{color:#963c32;margin:10px 0 0}
fieldset{min-width:0;border:1px solid var(--line);border-radius:8px;padding:10px 12px 12px;margin:0}
legend{font-weight:750;padding-inline:5px}.history-entry{display:grid;grid-template-columns:minmax(125px,1fr) minmax(120px,2fr) auto;gap:8px;align-items:start;margin-bottom:10px}
.history-entry button{margin-top:23px}.journey{min-width:175px}.journey small{white-space:nowrap}.date-late{color:#963c32!important}.table-wrap table{min-width:1160px}
@media(max-width:750px){.wrap{width:calc(100% - 26px)}.hero{padding-top:27px}.metrics{grid-template-columns:repeat(2,1fr);gap:8px}.phasebar{padding-inline:10px}.phase-label{text-align:right}.filters select{flex:1;max-width:none}.filters input{flex-basis:100%}.heading,.filters{padding-inline:12px}.history-entry{grid-template-columns:minmax(0,1fr) auto}.history-entry label:nth-child(2){grid-row:2;grid-column:1/-1}.history-entry button{grid-row:1;grid-column:2}}
</style></head>
<body>
<header><div class="wrap brand"><div class="mark" aria-hidden="true">${project && !project.seeded ? "MD" : "KA"}</div><div><strong>${projectName}</strong><small>SAP S/4HANA Public Cloud</small>${project || legacy ? '<a style="color:#e0f5e9" href="' + (project && project.role !== 'shared' ? '/?private=1' : '/') + '">All projects</a>' : ''}</div></div></header>
<section class="hero"><div class="wrap"><h1>${title}</h1><p>${opening ? 'Track opening balance migration and reconciliation for each phase.' : 'Track data preparation, migration, validation and sign-off for each phase.'}</p><div class="org">${orgBadge}</div>${trackerNav}</div></section>
<main class="wrap">
<div class="panel phasebar"><div class="tabs" role="group" aria-label="Project phase"><button type="button" data-phase="uat" aria-pressed="true">UAT</button><button type="button" data-phase="live" aria-pressed="false">Live</button></div><div class="phase-label" id="environment"></div></div>
<section class="metrics" aria-label="Phase summary">
<div class="panel metric"><span>${opening ? 'Opening balance items' : 'Master data objects'}</span><strong id="total">—</strong><span class="sub">In this phase</span></div>
<div class="panel metric"><span>Signed off</span><strong id="signed">—</strong><span class="sub" id="percentage">Phase completion</span></div>
<div class="panel metric alert"><span>Blocked</span><strong id="blocked">—</strong><span class="sub">Need action</span></div>
<div class="panel metric"><span>Overdue</span><strong id="late">—</strong><span class="sub">Due date or file receipt past due</span></div>
</section>
<section class="panel workspace"><div class="heading"><div><h2>${opening ? 'Opening balance checklist' : 'Migration checklist'}</h2><p id="description"></p></div><div class="actions"><button class="btn" id="refresh">Refresh</button><button class="btn" id="export" disabled>Export CSV</button><button class="btn primary" id="add" disabled>+ Add ${opening ? 'item' : 'object'}</button></div></div>
<div class="filters"><input type="search" id="search" placeholder="Search objects, owners or notes" aria-label="Search"><select id="module" aria-label="Module"></select><select id="scope" aria-label="Organization"></select><select id="status" aria-label="Status"></select></div>
<div class="message" id="message" role="status" hidden></div>
<div class="table-wrap"><table><thead><tr><th>${opening ? 'Opening balance item' : 'Data object'}</th><th>Organization</th><th>Owner</th><th>Status</th><th>Due date</th><th>File milestones</th><th>Planned / Loaded / Validated</th><th>Actions</th></tr></thead><tbody id="entries"></tbody></table></div><footer id="results" aria-live="polite"></footer></section>
</main>
<dialog id="editor"><form id="form"><h2 id="editor-title"></h2><p id="editor-phase"></p><div class="fields">
<label class="wide">${opening ? 'Opening balance item' : 'Data object'}<input name="name" required maxlength="120"></label>
<label>Module<select name="module" required></select></label><label>Organization<select name="scope" required></select></label>
<label>Owner<input name="owner" maxlength="100"></label><label>Due date<input name="due" type="date"></label>
<label class="wide">Status<select name="status" required></select></label>
<div class="counts"><label>Planned<input name="planned" type="number" min="0" max="1000000000"></label><label>Loaded<input name="loaded" type="number" min="0" max="1000000000"></label><label>Validated<input name="validated" type="number" min="0" max="1000000000"></label></div>
<fieldset class="wide"><legend>File milestones</legend><div id="milestone-fields" class="fields"></div></fieldset>
<fieldset class="wide"><legend>Amendments</legend><div id="amendments-entries"></div><button type="button" class="btn" id="amendments-add">+ Add amendment</button></fieldset>
<fieldset class="wide"><legend>Revisions</legend><div id="revisions-entries"></div><button type="button" class="btn" id="revisions-add">+ Add revision</button></fieldset>
<label class="wide">Notes, blockers or sign-off reference<textarea name="notes" rows="3" maxlength="2000"></textarea></label>
</div><p id="form-error" role="alert"></p><div class="actions"><button type="button" id="cancel" class="btn">Cancel</button><button id="save" class="btn primary">Save changes</button></div></form></dialog>
<script>
const options = ${JSON.stringify({ modules, scopes: project?.scopes ?? scopes, statuses, blank, phaseNames, milestoneLabels: labels, historyLabels, kind, projectId: project?.id ?? '', projectSlug: project ? project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'project' : 'kandetiya' }).replaceAll('<', '\\u003c')};
const el = id => document.getElementById(id);
const form = el('form');
const editor = el('editor');
const filters = ['module','scope','status'];
const valueSets = [options.modules,options.scopes,options.statuses];
const projectQuery = options.projectId ? '&project=' + encodeURIComponent(options.projectId) + '&tracker=' + encodeURIComponent(options.kind) :
  new URLSearchParams(location.search).get('legacy') === '1' ? '&legacy=1' : '';
let phase = 'uat', entries = [], filtered = [], editing, editPhase, loaded = false, requestNumber = 0;

for (const [index, field] of filters.entries()) {
  const label = ['All modules','All organizations','All statuses'][index];
  el(field).add(new Option(label,''));
  for (const value of valueSets[index]) {
    el(field).add(new Option(value,value));
    form.elements[field].add(new Option(value,value));
  }
  el(field).addEventListener('change', render);
}
for (const [key, labelText] of Object.entries(options.milestoneLabels)) {
  const label = node('label', labelText + ' date');
  const input = node('input','');
  input.type = 'date';
  input.name = key;
  label.append(input);
  el('milestone-fields').append(label);
}
for (const key of Object.keys(options.historyLabels)) {
  el(key + '-add').onclick = () => addHistory(key);
}
function addHistory(key, entry = {date:'',details:''}) {
  const container = el(key + '-entries');
  if (container.children.length >= 100) return;
  const row = node('div','','history-entry');
  const dateLabel = node('label','Date');
  const date = node('input','');
  date.type = 'date';
  date.value = entry.date;
  date.required = true;
  dateLabel.append(date);
  const detailsLabel = node('label','Details');
  const details = node('textarea','');
  details.required = true;
  details.maxLength = 1000;
  details.rows = 2;
  details.value = entry.details;
  detailsLabel.append(details);
  const remove = node('button','Remove','btn');
  remove.type = 'button';
  remove.onclick = () => {
    row.remove();
    el(key + '-add').disabled = false;
    el(key + '-add').focus();
  };
  row.append(dateLabel,detailsLabel,remove);
  container.append(row);
  el(key + '-add').disabled = container.children.length >= 100;
  if (!entry.date) date.focus();
}
el('search').addEventListener('input',render);
for (const button of document.querySelectorAll('[data-phase]')) button.onclick = () => {
  if (phase === button.dataset.phase) return;
  phase = button.dataset.phase;
  for (const filter of filters) el(filter).value = '';
  el('search').value = '';
  refresh();
};
el('refresh').onclick = refresh;
el('add').onclick = () => openEditor({ ...options.blank, name:'', module:options.modules[0], scope:options.scopes[0] });
el('cancel').onclick = () => editor.close();
editor.addEventListener('cancel', event => { if (el('save').disabled) event.preventDefault(); });

function tell(message, saved = false) {
  el('message').classList.toggle('saved', saved);
  el('message').textContent = message;
  el('message').hidden = !message;
}
async function refresh() {
  const number = ++requestNumber;
  loaded = false;
  entries = [];
  tell('');
  for (const button of document.querySelectorAll('[data-phase]')) button.setAttribute('aria-pressed', String(button.dataset.phase === phase));
  el('environment').textContent = phase === 'uat' ? 'TEST system · User acceptance testing' : 'PROD system · Live migration';
  el('description').textContent = phase === 'uat' ? 'Track test loads and business validation.' : 'Track production loads and cutover sign-off.';
  el('add').disabled = true;
  render();
  try {
    const response = await fetch('/api/tracker?phase=' + phase + projectQuery);
    const result = await response.json();
    if (number !== requestNumber) return;
    if (!response.ok) throw new Error(result.error);
    entries = result;
    loaded = true;
    el('add').disabled = false;
  } catch (error) {
    if (number !== requestNumber) return;
    tell(error.message || 'Could not load the checklist.');
  }
  render();
}
function localToday() {
  const parts = new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Colombo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts();
  const part = type => parts.find(item => item.type === type).value;
  return [part('year'),part('month'),part('day')].join('-');
}
function node(tag,text,className) {
  const item = document.createElement(tag);
  item.textContent = text;
  if (className) item.className = className;
  return item;
}
function render() {
  const today = localToday();
  const overdue = item => item.due && item.due < today && item.status !== 'Signed off';
  const receiptOverdue = item => item.milestones.expectedReceipt && item.milestones.expectedReceipt < today && !item.milestones.actualReceipt;
  const signed = entries.filter(item => item.status === 'Signed off').length;
  el('total').textContent = loaded ? entries.length : '—';
  el('signed').textContent = loaded ? signed : '—';
  el('blocked').textContent = loaded ? entries.filter(item => item.status === 'Blocked').length : '—';
  el('late').textContent = loaded ? entries.filter(item => overdue(item) || receiptOverdue(item)).length : '—';
  el('percentage').textContent = loaded ? Math.round(signed / Math.max(entries.length,1) * 100) + '% of objects' : 'Phase completion';
  const search = el('search').value.trim().toLowerCase();
  filtered = entries.filter(item => filters.every(field => !el(field).value || item[field] === el(field).value) &&
    [item.name,item.module,item.scope,item.owner,item.notes,item.status,...item.amendments.map(entry => entry.details),...item.revisions.map(entry => entry.details)].join(' ').toLowerCase().includes(search));
  el('export').disabled = !filtered.length;
  const body = el('entries');
  body.replaceChildren();
  if (!filtered.length) {
    const row = body.insertRow();
    const cell = row.insertCell();
    cell.colSpan = 8;
    cell.className = 'empty';
    cell.textContent = loaded ? 'No objects match your filters.' : el('message').hidden ? 'Loading checklist…' : 'Checklist unavailable.';
  }
  for (const item of filtered) {
    const row = body.insertRow();
    row.insertCell().append(node('div',item.name,'record'),node('small',item.module));
    row.insertCell().textContent = item.scope;
    row.insertCell().textContent = item.owner || '—';
    const status = row.insertCell();
    const style = ({'In preparation':'active','Ready to load':'ready','Loaded':'active','Validated':'active','Signed off':'done','Blocked':'blocked'})[item.status] || '';
    status.append(node('span',item.status,'pill ' + style));
    const due = row.insertCell();
    due.textContent = item.due || '—';
    if (overdue(item)) due.className = 'overdue';
    const journey = row.insertCell();
    journey.className = 'journey';
    const m = item.milestones;
    const next = [
      [m.confirmed, 'Confirmed'],
      [m.sentForConfirmation, 'Sent for confirmation'],
      [m.uploaded, 'Uploaded'],
      [m.actualReceipt, 'Received'],
      [m.templateShared, 'Template shared']
    ].find(([date]) => date);
    journey.append(node('div', next ? next[1] + ' · ' + next[0] : '—'));
    if (m.expectedReceipt && !m.actualReceipt) journey.append(node('small','Receipt due ' + m.expectedReceipt,receiptOverdue(item) ? 'date-late' : ''));
    if (item.amendments.length || item.revisions.length) {
      journey.append(node('small', item.amendments.length + ' amendments / ' + item.revisions.length + ' revisions'));
    }
    row.insertCell().textContent = ['planned','loaded','validated'].map(key => item[key]?.toLocaleString('en-LK') ?? '—').join(' / ');
    const button = node('button','Edit','btn');
    button.setAttribute('aria-label','Edit ' + item.name);
    button.onclick = () => openEditor(item);
    const actions = row.insertCell();
    actions.append(button);
    if (options.projectId) {
      const files = node('button','Files','btn');
      files.style.marginInlineStart = '6px';
      files.setAttribute('aria-label','Files for ' + item.name);
      files.onclick = () => window.openTrackerFiles(item, phase);
      actions.append(files);
    }
  }
  el('results').textContent = loaded ? 'Showing ' + filtered.length + ' of ' + entries.length + ' objects' : '';
}
function openEditor(item) {
  editing = item;
  editPhase = phase;
  for (const field of form.elements) if (field.name) field.value = item[field.name] ?? '';
  for (const key of Object.keys(options.milestoneLabels)) form.elements[key].value = item.milestones[key] ?? '';
  for (const key of Object.keys(options.historyLabels)) {
    el(key + '-entries').replaceChildren();
    el(key + '-add').disabled = false;
    for (const entry of item[key]) addHistory(key, entry);
  }
  el('editor-title').textContent = item.id ? 'Edit data object' : 'Add data object';
  el('editor-phase').textContent = options.phaseNames[phase] + ' phase' + (item.updated ? ' · Updated ' + new Date(item.updated).toLocaleString('en-LK',{timeZone:'Asia/Colombo'}) : '');
  el('form-error').textContent = '';
  editor.showModal();
}
form.onsubmit = async event => {
  event.preventDefault();
  const input = Object.fromEntries(new FormData(form));
  for (const key of ['planned','loaded','validated']) input[key] = input[key] === '' ? null : Number(input[key]);
  input.milestones = {};
  for (const key of Object.keys(options.milestoneLabels)) {
    input.milestones[key] = input[key];
    delete input[key];
  }
  for (const key of Object.keys(options.historyLabels)) {
    input[key] = Array.from(el(key + '-entries').children, row => ({
      date: row.querySelector('input').value,
      details: row.querySelector('textarea').value
    }));
  }
  input.id = editing.id;
  input.revision = editing.revision;
  el('save').disabled = el('cancel').disabled = true;
  el('form-error').textContent = '';
  try {
    const response = await fetch('/api/tracker?phase=' + editPhase + projectQuery,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    const index = entries.findIndex(item => item.id === result.id);
    if (index === -1) entries.push(result); else entries[index] = result;
    editor.close();
    render();
    tell('Saved ' + result.name + ' for ' + options.phaseNames[phase] + '.', true);
  } catch (error) {
    el('form-error').textContent = error.message || 'Could not save the data object.';
  } finally {
    el('save').disabled = el('cancel').disabled = false;
  }
};
el('export').onclick = () => {
  const headings = ['Phase','Data object','Module','Organization','Owner','Status','Due date','Planned','Loaded','Validated',...Object.values(options.milestoneLabels).map(label => label + ' date'),'Amendments','Revisions','Notes','Updated UTC'];
  const rows = filtered.map(item => [options.phaseNames[phase],item.name,item.module,item.scope,item.owner,item.status,item.due,item.planned,item.loaded,item.validated,
    ...Object.keys(options.milestoneLabels).map(key => item.milestones[key]),
    ...Object.keys(options.historyLabels).map(key => item[key].map(entry => entry.date + ' · ' + entry.details).join('\n')),
    item.notes,item.updated]);
  const escapeCell = value => {
    let text = String(value ?? '');
    if (/^\s*[=+\-@]|^[\t\r\n]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"','""') + '"';
  };
  const csv = [headings,...rows].map(row => row.map(escapeCell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\ufeff',csv],{type:'text/csv;charset=utf-8'}));
  const link = node('a','');
  link.href = url;
  link.download = options.projectSlug + (options.kind === 'opening' ? '-opening-balances-' : '-master-data-') + phase + '.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url),1000);
};
refresh();
</script>
${project ? '<script type="module" src="/api/projects?action=client"></script>' : ''}</body></html>`;
}
