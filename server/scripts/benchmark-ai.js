// Opt-in run against the configured provider. This dataset is synthetic and
// intentionally small. Never use account code or production DB data here.
const cases = require('../tests/fixtures/ai-evaluation.json');

function evaluateCase(fixture, review) {
  const findings = (review.issues || []).filter(issue => issue.source === 'ai');
  const used = new Set();
  let topicMatches = 0, locatedMatches = 0;
  for (const expected of fixture.expected) {
    const candidates = findings.map((issue,i) => {
      const text = `${issue.title || ''} ${issue.explanation || ''}`.toLowerCase();
      return {issue,i,topic:issue.type === expected.type && expected.terms.some(term => text.includes(term)),
        located:issue.evidenceStatus === 'matched' && expected.lines.includes(issue.line)};
    }).filter(entry => entry.topic && !used.has(entry.i)).sort((a,b) => Number(b.located)-Number(a.located));
    if (candidates.length) {
      topicMatches++;
      const match = candidates[0];
      used.add(match.i);
      if (match.located) locatedMatches++;
    }
  }
  return {id:fixture.id,expected:fixture.expected.length,topicMatches,locatedMatches,
    additionalFindings:findings.length-used.size};
}

async function main(args) {
  if (!args.includes('--live')) {
    console.log('No AI requests made. To evaluate the configured provider, use npm run benchmark:ai -- --live --limit 4. This sends synthetic snippets, one request per case; results require human interpretation.');
    return;
  }
  const numberOption = (name, fallback, min, max) => {
    const i = args.indexOf(name);
    if (i < 0) return fallback;
    const n = Number(args[i+1]);
    if (!Number.isInteger(n) || n < min || n > max) throw new Error('Invalid ' + name);
    return n;
  };
  const offset = numberOption('--offset',0,0,cases.length-1);
  const limit = numberOption('--limit',4,1,cases.length);
  const selected = cases.slice(offset,offset+limit);
  const { generateReview } = require('../src/services/aiReviewService');
  let completed = 0, failed = 0;
  const totals = {expected:0,topicMatches:0,locatedMatches:0,additionalFindings:0};
  for (const fixture of selected) {
    try {
      const result = await generateReview({language:fixture.language,sourceCode:fixture.sourceCode,singleAttempt:true});
      const evaluation = evaluateCase(fixture,result);
      console.log(JSON.stringify(evaluation));
      for (const key of Object.keys(totals)) totals[key] += evaluation[key];
      completed++;
    } catch (error) {
      failed++;
      // No raw provider errors, response text, keys or code in output.
      console.log(JSON.stringify({id:fixture.id,error:'Review request failed',status:Number.isInteger(error.statusCode)?error.statusCode:null}));
      if (error.statusCode === 429) break;
    }
  }
  console.log(JSON.stringify({attempted:completed+failed,completed,failed,notAttempted:selected.length-completed-failed,...totals,
    scope:'Synthetic examples, heuristic topic matching and verified locations; additional findings need manual assessment. Not a real-world accuracy or false-positive estimate.'},null,2));
  if (failed) process.exitCode=1;
}
if (require.main === module) main(process.argv.slice(2)).catch(() => {console.error('Benchmark could not run. Check options and provider configuration.');process.exitCode=1;});
module.exports = { evaluateCase };
