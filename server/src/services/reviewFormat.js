// Keep the entire input in context. Above this size a full rewrite can
// consume most of the model's output budget before it closes the JSON.
function initialReviewMode(sourceCode) {
  return sourceCode.length > 6000 || sourceCode.split('\n', 181).length > 180
    ? 'edits'
    : 'full';
}

function record(properties) {
  return { type: 'object', properties, required: Object.keys(properties), additionalProperties: false };
}

const text = { type: 'string' };
const issue = record({
  type: { type: 'string', enum: ['bug', 'security', 'performance', 'style'] },
  severity: { type: 'string', enum: ['low', 'medium', 'high', 'critical'] },
  line: { type: ['integer', 'null'] },
  title: text,
  explanation: text,
  suggestion: text,
});

function reviewSchema(mode) {
  const fields = {
    summary: text,
    issues: { type: 'array', items: issue },
    strengths: { type: 'array', items: text },
  };
  if (mode === 'full') fields.improvedCode = text;
  if (mode === 'edits' || mode === 'editsOnly') {
    fields.edits = { type: 'array', items: record({ before: text, after: text }) };
    if (mode === 'editsOnly') return record({ edits: fields.edits });
  }
  return record(fields);
}

// Only build a suggested copy if every edit has one unambiguous location
// in the original. Applying from the end keeps earlier offsets stable.
function applySuggestedEdits(source, edits) {
  if (!Array.isArray(edits) || !edits.length || edits.length > 5) return '';

  const changes = [];
  for (const edit of edits) {
    if (typeof edit?.before !== 'string' || typeof edit.after !== 'string') return '';
    const { before, after } = edit;
    if (!before.trim() || before === after || before.length + after.length > 2400) return '';
    const start = source.indexOf(before);
    if (start < 0 || start !== source.lastIndexOf(before)) return '';
    changes.push({ start, end: start + before.length, after });
  }

  let result = source;
  let boundary = source.length;
  for (const { start, end, after } of changes.sort((a, b) => b.start - a.start)) {
    if (end > boundary) return '';
    result = result.slice(0, start) + after + result.slice(end);
    boundary = start;
  }
  return result;
}

module.exports = { initialReviewMode, reviewSchema, applySuggestedEdits };
