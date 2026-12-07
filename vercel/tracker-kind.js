const tables = {
  master: { entries: 'tracker_project_entries', attachments: 'tracker_attachments' },
  opening: { entries: 'tracker_opening_entries', attachments: 'tracker_opening_attachments' }
};

export function trackerKind(url) {
  const kind = url.searchParams.get('tracker') ?? 'master';
  return Object.hasOwn(tables, kind) ? kind : null;
}

export function trackerTables(kind) {
  return tables[kind];
}
