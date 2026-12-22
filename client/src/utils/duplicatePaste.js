// Compare without changing the pasted text. Keep indentation and internal
// whitespace significant, including spaces inside strings.
function comparableCode(text) {
  return text.replace(/\r\n?/g, '\n').replace(/^(?:[ \t]*\n)+/, '').trimEnd();
}

export function isDuplicatePaste(current, incoming) {
  if (!current || !incoming) return false;
  const code = comparableCode(incoming);
  return code !== '' && code === comparableCode(current);
}
