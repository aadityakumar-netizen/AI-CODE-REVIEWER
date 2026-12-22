// Monaco uses inclusive ranges. An end line of zero means that side is
// empty, including when an insertion starts at the top of the file.
function lineCount(start, end) {
  return end === 0 ? 0 : end - start + 1;
}

export function changeStats(changes) {
  let removed = 0;
  let added = 0;
  for (const change of changes) {
    removed += lineCount(change.originalStartLineNumber, change.originalEndLineNumber);
    added += lineCount(change.modifiedStartLineNumber, change.modifiedEndLineNumber);
  }
  return { blocks: changes.length, removed, added };
}
