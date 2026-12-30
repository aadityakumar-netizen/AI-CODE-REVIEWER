// Monaco's legacy line-change ranges are inclusive. An empty range has a
// zero end, with its start indicating the number of lines before insertion.
function toRange(start, end, count) {
  if (!Number.isInteger(start) || !Number.isInteger(end)) return null;
  if (end === 0) return start >= 0 && start <= count ? [start, start] : null;
  if (start < 1 || end < start || end > count) return null;
  return [start - 1, end];
}

const lines = text => text.split(/\r\n|\r|\n/);
function sameLines(a, as, ae, b, bs, be) {
  if (ae - as !== be - bs) return false;
  for (let i = 0; i < ae - as; i++) if (a[as + i] !== b[bs + i]) return false;
  return true;
}

// Check that ALL unchanged spans actually match before allowing selection.
// A timed-out/incomplete/non-monotonic diff must never silently drop edits.
export function createChangePlan(sourceCode, improvedCode, changes) {
  if (typeof sourceCode !== 'string' || typeof improvedCode !== 'string' ||
      !Array.isArray(changes) || changes.length > 500) return null;
  const endings = new Set(sourceCode.match(/\r\n|\r|\n/g) || []);
  // A line-block comparison cannot preserve arbitrary mixed separators.
  if (endings.size > 1) return null;
  const original = lines(sourceCode);
  const modified = lines(improvedCode);
  const blocks = [];
  let priorOriginal = 0, priorModified = 0;
  for (const change of changes) {
    if (!change) return null;
    const a = toRange(change.originalStartLineNumber, change.originalEndLineNumber, original.length);
    const b = toRange(change.modifiedStartLineNumber, change.modifiedEndLineNumber, modified.length);
    if (!a || !b || a[0] < priorOriginal || b[0] < priorModified ||
        (a[0] === a[1] && b[0] === b[1]) ||
        !sameLines(original, priorOriginal, a[0], modified, priorModified, b[0])) return null;
    const removed = a[1] - a[0], added = b[1] - b[0];
    if (sameLines(original, a[0], a[1], modified, b[0], b[1])) return null;
    blocks.push({
      id: blocks.length,
      originalStart: a[0], originalEnd: a[1],
      modifiedStart: b[0], modifiedEnd: b[1],
      removed, added,
    });
    priorOriginal = a[1];
    priorModified = b[1];
  }
  if (!sameLines(original, priorOriginal, original.length, modified, priorModified, modified.length)) return null;
  return { sourceCode, improvedCode, original, modified, blocks, eol: endings.values().next().value || '\n' };
}

export function selectedDraft(plan, ids) {
  if (!plan) return null;
  const chosen = new Set(ids);
  const selected = plan.blocks.filter(block => chosen.has(block.id));
  if (!selected.length) return plan.sourceCode;
  // The endpoints retain the original and complete suggestion byte for byte,
  // including line endings, final newline, indentation and BOM.
  if (selected.length === plan.blocks.length) return plan.improvedCode;
  const parts = [];
  // Avoid spreading an arbitrarily large number of lines as arguments.
  const append = (list, start, end) => {
    for (let i = start; i < end; i++) parts.push(list[i]);
  };
  let cursor = 0;
  for (const block of selected) {
    append(plan.original, cursor, block.originalStart);
    append(plan.modified, block.modifiedStart, block.modifiedEnd);
    cursor = block.originalEnd;
  }
  append(plan.original, cursor, plan.original.length);
  return parts.join(plan.eol);
}

function lineLabel(start, end) {
  return end === start + 1 ? `line ${start + 1}` : `lines ${start + 1}–${end}`;
}
export function changeLabel(block) {
  if (!block.removed) return block.originalStart ? `Insert after line ${block.originalStart}` : 'Insert at beginning';
  return `${block.added ? 'Replace' : 'Remove'} ${lineLabel(block.originalStart, block.originalEnd)}`;
}
