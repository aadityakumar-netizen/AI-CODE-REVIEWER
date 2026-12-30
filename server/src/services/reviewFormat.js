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
  evidence: { type: ['string', 'null'] },
  title: text,
  explanation: text,
  suggestion: text,
});

const nullableText = { type: ['string', 'null'] };
const bounds = {
  scope: text,
  time: nullableText,
  timeReason: text,
  space: nullableText,
  spaceReason: text,
};
const complexity = record({ ...bounds, optimization: nullableText });
const suggestedComplexity = record(bounds);

function reviewSchema(mode, compare = false) {
  const suggestionOnly = mode === 'editsOnly' || mode === 'lineEdits';
  const fields = suggestionOnly ? {} : {
    summary: text,
    issues: { type: 'array', items: issue },
    strengths: { type: 'array', items: text },
    complexity,
  };
  if (mode === 'full') {
    fields.improvedCode = text;
  } else if (mode === 'lineEdits') {
    const number = { type: 'integer' };
    fields.edits = { type: 'array', items: record({
      startLine: number, endLine: number, firstLine: text, lastLine: text, after: text,
    }) };
  } else {
    fields.edits = { type: 'array', items: record({ before: text, after: text }) };
  }
  // Keep this last so an incomplete estimate cannot cost us a complete fix.
  if (!suggestionOnly || compare) fields.suggestedComplexity = suggestedComplexity;
  return record(fields);
}

module.exports = { initialReviewMode, reviewSchema };
