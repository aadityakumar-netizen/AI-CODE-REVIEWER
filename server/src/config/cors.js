// Only explicitly configured, exact origins are allowed.
function isAllowedOrigin(origin, { nodeEnv, corsOrigin, corsPreviewOrigins = '' }) {
  if (!origin) return true;
  if (nodeEnv === 'development' && /^https?:\/\/localhost:\d+$/.test(origin)) return true;

  const origins = new Set([
    corsOrigin,
    ...corsPreviewOrigins.split(',').map(value => value.trim()).filter(Boolean),
  ]);
  return origins.has(origin);
}

module.exports = isAllowedOrigin;
