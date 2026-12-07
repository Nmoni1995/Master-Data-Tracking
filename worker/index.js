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

const stageNames = ['Template Shared', 'Master File to be Received', 'Revisions', 'Upload Master File', 'Sent for Confirmation', 'Revisions of Uploaded Masters', 'Confirmation from Client'];
const stageStatuses = ['Not Started', 'In Progress', 'Completed', 'Not Required', 'On Hold'];

function stageTools(names, statuses) {
  const day = 86400000;
  const dateValue = iso => Date.parse(iso + 'T00:00:00Z');
  const iso = value => new Date(value).toISOString().slice(0, 10);
  const valid = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(dateValue(value)) && iso(dateValue(value)) === value;
  const finished = stage => ['Completed', 'Not Required'].includes(stage.status);
  const blank = () => names.map(() => ({ status: statuses[0], mode: 'days', plannedDays: '', plannedEnd: '', actualStart: '', actualEnd: '', notes: '' }));
  const today = () => {
    const parts = new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Colombo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts();
    return ['year','month','day'].map(type => parts.find(part => part.type === type).value).join('-');
  };
  function calculate(input, current = today()) {
    const start = input?.start ?? '';
    const workdays = input?.workdays ?? [1,2,3,4,5];
    const holidays = input?.holidays ?? [];
    if (start && !valid(start)) throw new Error('Enter a valid item start date.');
    if (!Array.isArray(workdays) || !workdays.length || workdays.length > 7 || workdays.some(n => !Number.isInteger(n) || n < 0 || n > 6)) throw new Error('Select at least one working day.');
    if (!Array.isArray(holidays) || holidays.length > 120 || holidays.some(value => !valid(value))) throw new Error('Enter up to 120 holiday dates in YYYY-MM-DD format.');
    const selected = new Set(workdays);
    const excluded = new Set(holidays);
    const working = value => selected.has(new Date(value).getUTCDay()) && !excluded.has(iso(value));
    const next = value => {
      while (!working(value)) value += day;
      return value;
    };
    const difference = (a,b) => Math.round((dateValue(a) - dateValue(b)) / day);
    const count = (a,b) => {
      const length = difference(b,a);
      if (length < 0) return 0;
      if (length > 3660) throw new Error('Date ranges cannot exceed ten years.');
      let total = 0;
      for (let value = dateValue(a), end = dateValue(b); value <= end; value += day) if (working(value)) total++;
      return total;
    };
    const stages = input?.stages ?? blank();
    if (!Array.isArray(stages) || stages.length !== names.length) throw new Error('The workflow requires seven stages.');
    let plannedCursor = start ? next(dateValue(start)) : null;
    let previousComplete = true;
    let previousActual = '';
    const calculated = stages.map((value, index) => {
      const fail = message => { throw new Error(names[index] + '. ' + message); };
      const status = value?.status ?? statuses[0];
      const mode = value?.mode ?? 'days';
      const requestedDays = value?.plannedDays;
      const requestedEnd = value?.plannedEnd ?? '';
      const actualStart = value?.actualStart ?? '';
      const actualEnd = value?.actualEnd ?? '';
      const notes = typeof value?.notes === 'string' ? value.notes.trim() : '';
      if (!statuses.includes(status) || !['days','end'].includes(mode) || notes.length > 1000) fail('Check the status, planning method and remarks.');
      if (status === 'Not Required' && ![2,5].includes(index)) fail('Only revision stages can be skipped.');
      if (status !== statuses[0] && !previousComplete) fail('Complete or skip the previous stage first.');
      if (actualStart && (!valid(actualStart) || actualStart > current || (previousActual && actualStart < previousActual))) fail('Enter an actual start date after the previous stage and no later than today.');
      if (actualEnd && (!valid(actualEnd) || actualEnd > current || !actualStart || actualEnd < actualStart)) fail('Enter a completion date between its actual start and today.');
      if (status === 'Completed' && !actualEnd) fail('Enter both actual dates before completing the stage.');
      if (status === 'In Progress' && !actualStart) fail('Enter an actual start date.');
      if (actualEnd && status !== 'Completed') fail('Set the status to Completed when a completion date is entered.');
      if (actualStart && ['Not Started','Not Required'].includes(status)) fail('Choose In Progress, On Hold or Completed for a started stage.');
      previousComplete = finished({status});
      if (actualEnd) previousActual = actualEnd;

      let plannedStart = '', plannedEnd = '', plannedDays = null;
      if (status !== 'Not Required') {
        const setDays = mode === 'days' && requestedDays !== undefined && requestedDays !== null && requestedDays !== '';
        const setEnd = mode === 'end' && requestedEnd !== '';
        if ((setDays || setEnd) && plannedCursor === null) fail('Enter the item start date and finish planning the preceding stages.');
        if (plannedCursor !== null) plannedStart = iso(plannedCursor);
        if (setDays) {
          plannedDays = Number(requestedDays);
          if (!Number.isInteger(plannedDays) || plannedDays < 1 || plannedDays > 366) fail('Enter 1 to 366 working days.');
          let end = plannedCursor;
          for (let remaining = plannedDays - 1; remaining > 0; remaining--) end = next(end + day);
          plannedEnd = iso(end);
        } else if (setEnd) {
          if (!valid(requestedEnd) || requestedEnd < plannedStart || !working(dateValue(requestedEnd))) fail('Choose a planned end on or after the planned start and on a working day.');
          plannedEnd = requestedEnd;
          plannedDays = count(plannedStart, plannedEnd);
        }
        plannedCursor = plannedEnd ? next(dateValue(plannedEnd) + day) : null;
      }
      return { status, mode, plannedStart, plannedEnd, plannedDays, actualStart, actualEnd, notes,
        actualDays: actualStart && actualEnd ? count(actualStart, actualEnd) : null,
        elapsedDays: actualStart && !actualEnd ? count(actualStart, current) : null,
        remainingDays: plannedEnd && !previousComplete ? count(iso(dateValue(current) + day), plannedEnd) : null,
        variance: actualEnd && plannedEnd ? difference(actualEnd, plannedEnd) : null };
    });
    return { start, workdays:[...selected].sort(), holidays:[...excluded].sort(), stages:calculated };
  }
  function summary(flow, current = today()) {
    const stages = flow?.stages ?? blank();
    const completed = stages.filter(finished).length;
    const index = stages.findIndex(stage => !finished(stage));
    return { percent: Math.round(completed / names.length * 100), current: names[index] ?? 'All stages complete',
      overdue: stages.some(stage => stage.plannedEnd && stage.plannedEnd < current && !finished(stage)),
      complete: completed === names.length };
  }
  return { blank, calculate, summary, today };
}

const workflow = stageTools(stageNames, stageStatuses);

const blank = { clientContact: '', workflow: null, revisionThreshold: 3, milestones: {}, amendments: [], revisions: [], owner: '', due: '', status: 'Not started', planned: null, loaded: null, validated: null, notes: '', revision: 0, updated: '' };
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
  const data = { name: clean('name'), clientContact: clean('clientContact'), owner: clean('owner'), module: clean('module'), scope: clean('scope'), status: clean('status'), due: clean('due'), notes: clean('notes') };
  if (!data.name || data.name.length > 120 || data.owner.length > 100 || data.clientContact.length > 150 || data.notes.length > 2000 || !modules.includes(data.module) || !allowedScopes.includes(data.scope) || !statuses.includes(data.status)) return json({ error: 'Check the object name, module, scope, status and field lengths.' }, 400);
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
      const raisedBy = typeof entry.raisedBy === 'string' ? entry.raisedBy.trim() : '';
      const resolved = entry.resolved ?? '';
      const plannedDays = entry.plannedDays === undefined || entry.plannedDays === null || entry.plannedDays === '' ? null : Number(entry.plannedDays);
      if (raisedBy.length > 100 || (resolved && (!validDate(resolved) || resolved < entry.date || resolved > workflow.today())) ||
          (plannedDays !== null && (!Number.isInteger(plannedDays) || plannedDays < 1 || plannedDays > 366))) {
        return json({ error: 'Check the revision owner, planned days and resolution date.' }, 400);
      }
      history.push({ date: entry.date, details, raisedBy, resolved, plannedDays });
    }
    data[key] = history;
  }
  const threshold = input.revisionThreshold === undefined || input.revisionThreshold === '' ? 3 : Number(input.revisionThreshold);
  if (!Number.isInteger(threshold) || threshold < 0 || threshold > 200) return json({ error: 'Enter a revision threshold between 0 and 200.' }, 400);
  data.revisionThreshold = threshold;
  for (const field of ['planned', 'loaded', 'validated']) {
    const count = input[field];
    if (count !== null && (!Number.isSafeInteger(count) || count < 0 || count > 1000000000)) return json({ error: 'Enter whole record counts of 0 to 1,000,000,000.' }, 400);
    data[field] = count;
  }
  if (data.validated !== null && data.loaded !== null && data.validated > data.loaded) return json({ error: 'Validated records cannot exceed loaded records.' }, 400);
  const id = input.id || crypto.randomUUID();
  const revision = input.revision;
  if (typeof id !== 'string' || !/^[a-z0-9-]{1,70}$/.test(id) || !Number.isSafeInteger(revision) || revision < 0) return json({ error: 'Invalid entry revision.' }, 400);
  if (input.workflow !== undefined && input.workflow !== null) {
    try { data.workflow = workflow.calculate(input.workflow); }
    catch (error) { return json({ error: error.message }, 400); }
  }
  if (revision > 0) {
    const { results } = await env.DB.prepare('SELECT data FROM tracker_entries WHERE phase = ? AND id = ?').bind(phase, id).all();
    const previous = results[0] ? JSON.parse(results[0].data) : {};
    if (previous.workflow && !data.workflow) data.workflow = previous.workflow;
    if (!Object.hasOwn(input, 'clientContact')) data.clientContact = previous.clientContact ?? '';
    if (previous.workflow?.baseline) {
      const snapshot = flow => JSON.stringify([flow.start, flow.workdays, flow.holidays, flow.stages.map(stage => [stage.mode,stage.plannedStart,stage.plannedEnd,stage.plannedDays])]);
      data.workflow.baseline = previous.workflow.baseline;
      data.workflow.planChanges = previous.workflow.planChanges ?? [];
      if (snapshot(previous.workflow) !== snapshot(data.workflow)) {
        const reason = clean('planReason');
        if (!reason || reason.length > 500) return json({ error: 'Enter a reason to change this approved plan.' }, 400);
        data.workflow.planChanges = [...data.workflow.planChanges, { date:new Date().toISOString(), reason }].slice(-100);
      }
    }
  }
  if (data.workflow && env.TRACKER_HAS_EVIDENCE) {
    for (const [index, category, label] of [[0, 'template', 'template'], [6, 'confirmation', 'client confirmation']]) {
      if (data.workflow.stages[index].status === 'Completed' && !await env.TRACKER_HAS_EVIDENCE(phase, id, category)) {
        return json({ error: 'Save the item and attach its ' + label + ' under Files before completing ' + stageNames[index] + '.' }, 400);
      }
    }
  }
  if (input.approvePlan === true && data.workflow && !data.workflow.baseline) {
    if (!data.workflow.stages.every(stage => stage.plannedEnd || stage.status === 'Not Required')) return json({ error: 'Plan every stage before saving the baseline.' }, 400);
    data.workflow.baseline = { date:new Date().toISOString(), start:data.workflow.start, workdays:data.workflow.workdays,
      holidays:data.workflow.holidays, stages:data.workflow.stages.map(({plannedStart,plannedEnd,plannedDays}) => ({plannedStart,plannedEnd,plannedDays})) };
  }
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
[hidden]{display:none!important}.stage-editor{margin:10px 0}.stage-result,.plan-message{font-size:.875rem;margin:8px 0 0!important}.plan-message{color:#963c32}.workdays,.stage-strip{display:flex;flex-wrap:wrap;gap:5px}.workday{display:flex;gap:3px;align-items:center;padding:4px 8px;border:1px solid var(--line);border-radius:7px}.stage-strip{margin-top:6px}.stage-cell{display:inline-grid;place-items:center;font-size:.8rem;min-width:23px;height:22px;border-radius:4px;background:#edf1ef}.stage-cell.active{background:#e8f0fc;color:#224c85}.stage-cell.done{background:#dff4e6;color:#166544}.stage-cell.blocked{background:#fce9e6;color:#963c32}.stage-cell.ready{background:#fbf0d3;color:#755011}details.workflow{padding:10px 0}details.workflow summary{font-weight:750;cursor:pointer}details.workflow .fields{margin-top:9px}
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
<label>Owner<input name="owner" maxlength="100"></label><label>Client contact<input name="clientContact" maxlength="150"></label><label>Due date<input name="due" type="date"></label>
<label class="wide">Status<select name="status" required></select></label>
<div class="counts"><label>Planned<input name="planned" type="number" min="0" max="1000000000"></label><label>Loaded<input name="loaded" type="number" min="0" max="1000000000"></label><label>Validated<input name="validated" type="number" min="0" max="1000000000"></label></div>
<details class="wide workflow" id="workflow-box"><summary>Seven-stage plan and progress</summary>
<div class="fields"><label>Item start date<input id="item-start" type="date"></label><label>Holidays<textarea id="working-holidays" rows="2" placeholder="YYYY-MM-DD, one per line"></textarea></label>
<div class="wide"><strong>Working days</strong><div class="workdays" id="workdays"></div></div></div>
<div id="stage-plan"></div><div class="fields"><label class="workday" id="approve-plan-label"><input type="checkbox" id="approve-plan">Save this plan as the baseline</label>
<label class="wide" id="plan-reason-label" hidden>Reason for a plan change<input maxlength="500" id="plan-reason"></label></div>
<p id="baseline-summary" class="stage-result"></p><p id="stage-plan-message" class="plan-message" role="status"></p></details>
<fieldset class="wide"><legend>File milestones</legend><div id="milestone-fields" class="fields"></div></fieldset>
<fieldset class="wide"><legend>Received-file revisions · Stage 3</legend><div id="amendments-entries"></div><button type="button" class="btn" id="amendments-add">+ Add received-file revision</button></fieldset>
<fieldset class="wide"><legend>Post-upload revisions · Stage 6</legend><div id="revisions-entries"></div><button type="button" class="btn" id="revisions-add">+ Add post-upload revision</button></fieldset>
<label class="wide">At-risk revision threshold<input name="revisionThreshold" type="number" min="0" max="200"></label>
<label class="wide">Notes, blockers or sign-off reference<textarea name="notes" rows="3" maxlength="2000"></textarea></label>
</div><p id="form-error" role="alert"></p><div class="actions"><button type="button" id="cancel" class="btn">Cancel</button><button id="save" class="btn primary">Save changes</button></div></form></dialog>
<script>
const options = ${JSON.stringify({ modules, scopes: project?.scopes ?? scopes, statuses, blank, phaseNames, milestoneLabels: labels, historyLabels, stageNames, stageStatuses, kind, projectId: project?.id ?? '', projectSlug: project ? project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'project' : 'kandetiya' }).replaceAll('<', '\\u003c')};
const workflow = (${stageTools.toString()})(options.stageNames,options.stageStatuses);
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
  const dateLabel = node('label','Date raised');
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
  const extra = node('div','','fields wide');
  for (const [key, label, type] of [['raisedBy','Raised by','text'],['plannedDays','Planned working days','number'],['resolved','Date resolved','date']]) {
    const field = stageField(label,type);
    field.input.dataset.revisionField = key;
    field.input.value = entry[key] ?? '';
    if (type === 'text') field.input.maxLength = 100;
    if (type === 'number') { field.input.min = 1; field.input.max = 366; }
    extra.append(field.label);
  }
  const remove = node('button','Remove','btn');
  remove.type = 'button';
  remove.onclick = () => {
    row.remove();
    el(key + '-add').disabled = false;
    el(key + '-add').focus();
  };
  row.append(dateLabel,detailsLabel,remove,extra);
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
const planner = el('stage-plan');
const stageRows = [];
const weekdays = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
for (const [index, day] of weekdays.entries()) {
  const label = node('label',day,'workday');
  const box = node('input','');
  box.type = 'checkbox';
  box.value = index;
  label.prepend(box);
  el('workdays').append(label);
}
function stageField(labelText, type, values) {
  const label = node('label',labelText);
  const input = node(type === 'select' ? 'select' : 'input','');
  if (type === 'select') for (const value of values) input.add(new Option(Array.isArray(value) ? value[1] : value, Array.isArray(value) ? value[0] : value));
  else input.type = type;
  label.append(input);
  return { label,input };
}
for (const [index, name] of options.stageNames.entries()) {
  const row = node('fieldset','','stage-editor');
  row.append(node('legend', (index+1) + '. ' + name));
  const fields = {
    status:stageField('Status','select',options.stageStatuses.filter(value => value !== 'Not Required' || [2,5].includes(index))),
    mode:stageField('Plan by','select',[['days','Working days'],['end','Planned end date']]),
    plannedDays:stageField('Planned days','number'),
    plannedEnd:stageField('Planned end date','date'),
    actualStart:stageField('Actual start','date'),
    actualEnd:stageField('Actual completion','date'),
    notes:stageField('Remarks','text')
  };
  fields.plannedDays.input.min = 1;
  fields.plannedDays.input.max = 366;
  fields.notes.input.maxLength = 1000;
  fields.notes.label.className = 'wide';
  const grid = node('div','','fields');
  for (const field of Object.values(fields)) grid.append(field.label);
  const result = node('p','','stage-result');
  row.append(grid,result);
  planner.append(row);
  stageRows.push({ fields,result });
}
function workflowInput() {
  const holidays = el('working-holidays').value.split(/[\s,]+/).filter(Boolean);
  const workdays = Array.from(el('workdays').querySelectorAll(':checked'), box => Number(box.value));
  return { start:el('item-start').value, workdays, holidays, stages:stageRows.map(row =>
    Object.fromEntries(Object.entries(row.fields).map(([key, field]) => [key, field.input.value]))) };
}
function refreshPlan() {
  for (const row of stageRows) {
    row.fields.plannedDays.label.hidden = row.fields.mode.input.value !== 'days';
    row.fields.plannedEnd.label.hidden = row.fields.mode.input.value !== 'end';
    row.result.textContent = '';
  }
  try {
    const plan = workflow.calculate(workflowInput());
    el('stage-plan-message').textContent = '';
    plan.stages.forEach((stage,index) => {
      const parts = [];
      if (stage.plannedEnd) parts.push('Plan ' + stage.plannedStart + ' to ' + stage.plannedEnd + ' · ' + stage.plannedDays + ' working days');
      if (stage.actualDays !== null) parts.push(stage.actualDays + ' actual working days');
      if (stage.elapsedDays !== null) parts.push(stage.elapsedDays + ' working days elapsed');
      if (stage.remainingDays !== null) parts.push(stage.remainingDays + ' working days remaining');
      if (stage.variance !== null) parts.push('Variance ' + (stage.variance > 0 ? '+' : '') + stage.variance + ' days');
      const baseline = editing?.workflow?.baseline?.stages?.[index];
      if (baseline?.plannedEnd) parts.push('Baseline due ' + baseline.plannedEnd);
      stageRows[index].result.textContent = parts.join(' · ');
    });
    return plan;
  } catch (error) {
    el('stage-plan-message').textContent = error.message;
    return null;
  }
}
el('workflow-box').addEventListener('input',refreshPlan);
function openWorkflow(item) {
  const flow = item.workflow;
  el('item-start').value = flow?.start ?? '';
  el('working-holidays').value = (flow?.holidays ?? []).join('\n');
  for (const box of el('workdays').querySelectorAll('input')) box.checked = (flow?.workdays ?? [1,2,3,4,5]).includes(Number(box.value));
  const values = flow?.stages ?? workflow.blank();
  for (const [index, row] of stageRows.entries()) for (const [key, field] of Object.entries(row.fields)) field.input.value = values[index][key] ?? '';
  el('approve-plan').checked = false;
  el('approve-plan-label').hidden = Boolean(flow?.baseline);
  el('plan-reason-label').hidden = !flow?.baseline;
  el('plan-reason').value = '';
  el('baseline-summary').textContent = flow?.baseline ? 'Baseline saved ' + flow.baseline.date.slice(0,10) +
    (flow.planChanges?.length ? ' · Last plan change: ' + flow.planChanges.at(-1).reason : '') : '';
  refreshPlan();
}

function render() {
  const today = localToday();
  const overdue = item => workflow.summary(item.workflow,today).overdue || (item.due && item.due < today && item.status !== 'Signed off');
  const receiptOverdue = item => item.milestones.expectedReceipt && item.milestones.expectedReceipt < today && !item.milestones.actualReceipt;
  const signed = entries.filter(item => item.workflow ? workflow.summary(item.workflow,today).complete : item.status === 'Signed off').length;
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
    if (item.workflow) {
      const info = workflow.summary(item.workflow,today);
      journey.append(node('div',info.current + ' · ' + info.percent + '%'));
      const strip = node('div','','stage-strip');
      for (const [index, stage] of item.workflow.stages.entries()) {
        const done = ['Completed','Not Required'].includes(stage.status);
        const color = done ? 'done' : stage.plannedEnd && stage.plannedEnd < today ? 'blocked' :
          stage.status === 'On Hold' ? 'ready' : stage.status === 'In Progress' ? 'active' : '';
        const badge = node('span', String(index+1), 'stage-cell ' + color);
        const detail = [options.stageNames[index], stage.status, stage.plannedEnd ? 'Plan due ' + stage.plannedEnd : '', stage.actualEnd ? 'Completed ' + stage.actualEnd : ''].filter(Boolean).join(' · ');
        badge.title = detail;
        badge.setAttribute('aria-label',detail);
        strip.append(badge);
      }
      journey.append(strip);
    }
    const m = item.milestones;
    const next = [
      [m.confirmed, 'Confirmed'],
      [m.sentForConfirmation, 'Sent for confirmation'],
      [m.uploaded, 'Uploaded'],
      [m.actualReceipt, 'Received'],
      [m.templateShared, 'Template shared']
    ].find(([date]) => date);
    if (!item.workflow || next) journey.append(node('div', next ? next[1] + ' · ' + next[0] : '—'));
    if (m.expectedReceipt && !m.actualReceipt) journey.append(node('small','Receipt due ' + m.expectedReceipt,receiptOverdue(item) ? 'date-late' : ''));
    if (item.amendments.length || item.revisions.length) {
      const total = item.amendments.length + item.revisions.length;
      journey.append(node('small', 'Stage 3: ' + item.amendments.length + ' · Stage 6: ' + item.revisions.length + ' · Total: ' + total,
        total > item.revisionThreshold ? 'date-late' : ''));
      if (total > item.revisionThreshold) journey.append(node('small','Revision threshold exceeded','date-late'));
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
  el('workflow-box').open = Boolean(item.workflow);
  openWorkflow(item);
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
      details: row.querySelector('textarea').value,
      ...Object.fromEntries(Array.from(row.querySelectorAll('[data-revision-field]'), input => [input.dataset.revisionField,input.value]))
    }));
  }
  if (editing.workflow || el('workflow-box').open) {
    if (!refreshPlan()) {
      el('workflow-box').open = true;
      el('form-error').textContent = el('stage-plan-message').textContent;
      return;
    }
    input.workflow = workflowInput();
    input.approvePlan = el('approve-plan').checked;
    input.planReason = el('plan-reason').value;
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
  const headings = ['Phase','Data object','Module','Organization','Owner','Client contact','Status','Due date','Planned','Loaded','Validated',...Object.values(options.milestoneLabels).map(label => label + ' date'),'Amendments','Revisions','Notes','Updated UTC','Current stage','Completion %',
    ...options.stageNames.flatMap(name => ['Status','Planned start','Planned end','Working days','Actual start','Actual completion','Actual working days','Variance'].map(field => name + ' ' + field))];
  const rows = filtered.map(item => [options.phaseNames[phase],item.name,item.module,item.scope,item.owner,item.clientContact,item.status,item.due,item.planned,item.loaded,item.validated,
    ...Object.keys(options.milestoneLabels).map(key => item.milestones[key]),
    ...Object.keys(options.historyLabels).map(key => item[key].map(entry => entry.date + ' · ' + entry.details + (entry.raisedBy ? ' · ' + entry.raisedBy : '') + (entry.plannedDays ? ' · Plan ' + entry.plannedDays + ' working days' : '') + (entry.resolved ? ' · Resolved ' + entry.resolved : '')).join('\n')),
    item.notes,item.updated,workflow.summary(item.workflow).current,workflow.summary(item.workflow).percent,
    ...(item.workflow?.stages ?? workflow.blank()).flatMap(stage => [stage.status,stage.plannedStart,stage.plannedEnd,stage.plannedDays,stage.actualStart,stage.actualEnd,stage.actualDays,stage.variance])]);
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
