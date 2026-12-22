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

const nullableText = { type: ['string', 'null'] };
const complexity = record({
  scope: text,
  time: nullableText,
  timeReason: text,
  space: nullableText,
  spaceReason: text,
  optimization: nullableText,
});

function reviewSchema(mode) {
  const fields = {
    summary: text,
    issues: { type: 'array', items: issue },
    strengths: { type: 'array', items: text },
    complexity,
  };
  if (mode === 'full') fields.improvedCode = text;
  if (mode === 'lineEdits') {
    const number = { type: 'integer' };
    return record({ edits: { type: 'array', items: record({
      startLine: number, endLine: number, firstLine: text, lastLine: text, after: text,
    }) } });
  }
  if (mode === 'edits' || mode === 'editsOnly' || mode === 'findings') {
    fields.edits = { type: 'array', items: record({ before: text, after: text }) };
    if (mode === 'editsOnly') return record({ edits: fields.edits });
  }
  return record(fields);
}

module.exports = { initialReviewMode, reviewSchema };
