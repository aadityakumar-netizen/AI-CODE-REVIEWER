// Rank only familiar bounds in one variable. A second independent input
// can change the ordering, so keep those expressions side by side.
const orders = [
  /^1$/,
  /^log\(?([a-z])\)?$/i,
  /^(?:sqrt|√)\(?([a-z])\)?$/i,
  /^([a-z])$/i,
  /^([a-zA-Z])[*·×]?log\(?\1\)?$/,
  /^([a-zA-Z])(?:\^2|²)$/,
  /^([a-zA-Z])(?:\^3|³)$/,
  /^2\^([a-zA-Z])$/,
  /^([a-zA-Z])!$/,
];

function order(bound) {
  const expression = bound.slice(2, -1).replaceAll(' ', '');
  for (const [rank, pattern] of orders.entries()) {
    const match = pattern.exec(expression);
    if (match) return { rank, variable: match[1] };
  }
}

export function compareGrowth(before, after) {
  if (!before || !after) return null;
  if (before === after) return 'same';
  const a = order(before);
  const b = order(after);
  if (!a || !b || (a.variable && b.variable && a.variable !== b.variable)) return null;
  if (a.rank === b.rank) return 'same';
  return b.rank < a.rank ? 'lower' : 'higher';
}
