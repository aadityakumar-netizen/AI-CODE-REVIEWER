const env = require('../../config/env');
const ReviewError = require('../reviewError');
const { hasCompleteSuggestion } = require('../suggestionComparison');

const { observeProvider, ollamaUsage } = require('../observability');

async function perform(prompt, { mode = 'full', timeoutMs = 180000 }, measurement) {
  const signal = AbortSignal.timeout(timeoutMs);

  try {
    measurement.attempted = true;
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

    measurement.httpStatus = response.status;
    if (!response.ok) {
      throw new ReviewError(`Ollama request failed (HTTP ${response.status}).`, 502, response.status >= 500);
    }

    const data = await response.json();
    measurement.usage = ollamaUsage(data);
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

async function complete(prompt, options = {}) {
  return observeProvider('ollama', options.mode ?? 'full', measurement => perform(prompt, options, measurement));
}

module.exports = { complete };
