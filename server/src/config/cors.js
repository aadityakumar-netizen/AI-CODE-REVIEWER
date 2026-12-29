// Production always honors the configured frontend origin. Allow the exact,
// verified Vercel branch preview for this installation, rather than wildcard
// *.vercel.app (which would also allow unrelated projects).
const liveFrontend = 'https://ai-code-reviewer-beta-five.vercel.app';
const guestPreview = 'https://ai-code-reviewer-git-feat-d53696-adityahorizon04-2959s-projects.vercel.app';

function isAllowedOrigin(origin, { nodeEnv, corsOrigin, corsPreviewOrigins = '' }) {
  if (!origin) return true;
  if (nodeEnv === 'development' && /^https?:\/\/localhost:\d+$/.test(origin)) return true;

  const origins = new Set([
    corsOrigin,
    ...corsPreviewOrigins.split(',').map(value => value.trim()).filter(Boolean),
  ]);
  if (corsOrigin === liveFrontend) origins.add(guestPreview);
  return origins.has(origin);
}

module.exports = isAllowedOrigin;
