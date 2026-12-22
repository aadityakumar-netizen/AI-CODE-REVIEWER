const env = require('../../config/env');
const ReviewError = require('../reviewError');
const { hasCompleteSuggestion } = require('../suggestionComparison');

async function complete(prompt, { mode = 'full', timeoutMs = 180000 } = {}) {
  const signal = AbortSignal.timeout(timeoutMs);

  try {
    const response = await fetch(`${env.ollamaBaseUrl}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        model: env.ollamaModel,
        prompt,
        stream: false,
        format: mode === 'code' ? undefined : 'json',
        options: {
          temperature: 0,
          num_predict: mode === 'findings' ? 1200 : 4096,
        },
      }),
    });

    if (!response.ok) {
      throw new ReviewError(`Ollama request failed (HTTP ${response.status}).`, 502, response.status >= 500);
    }

    const data = await response.json();
    const result = typeof data.response === 'string' ? data.response.trim() : '';

    if (!result || (data.done_reason === 'length' && !hasCompleteSuggestion(result, mode))) {
      throw new ReviewError('Ollama could not finish the review. Try a smaller section.', 502, true);
    }

    return result;
  } catch (error) {
    if (signal.aborted) {
      throw new ReviewError('Ollama timed out. Try reviewing a smaller section.', 504, true);
    }

    if (error instanceof ReviewError) throw error;
    throw new ReviewError('Could not reach Ollama. Check that it is running.', 503);
  }
}

module.exports = { complete };
