import { readFileSync, statSync } from 'node:fs';

function read(path) {
  if (statSync(path).size > 2_000_000) throw Error('input exceeds 2 MB');
  return JSON.parse(readFileSync(path, 'utf8'));
}
const sorted = xs => [...xs].sort();
const valid = s => typeof s === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(s);
function sections(list, label) {
  if (!Array.isArray(list) || list.length > 500) throw Error(label + ' must be a section array (at most 500)');
  const map = new Map();
  for (const s of list) {
    if (!s || !valid(s.id) || !valid(s.rev) || !Array.isArray(s.inherits) ||
        s.inherits.some(d => !valid(d)) || new Set(s.inherits).size !== s.inherits.length)
      throw Error(label + ': invalid section');
    if (map.has(s.id)) throw Error(label + ': duplicate section ' + s.id);
    map.set(s.id, { rev: s.rev, inherits: sorted(s.inherits) });
  }
  const visited = new Set(), stack = new Set();
  function visit(id) {
    if (stack.has(id)) throw Error(label + ': inheritance cycle at ' + id);
    if (visited.has(id)) return;
    const s = map.get(id);
    if (!s) throw Error(label + ': missing section ' + id);
    stack.add(id);
    for (const d of s.inherits) visit(d);
    stack.delete(id);
    visited.add(id);
  }
  for (const id of sorted(map.keys())) visit(id);
  return map;
}
function audit(input) {
  const base = sections(input?.baseline, 'baseline'), next = sections(input?.candidate, 'candidate');
  if (!Array.isArray(input.approvals) || input.approvals.length > 500) throw Error('invalid approvals array');
  const approvals = new Map();
  for (const a of input.approvals) {
    if (!a || !valid(a.id) || !valid(a.rev) || !base.has(a.id) || approvals.has(a.id))
      throw Error('invalid or duplicate approval');
    approvals.set(a.id, a.rev);
  }
  const direct = new Map();
  for (const id of sorted(next.keys())) {
    const old = base.get(id), cur = next.get(id), reasons = [];
    if (!old) reasons.push('section_added');
    else {
      if (old.rev !== cur.rev) reasons.push('revision_changed');
      if (JSON.stringify(old.inherits) !== JSON.stringify(cur.inherits)) reasons.push('inheritance_changed');
    }
    if (reasons.length) direct.set(id, reasons);
  }
  const results = sorted(next.keys()).map(id => {
    const reasons = [...(direct.get(id) ?? [])];
    if (!approvals.has(id)) reasons.push('missing_approval');
    else if (approvals.get(id) !== base.get(id)?.rev) reasons.push('approval_revision_mismatch');
    // Breadth-first search chooses the shortest witness; sorting selects a stable tie.
    const queue = [[id]], seen = new Set([id]), inheritedChanges = [];
    for (let i = 0; i < queue.length; i++) {
      const path = queue[i], last = path.at(-1);
      for (const dep of next.get(last).inherits) {
        if (seen.has(dep)) continue;
        seen.add(dep);
        const via = [...path, dep];
        if (direct.has(dep)) inheritedChanges.push({ section: dep, path: via, reasons: direct.get(dep) });
        queue.push(via);
      }
    }
    inheritedChanges.sort((a, b) => a.section < b.section ? -1 : 1);
    const status = reasons.length || inheritedChanges.length ? 'review_required' : 'approval_carried';
    return { id, status, reasons, inheritedChanges };
  });
  return {
    sections: results,
    removed: sorted(base.keys()).filter(id => !next.has(id)),
    reviewRequired: results.filter(s => s.status === 'review_required').length,
  };
}
try {
  const [file, mode, ...rest] = process.argv.slice(2);
  if (!file || (mode && mode !== '--strict') || rest.length) throw Error('usage: node delta.mjs INPUT.json [--strict]');
  const report = audit(read(file));
  console.log(JSON.stringify(report, null, 2));
  process.exitCode = mode === '--strict' && (report.reviewRequired || report.removed.length) ? 1 : 0;
} catch (error) {
  console.error('document-review-delta: ' + error.message);
  process.exitCode = 2;
}
