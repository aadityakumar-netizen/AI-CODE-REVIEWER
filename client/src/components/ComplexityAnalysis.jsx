import { Link, useMatch } from 'react-router-dom';
import { LANGUAGE_LABELS } from '../utils/languageMismatch';
import './ComplexityAnalysis.css';

function ComplexityAnalysis({ review }) {
  const inHistory = useMatch('/history');
  const { complexity, language, sourceCode } = review;

  if (!complexity?.scope) {
    const canReopen = inHistory && sourceCode && Object.hasOwn(LANGUAGE_LABELS, language);
    return (
      <section className="complexity" aria-label="Time and space complexity">
        <h2>Time &amp; space complexity</h2>
        <p className="complexity-empty">
          {inHistory ? 'No estimates were saved with this review.' : 'The AI could not estimate complexity for this snippet.'}
          {canReopen && (
            <Link to="/" state={{ language, sourceCode }}>Open in Review</Link>
          )}
        </p>
      </section>
    );
  }

  const { scope, time, timeReason, space, spaceReason, optimization } = complexity;
  return (
    <section className="complexity" aria-label="Time and space complexity">
      <div className="complexity-heading">
        <h2>Time &amp; space complexity</h2>
        <span>AI estimate</span>
      </div>
      <div className="complexity-panel">
        <p className="complexity-scope">{scope}</p>
        <dl className="complexity-metrics">
          <div>
            <dt>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />
              </svg>
              Worst-case time
            </dt>
            <dd>
              <strong>{time || 'Unknown'}</strong>
              {timeReason}
            </dd>
          </div>
          <div>
            <dt>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="m12 3 10 5-10 5L2 8l10-5Zm-10 9 10 5 10-5M2 16l10 5 10-5" />
              </svg>
              Auxiliary space
            </dt>
            <dd>
              <strong>{space || 'Unknown'}</strong>
              {spaceReason}
            </dd>
          </div>
        </dl>
        {optimization && (
          <div className="complexity-tip">
            <h3>Optimization</h3>
            <p>{optimization}</p>
          </div>
        )}
      </div>
    </section>
  );
}

export default ComplexityAnalysis;
