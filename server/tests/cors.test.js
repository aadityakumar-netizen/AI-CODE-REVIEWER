const isAllowedOrigin = require('../src/config/cors');
const live = 'https://ai-code-reviewer-beta-five.vercel.app';
const preview = 'https://ai-code-reviewer-git-feat-d53696-adityahorizon04-2959s-projects.vercel.app';
const config = { nodeEnv: 'production', corsOrigin: live };
test('only explicitly configured production origins are allowed', () => {
  expect(isAllowedOrigin(live, config)).toBe(true);
  expect(isAllowedOrigin(preview, config)).toBe(false);
  expect(isAllowedOrigin(preview, { ...config, corsPreviewOrigins: preview })).toBe(true);
});
test('unrelated hosted sites and lookalike origins stay blocked', () => {
  for (const origin of ['https://unrelated.vercel.app', live + '.example.com', 'http://localhost:5173', 'null'])
    expect(isAllowedOrigin(origin, config)).toBe(false);
});
test('additional exact preview origins may be configured without authorizing wildcards', () => {
  const custom = { ...config, corsPreviewOrigins: 'https://first.example.com, https://second.example.com' };
  expect(isAllowedOrigin('https://first.example.com', custom)).toBe(true);
  expect(isAllowedOrigin('https://second.example.com', custom)).toBe(true);
  expect(isAllowedOrigin('https://third.example.com', custom)).toBe(false);
});
test('local development and no-Origin API calls still work', () => {
  expect(isAllowedOrigin('http://localhost:5173', { ...config, nodeEnv: 'development' })).toBe(true);
  expect(isAllowedOrigin(undefined, config)).toBe(true);
});
