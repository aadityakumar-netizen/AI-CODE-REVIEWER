import { Link } from 'react-router-dom';
import { sampleFor } from '../utils/editorDraft';
import './LandingPage.css';

const sample = { language: 'javascript', sourceCode: sampleFor('javascript') };
function ProductPreview() {
  return <div className="landing-preview" aria-label="Illustrative code review example">
    <div className="preview-top"><span><i/> example.js</span><span>Example review</span></div>
    <div className="preview-code">
      <pre><code><span className="preview-line"><span>1</span><em>function</em> total(prices) {'{'}</span>
        <span className="preview-line"><span>2</span>  <em>let</em> result = 0;</span>
        <span className="preview-line preview-highlight"><span>3</span>  <em>for</em> (let i = 0; i {'<='} prices.length; i++) {'{'}</span>
        <span className="preview-line"><span>4</span>    result += prices[i];</span>
        <span className="preview-line"><span>5</span>  {'}'}</span>
        <span className="preview-line"><span>6</span>  <em>return</em> result;</span>
        <span className="preview-line"><span>7</span>{'}'}</span>
      </code></pre>
    </div>
    <div className="preview-result">
      <div className="preview-result-label"><strong>Hybrid review</strong><span>Illustrative finding</span></div>
      <div className="preview-finding"><span className="preview-severity">Correctness</span><strong>Off-by-one loop boundary</strong><p>Line 3 accesses an element beyond the array. The result can become NaN.</p></div>
      <div className="preview-fix"><code><del>i &lt;= prices.length</del></code><code><ins>i &lt; prices.length</ins></code></div>
    </div>
  </div>;
}
const features = [
  { symbol:'≋', title:'Hybrid code analysis', description:'Static checks for JavaScript, TypeScript and Python, combined with contextual AI recommendations.', link:'/review', action:'Open reviewer' },
  { symbol:'⑂', title:'GitHub pull requests', description:'Import public source files or configure automatic reviews of changes in your repository.', link:'/github', action:'Explore GitHub integration' },
  { symbol:'⌘', title:'Review inside VS Code', description:'Get findings for your selected code or entire file without leaving your development environment.', link:'/vscode', action:'Get the extension' },
];
export default function LandingPage() {
  return <div className="landing-page">
    <section className="landing-hero">
      <div className="landing-intro">
        <p className="landing-kicker"><span/>Static analysis meets contextual AI</p>
        <h1>Better code starts with a <em>better review.</em></h1>
        <p className="landing-description">Find bugs, understand the reasoning, and improve your code with actionable feedback — from your browser, GitHub, or VS Code.</p>
        <div className="landing-actions"><Link className="landing-primary" to="/review">Start a free review <span aria-hidden="true">→</span></Link><Link className="landing-secondary" to="/review" state={sample}>Try sample code</Link></div>
        <p className="landing-guest">No account needed to start · Limited free guest reviews daily</p>
        <ul className="landing-languages" aria-label="Supported languages">{['JavaScript','TypeScript','Python','Java','C++','Go'].map(name=><li key={name}>{name}</li>)}</ul>
      </div>
      <ProductPreview/>
    </section>
    <section className="landing-features" aria-labelledby="landing-features-title">
      <div className="landing-section-title"><h2 id="landing-features-title">A reviewer that fits your workflow</h2><p>Use the same review workflow wherever you write code.</p></div>
      <div className="landing-feature-grid">{features.map(feature=><article className="landing-feature" key={feature.link}>
        <span className="landing-feature-icon" aria-hidden="true">{feature.symbol}</span><h3>{feature.title}</h3><p>{feature.description}</p><Link to={feature.link}>{feature.action} <span aria-hidden="true">→</span></Link>
      </article>)}</div>
    </section>
    <section className="landing-workflow" aria-labelledby="landing-workflow-title">
      <div><h2 id="landing-workflow-title">From feedback to progress</h2><p>Review, revise and compare. Keep control of every change.</p><Link className="landing-secondary" to="/review" state={sample}>Explore the review workspace</Link></div>
      <ol className="landing-steps"><li><strong>Submit a snippet or file</strong><span>Choose your language or import a supported source file.</span></li><li><strong>Inspect actionable findings</strong><span>Review scores, explanations, complexity estimates and suggested changes.</span></li><li><strong>Revise and track</strong><span>Compare review reports, export results and track saved review trends with an account.</span></li></ol>
    </section>
    <section className="landing-bottom"><div><h2>Ready to review your code?</h2><p>Try a guest review or sign up to keep your history. Reviews are advisory; test changes before use.</p></div><Link to="/review" className="landing-primary">Open code reviewer <span aria-hidden="true">→</span></Link></section>
    <footer className="landing-footer"><Link to="/home">AI Code Reviewer</Link><div><Link to="/github">GitHub integration</Link><Link to="/vscode">VS Code</Link><Link to="/review">Review</Link></div></footer>
  </div>;
}
