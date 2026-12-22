const env = require('../../config/env');
const { reviewSchema } = require('../reviewFormat');
const { hasCompleteSuggestion } = require('../suggestionComparison');
const ReviewError = require('../reviewError');

async function complete(prompt, { mode = 'full', timeoutMs = 90000, compare = false } = {}) {
  if (!env.geminiApiKey) throw new ReviewError('The AI service is not configured.', 503);

  const model = env.geminiModel;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const generationConfig = {
    temperature: 0,
    maxOutputTokens: 8000,
    responseMimeType: mode === 'code' ? 'text/plain' : 'application/json',
  };
  if (mode !== 'code') generationConfig.responseJsonSchema = reviewSchema(mode, compare);
  if (model.startsWith('gemini-2.5-')) {
    generationConfig.thinkingConfig = { thinkingBudget: mode === 'findings' ? 1024 : 2048 };
  }

  const signal = AbortSignal.timeout(timeoutMs);
  let response, data;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.geminiApiKey },
      signal,
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig,
      }),
    });
    data = await response.json().catch(error => {
      if (signal.aborted) throw error;
      return null;
    });
  } catch {
    if (signal.aborted) {
      throw new ReviewError('The AI review timed out. Try a smaller section or retry later.', 504, true);
    }
    throw new ReviewError('Could not reach the AI service. Please try again later.', 503, true);
  }

  if (!response.ok) {
    if (response.status === 429) {
      throw new ReviewError('The AI service has reached its usage limit. Please try again later.', 429);
    }
    if (response.status === 413 || (response.status === 400 &&
        /input token|context length|too (large|long)|token count/i.test(data?.error?.message || ''))) {
      throw new ReviewError('This file exceeds the AI input limit. Review a smaller section.', 413);
    }
    if (response.status >= 500) {
      throw new ReviewError('The AI service is temporarily unavailable. Please try again later.', 503, true);
    }
    throw new ReviewError(`Gemini rejected the request (HTTP ${response.status}). Check the model configuration.`);
  }

  const candidate = data?.candidates?.[0];
  if (data?.promptFeedback?.blockReason || (candidate?.finishReason && !['STOP', 'MAX_TOKENS'].includes(candidate.finishReason))) {
    throw new ReviewError('Gemini could not complete a review for this submission.', 422);
  }
  const result = candidate?.content?.parts
    ?.filter(part => !part.thought)
    .map(part => part.text || '')
    .join('').trim();
  if (candidate?.finishReason === 'MAX_TOKENS' && !hasCompleteSuggestion(result, mode)) {
    throw new ReviewError('The AI response was too long. Try reviewing a smaller section.', 502, true);
  }
  if (!result) throw new ReviewError('The AI returned an empty review. Please try again.', 502, true);
  return result;
}

module.exports = { complete };
