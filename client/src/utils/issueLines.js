const levels = ['low', 'medium', 'high', 'critical'];
const colors = ['#71b9ff', '#f2c94c', '#ffac63', '#ff7c8d'];

export function hasIssueLine(line, lineCount) {
  return Number.isInteger(line) && line >= 1 && line <= lineCount;
}

// Keep one marker per source line. Multiple findings share a tooltip, with
// the most severe one determining the color.
export function issueDecorations(issues, model, activeLine) {
  const lines = new Map();
  for (const issue of issues) {
    if (!hasIssueLine(issue.line, model.getLineCount())) continue;
    if (!lines.has(issue.line)) lines.set(issue.line, []);
    lines.get(issue.line).push(issue);
  }

  return Array.from(lines, ([line, findings]) => {
    const rank = findings.reduce((max, issue) => Math.max(max, levels.indexOf(issue.severity)), 0);
    const level = 'mark-' + levels[rank];
    // Render model text as an indented code block, never as clickable Markdown.
    const hover = {
      value: findings.map(issue =>
        '    ' + (issue.severity + ' · ' + issue.title).replace(/[\r\n]+/g, ' ')
      ).join('\n'),
    };
    return {
      range: {
        startLineNumber: line, startColumn: 1,
        endLineNumber: line, endColumn: model.getLineMaxColumn(line),
      },
      options: {
        isWholeLine: true,
        className: 'review-line ' + level + (line === activeLine ? ' mark-active' : ''),
        linesDecorationsClassName: 'review-gutter ' + level,
        lineNumberClassName: 'review-number ' + level,
        hoverMessage: hover,
        lineNumberHoverMessage: hover,
        overviewRuler: { color: colors[rank] },
      },
    };
  });
}

// Textareas normalize Windows and Mac line endings to LF.
export function plainLineRange(value, line) {
  const lines = value.split('\n');
  if (!hasIssueLine(line, lines.length)) return null;
  let start = 0;
  for (let i = 0; i < line - 1; i++) start += lines[i].length + 1;
  return [start, start + lines[line - 1].length];
}
