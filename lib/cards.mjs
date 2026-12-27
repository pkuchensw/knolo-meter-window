import { requireThat, validate } from './model.mjs';

export const convention = {
  id:'meter-window/v1', unit:'count', slots:'nonnegative-integers',
  windows:'half-open', clock:'UTC', limit:'inclusive', missing:'unknown',
};

const opening = 'Use only observations of the same additive counter, population, time base and revision. '
  + 'Each row covers [from,to) whole slots. Min and max are inclusive integers. '
  + 'Do not add overlapping totals or spread them evenly. Missing readings are unknown.';

const procedure = 'Treat each observation as bounds on the difference of two prefix counts. '
  + 'Check all rows for inconsistency, including rows outside the question. '
  + 'Return the smallest and largest attainable target totals with a witness for each. '
  + 'Check a telescoping inequality for each endpoint. A free slot has no finite upper bound. '
  + 'Do not answer with a single estimate when histories disagree on the limit.';

export function card(entry) {
  return [
    'Meter Window / ' + entry.token, entry.story,
    'Scope: ' + (entry.key === 'custom' ? 'Local numeric input.' : 'Synthetic counter example.'),
    opening, procedure,
    'If a known total encloses one extra slot, an exact read of that slot can resolve the count.',
    'The Knolo receipt checks retrieval. It cannot establish that a sensor was accurate.',
    'FORMAT ' + JSON.stringify(convention),
    'CASE ' + entry.key,
    'DATA ' + JSON.stringify(validate(entry.input)),
  ].join('\n') + '\n';
}

export function readCard(entry, body) {
  requireThat(typeof body === 'string', 'Missing Knolo card');
  const offset = body.indexOf('Meter Window / ');
  requireThat(offset >= 0 && body.slice(offset).trimEnd() === card(entry).trimEnd(),
    'The retrieved card differs from the requested report or policy');
  const rows = body.split('\n').filter(line => line.startsWith('DATA '));
  requireThat(rows.length === 1, 'One report per card required');
  return validate(JSON.parse(rows[0].slice(5)));
}

export function searchTerm(entry) {
  return '"' + entry.token + '"';
}
