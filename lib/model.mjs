// All counts are non-negative safe integers. The size caps keep even transient
// Bellman-Ford values exact when the measurements contradict one another.
export function requireThat(condition, message) {
  if (!condition) throw new Error(message);
}

export function fields(object, names, label) {
  requireThat(object && typeof object === 'object' && !Array.isArray(object)
    && Object.keys(object).length === names.length
    && names.every(key => Object.hasOwn(object, key)),
  label + ' needs exactly ' + names.join(', '));
}

export function integer(value, min, max, label) {
  requireThat(Number.isSafeInteger(value) && value >= min && value <= max,
    label + ' must be an integer from ' + min + ' to ' + max);
}

function interval(object, n, label) {
  integer(object.from, 0, n - 1, label + '.from');
  integer(object.to, object.from + 1, n, label + '.to');
}

export function validate(doc) {
  fields(doc, ['metric','start','minutes','slots','target','rows'], 'Report');
  requireThat(typeof doc.metric === 'string' && /^[a-z][a-z0-9_]{0,39}$/.test(doc.metric),
    'Use one metric name in lowercase ASCII, digits or underscores');
  requireThat(typeof doc.start === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/.test(doc.start)
    && Number.isFinite(Date.parse(doc.start))
    && new Date(doc.start).toISOString() === doc.start.slice(0,-1) + ':00.000Z',
    'start must be a real UTC minute in YYYY-MM-DDTHH:MMZ');
  integer(doc.minutes, 1, 1440, 'minutes');
  integer(doc.slots, 1, 96, 'slots');
  requireThat(new Date(Date.parse(doc.start) + doc.minutes * doc.slots * 60000).getUTCFullYear() < 10000,
    'The final slot must fit a four-digit UTC year');
  fields(doc.target, ['from','to','limit'], 'target');
  interval(doc.target, doc.slots, 'target');
  integer(doc.target.limit, 0, 1_000_000_000, 'limit');
  requireThat(Array.isArray(doc.rows) && doc.rows.length <= 256, 'Use 0 to 256 reports');
  const ids = new Set();
  for (const row of doc.rows) {
    fields(row, ['id','from','to','min','max'], 'Reading');
    requireThat(typeof row.id === 'string' && /^[A-Z][A-Z0-9_-]{0,19}$/.test(row.id),
      'Use a short reading ID starting with A-Z');
    requireThat(!ids.has(row.id), 'Duplicate reading ID ' + row.id);
    ids.add(row.id);
    interval(row, doc.slots, row.id);
    integer(row.min, 0, 1_000_000_000, row.id + '.min');
    integer(row.max, row.min, 1_000_000_000, row.id + '.max');
  }
  return doc;
}

export function timestamp(doc, slot) {
  const ms = Date.parse(doc.start) + slot * doc.minutes * 60_000;
  return new Date(ms).toISOString().slice(0, 16) + 'Z';
}

export function total(counts, interval) {
  return counts.slice(interval.from, interval.to).reduce((n,x) => n + x, 0);
}
