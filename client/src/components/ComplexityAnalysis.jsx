import { Link, useMatch } from 'react-router-dom';
import { LANGUAGE_LABELS } from '../utils/languageMismatch';
import { compareGrowth } from '../utils/compareGrowth';
import './ComplexityAnalysis.css';

const metrics = [
  { key: 'time', label: 'Worst-case time', icon: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></> },
  { key: 'space', label: 'Auxiliary space', icon: <path d="m12 3 10 5-10 5L2 8l10-5Zm-10 9 10 5 10-5M2 16l10 5 10-5" /> },
];
const labels = { lower: 'Lower growth', same: 'Same growth', higher: 'Higher growth' };

function Metric({ metric }) {
  return (
    <span className="complexity-label">
      <svg viewBox="0 0 24 24" aria-hidden="true">{metric.icon}</svg>
      {metric.label}
    </span>
  );
}

function Estimate({ analysis, name }) {
  return (
    <>
      <strong>{analysis[name] || 'Unknown'}</strong>
      {analysis[name + 'Reason']}
    </>
  );
}

function Comparison({ original, suggested }) {
  return (
    <table className="complexity-comparison" aria-label="Original vs. suggested code complexity">
      <thead>
        <tr>
          <th scope="col">Before vs. after</th>
          <th scope="col">Original code</th>
          <th scope="col">Suggested code</th>
        </tr>
      </thead>
      <tbody>
        {metrics.map(metric => {
          const change = compareGrowth(original[metric.key], suggested[metric.key]);
          return (
            <tr key={metric.key}>
              <th scope="row">
                <Metric metric={metric} />
                {change && <span className={'growth ' + change}>{labels[change]}</span>}
              </th>
              <td>
                <span className="version-label">Original code</span>
                <Estimate analysis={original} name={metric.key} />
              </td>
              <td>
                <span className="version-label">Suggested code</span>
                <Estimate analysis={suggested} name={metric.key} />
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function ComplexityAnalysis({ review, suggestion }) {
  const inHistory = useMatch('/history');
  const { complexity, language, sourceCode } = review;
  const reopen = inHistory && sourceCode && Object.hasOwn(LANGUAGE_LABELS, language) && (
    <Link className="complexity-link" to="/review" state={{ language, sourceCode }}>Open in Review</Link>
  );

  if (!complexity?.scope) {
    return (
      <section className="complexity" aria-label="Time and space complexity">
        <h2>Time &amp; space complexity</h2>
        <p className="complexity-empty">
          {inHistory ? 'No estimates were saved with this review.' : 'The AI could not estimate complexity for this snippet.'}
          {reopen}
        </p>
      </section>
    );
  }

  const { improvedCode, skippedEdits, suggestedComplexity } = suggestion;
  const changed = improvedCode?.trim() && improvedCode !== sourceCode;
  const compare = changed && !skippedEdits && suggestedComplexity?.scope === complexity.scope;
  return (
    <section className="complexity" id="complexity" aria-label="Time and space complexity">
      <div className="complexity-heading">
        <h2>Time &amp; space complexity</h2>
        <span>AI estimate</span>
      </div>
      <div className="complexity-panel">
        <p className="complexity-scope">{complexity.scope}</p>
        {compare ? (
          <Comparison original={complexity} suggested={suggestedComplexity} />
        ) : (
          <>
            <dl className="complexity-metrics">
              {metrics.map(metric => (
                <div key={metric.key}>
                  <dt><Metric metric={metric} /></dt>
                  <dd><Estimate analysis={complexity} name={metric.key} /></dd>
                </div>
              ))}
            </dl>
            {changed && (
              <p className="complexity-note">
                {skippedEdits
                  ? 'Some edits were skipped. These estimates cover only the original code.'
                  : 'No matching estimate is available for the suggested code.'}
                {reopen}
              </p>
            )}
          </>
        )}
        {complexity.optimization && (
          <div className="complexity-tip">
            <h3>{compare ? 'Optimization for the original code' : 'Optimization'}</h3>
            <p>{complexity.optimization}</p>
          </div>
        )}
      </div>
    </section>
  );
}

export default ComplexityAnalysis;
