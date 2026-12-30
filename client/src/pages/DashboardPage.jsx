import LoadingState from '../components/LoadingState';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getReviewAnalytics } from '../services/reviewService';
import { languageLabel, modeLabel, categoryLabel, scoreLabel, deltaLabel, periodLabel } from '../utils/analyticsFormatting';
import './DashboardPage.css';

const DEFAULT_FILTERS = { range:'all', language:'all', mode:'all' };
const SEVERITIES = ['critical','high','medium','low','unknown'];
const LANGUAGES = ['javascript','typescript','python','c++','java','go'];
const MODES = ['hybrid-findings','ai-heuristics','legacy'];

function Stat({ label, value, note }) {
  return <div className="stat-card"><span>{label}</span><strong>{value}</strong><small>{note}</small></div>;
}

function CardHeading({ title, description, children }) {
  return <div className="card-heading"><div><h2>{title}</h2>{description && <p>{description}</p>}</div>{children}</div>;
}

function Empty({ children }) { return <p className="dashboard-empty-text">{children}</p>; }

function ScoreTrend({ trend }) {
  const { points, granularity, periodsOmitted } = trend;
  const unit = granularity === 'day' ? 'day' : granularity === 'week' ? 'week' : 'month';
  return <section className="dashboard-card score-trend">
    <CardHeading title="Review score trend" description={`Average score by ${unit} (UTC). Only periods with saved reviews are shown.`} />
    {!points.length ? <Empty>No scored reviews in this selection.</Empty> : <figure className="trend-figure">
      <div className="trend-chart">
        <div className="trend-axis" aria-hidden="true"><span>100</span><span>50</span><span>0</span></div>
        <div className="trend-scroll" tabIndex={0} role="region" aria-label="Score trend periods, scroll horizontally to see more">
          <div className="trend-bars" style={{gridTemplateColumns:`repeat(${points.length}, minmax(48px, 1fr))`}}>
            {points.map(point => <div className="trend-column" key={point.period}
              aria-label={`${periodLabel(point.period,granularity)}: score ${point.averageScore} out of 100, ${point.reviewCount} reviews`}
              title={`${point.period} · ${point.reviewCount} scored reviews · average ${scoreLabel(point.averageScore)}`}>
              <div className="trend-plot">
                <div className="trend-bar" style={{height:`${point.averageScore}%`}}>
                  <span className={`trend-value ${point.averageScore >= 18 ? 'trend-value-inside' : ''}`}>{point.averageScore}</span>
                </div>
              </div>
              <div className="trend-date">{periodLabel(point.period,granularity)}</div>
              <small>{point.reviewCount} {point.reviewCount === 1 ? 'review' : 'reviews'}</small>
            </div>)}
          </div>
        </div>
      </div>
      <figcaption>{periodsOmitted ? `Latest ${points.length} active periods shown; ${periodsOmitted} older periods omitted. ` : ''}
        {points.length === 1 ? 'More reviewed code over time will reveal trends. ' : ''}
        This chart may mix languages and scoring methods. Use the comparable progress table below for matched comparisons.</figcaption>
    </figure>}
  </section>;
}

function FindingsOverview({ data }) {
  return <section className="dashboard-card">
    <CardHeading title="Finding severity" description="Count of stored findings, not confirmed defects." />
    <div className="severity-total"><strong>{data.summary.highPriorityFindings}</strong><span>High or critical findings</span></div>
    {SEVERITIES.filter(key=>data.severity[key] || key!=='unknown').map(key=><div className="metric-row" key={key}>
      <div className="metric-label"><span>{key}</span><strong>{data.severity[key]}</strong></div>
      <div className="metric-track"><span className={`severity-${key}`} style={{width:`${data.summary.findingCount ? data.severity[key]/data.summary.findingCount*100 : 0}%`}}/></div>
    </div>)}
    <div className="finding-source-list">
      {[['static','Static rules'],['ai','AI findings'],['legacy','Source not recorded']].filter(([key])=>key!=='legacy'||data.sources[key]>0).map(([key,label])=>
        <div key={key}><span>{label}</span><strong>{data.sources[key]}</strong></div>)}
    </div>
  </section>;
}

function RecurringIssues({ data }) {
  return <section className="dashboard-card">
    <CardHeading title="Recurring issues" description="Ranked by the number of distinct reviews affected, not repeated flags in one file." />
    {!data.typeCounts.length ? <Empty>No issues were reported in these reviews.</Empty> : data.typeCounts.map(item=>
      <div className="recurrence-row" key={item.key}>
        <div className="metric-label"><span>{categoryLabel(item.key)}</span><strong>{item.reviewsAffected} / {data.summary.reviewCount} reviews</strong></div>
        <div className="metric-track"><span style={{width:`${item.affectedPercent}%`}}/></div>
        <div className="recurrence-note"><span>{item.findings} {item.findings === 1 ? 'finding' : 'findings'} · {item.affectedPercent}% of reviews</span>{item.reviewsAffected >= 2 && <span className="recurring-label">Recurring</span>}</div>
      </div>
    )}
    <div className="static-rule-section">
      <h3>Repeated static rules</h3>
      {data.recurringRules.length ? data.recurringRules.map(rule=><div className="rule-row" key={rule.key}>
        <div><strong>{rule.label}</strong><code>{rule.key}</code></div><span>{rule.reviewsAffected} reviews</span>
      </div>) : <Empty>No specific static rule has appeared in two or more of these reviews.</Empty>}
    </div>
  </section>;
}

function Recommendations({ recommendations }) {
  return <section className="dashboard-card learning-panel">
    <CardHeading title="Your learning priorities" description="Targeted practice suggestions derived from your actual findings. No additional AI request."/>
    {recommendations.length ? <div className="learning-grid">{recommendations.map(item=>
      <article className="learning-item" key={item.kind+item.key}>
        <span className={`learning-evidence ${item.recurring ? 'learning-recurring' : ''}`}>{item.recurring ? 'Recurring · ' : ''}{item.reviewsAffected} {item.reviewsAffected === 1 ? 'review' : 'reviews'} · {item.findings} {item.findings === 1 ? 'finding' : 'findings'}</span>
        <h3>{item.title}</h3>
        <p>{item.action}</p>
        {item.kind === 'rule' && <code>{item.key}</code>}
      </article>)}</div> : <Empty>No learning priorities from these findings yet. Review different kinds of code for a more useful picture.</Empty>}
  </section>;
}

function Progress({ rows }) {
  return <section className="dashboard-card">
    <CardHeading title="Comparable progress" description="Compare recent and previous review-score averages within the same language and scoring method." />
    {!rows.length ? <Empty>No reviews to compare.</Empty> : <div className="progress-table-wrap">
      <table className="progress-table">
        <thead><tr><th>Language / method</th><th>Reviews</th><th>Average</th><th>Recent vs previous</th></tr></thead>
        <tbody>{rows.map(row=><tr key={row.language+row.mode}>
          <td><strong>{languageLabel(row.language)}</strong><small>{modeLabel(row.mode)}</small></td>
          <td>{row.reviewCount}</td>
          <td>{scoreLabel(row.averageScore)}</td>
          <td>{row.sampleSize ? <>
            <strong className={row.delta>0?'positive-delta':row.delta<0?'negative-delta':''}>{deltaLabel(row.delta)}</strong>
            <small>{row.currentAverage} vs {row.previousAverage} · {row.sampleSize} each</small>
          </> : <small>Need 6 comparable scored reviews</small>}</td>
        </tr>)}</tbody>
      </table>
    </div>}
    <p className="dashboard-note">A higher score can reflect an easier snippet, AI variability or a different code sample; it is not proof of skill improvement. Comparison uses up to five recent and five preceding reviews, with at least three in each group.</p>
  </section>;
}

function QualityOverview({ data }) {
  return <section className="dashboard-card">
    <CardHeading title="Quality overview" description="Average score by review category."/>
    {data.quality.map(item=><div className="metric-row" key={item.key}>
      <div className="metric-label"><span>{categoryLabel(item.key)}</span><strong>{Number.isFinite(item.average)?item.average:'—'}</strong></div>
      <div className="metric-track"><span style={{width:`${item.average ?? 0}%`}}/></div>
    </div>)}
    <div className="static-rule-section">
      <h3>Language activity</h3>
      {data.languages.map(item=><div key={item.language} className="breakdown-row"><span>{languageLabel(item.language)}</span><strong>{item.count}</strong></div>)}
    </div>
  </section>;
}

function RecentReviews({ rows }) {
  return <section className="dashboard-card">
    <CardHeading title="Recent reviews" description="Open a saved review to inspect the full findings."><Link to="/history">View history →</Link></CardHeading>
    {rows.length ? rows.map(row=><Link className="recent-row" to={`/history?review=${encodeURIComponent(row.id)}`} key={row.id}>
      <span><b>{languageLabel(row.language)}</b><small>{row.createdAt ? new Date(row.createdAt).toLocaleString() : 'Unknown date'} · {modeLabel(row.mode)}</small></span><strong>{scoreLabel(row.score)}</strong>
    </Link>) : <Empty>No saved reviews yet.</Empty>}
  </section>;
}

function DashboardPage() {
  const [filters,setFilters] = useState(DEFAULT_FILTERS);
  const [revision,setRevision] = useState(0);
  const [data,setData] = useState(null);
  const [status,setStatus] = useState('loading');
  const [error,setError] = useState('');

  useEffect(()=>{
    let current = true;
    const controller = new AbortController();
    getReviewAnalytics(filters,controller.signal)
      .then(response=>{if(current){setData(response.data);setStatus('ready');}})
      .catch(err=>{if(current){setError(err.message);setStatus('error');}});
    return ()=>{current=false;controller.abort();};
  },[filters,revision]);

  function changeFilter(key,value) {
    if(filters[key]===value) return;
    setStatus('loading');setError('');setData(null);
    setFilters(old=>({...old,[key]:value}));
  }
  function resetFilters() {
    setStatus('loading');setError('');setData(null);
    setFilters({...DEFAULT_FILTERS});
  }
  function refresh() {
    setStatus('loading');setError('');setData(null);setRevision(previous=>previous+1);
  }
  const hasFilters = Object.keys(DEFAULT_FILTERS).some(key=>filters[key]!==DEFAULT_FILTERS[key]);

  return <div className="dashboard-page">
    <header className="dashboard-header">
      <div><h1>Developer analytics</h1><p className="dashboard-subtitle">Understand recurring findings, track review scores, and focus your learning.</p></div>
      <div className="dashboard-actions"><Link className="dashboard-secondary-button" to="/history">View history</Link><Link className="dashboard-primary-button" to="/review">New review</Link></div>
    </header>
    <div className="analytics-filters" aria-label="Analytics filters">
      <label>Date range<select aria-label="Date range" value={filters.range} onChange={event=>changeFilter('range',event.target.value)}>
        <option value="all">All time</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option>
      </select></label>
      <label>Language<select aria-label="Language" value={filters.language} onChange={event=>changeFilter('language',event.target.value)}>
        <option value="all">All languages</option>{LANGUAGES.map(language=><option key={language} value={language}>{languageLabel(language)}</option>)}
      </select></label>
      <label>Scoring method<select aria-label="Scoring method" value={filters.mode} onChange={event=>changeFilter('mode',event.target.value)}>
        <option value="all">All methods</option>{MODES.map(mode=><option key={mode} value={mode}>{modeLabel(mode)}</option>)}
      </select></label>
      <div className="analytics-filter-actions">
        <button className="dashboard-secondary-button" type="button" onClick={refresh} disabled={status==='loading'}>Refresh</button>
        {hasFilters && <button className="dashboard-secondary-button" type="button" onClick={resetFilters}>Clear filters</button>}
      </div>
    </div>
    {status==='loading' && <LoadingState label="Loading developer analytics…" variant="analytics" />}
    {status==='error' && <div className="dashboard-state dashboard-error" role="alert"><p>{error || 'Could not load analytics.'}</p><button type="button" className="dashboard-secondary-button" onClick={refresh}>Try again</button></div>}
    {status==='ready' && data && (data.summary.reviewCount === 0 ? <section className="dashboard-state dashboard-empty">
      <h2>{hasFilters ? 'No matching reviews' : 'Your learning dashboard starts with a review'}</h2>
      <p>{hasFilters ? 'Try a different date range, language or scoring method.' : 'Review code on the website or in VS Code to build your private analytics over time.'}</p>
      {!hasFilters && <div className="dashboard-actions"><Link className="dashboard-primary-button" to="/review">Start a review</Link></div>}
    </section> : <>
      {data.coverage.truncated && <p className="analytics-notice" role="status">Showing the latest {data.coverage.limit.toLocaleString()} matching saved reviews. Older reviews are excluded from these metrics.</p>}
      <section className="dashboard-stats">
        <Stat label="Saved reviews" value={data.summary.reviewCount} note={`${data.modes['hybrid-findings']} hybrid reviews`}/>
        <Stat label="Average score" value={scoreLabel(data.summary.averageScore)} note={`${data.summary.scoredReviews} scored reviews`}/>
        <Stat label="Best score" value={scoreLabel(data.summary.bestScore)} note="Within selected filters"/>
        <Stat label="Findings per review" value={data.summary.findingsPerReview ?? '—'} note={`${data.summary.findingCount} total findings`}/>
      </section>
      <div className="dashboard-grid dashboard-overview-grid"><ScoreTrend trend={data.trend}/><FindingsOverview data={data}/></div>
      <Recommendations recommendations={data.recommendations}/>
      <div className="dashboard-grid"><RecurringIssues data={data}/><QualityOverview data={data}/></div>
      <Progress rows={data.progress}/>
      <RecentReviews rows={data.recent}/>
    </>)}
    <footer className="analytics-footer">Private to your account. Includes saved website and VS Code reviews only; guest and automatic pull request reviews are not saved in History. Analytics are computed from existing review metadata, without another AI call.</footer>
  </div>;
}

export default DashboardPage;
