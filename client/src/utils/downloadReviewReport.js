import { findingDetails } from './reviewReport.js';

export function downloadReportFile(contents, mime, filename) {
  const blob = new Blob([contents], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  try { link.click(); }
  finally {
    link.remove();
    // Give the browser time to resolve the Blob in its download process.
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
}

export async function downloadReviewPdf(report, filename, stillActive = () => true) {
  const [{ createReviewPdf }, regular, bold, mono] = await Promise.all([
    import('./reviewPdf.js'),
    import('dejavu-fonts-ttf/ttf/DejaVuSans.ttf?url'),
    import('dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf?url'),
    import('dejavu-fonts-ttf/ttf/DejaVuSansMono.ttf?url'),
  ]);
  const load = async url => {
    const response = await fetch(url);
    if (!response.ok) throw new Error('Could not load the report fonts.');
    return response.arrayBuffer();
  };
  const [r,b,m] = await Promise.all([load(regular.default), load(bold.default), load(mono.default)]);
  if (!stillActive()) return false;
  const bytes = await createReviewPdf(report, {regular:r, bold:b, mono:m});
  if (!stillActive()) return false;
  downloadReportFile(bytes, 'application/pdf', filename);
  return true;
}

// Native print fallback supports the browser's wider font repertoire. Only
// textContent is used: code or model output never becomes an executable DOM.
export function printReviewReport(report) {
  const frame = document.createElement('iframe');
  frame.title = 'Printable review report';
  frame.setAttribute('aria-hidden', 'true');
  Object.assign(frame.style, { position: 'fixed', left: '-10000px', top: '0', width: '794px', height: '1123px', border: '0' });
  document.body.appendChild(frame);
  const cleanup = () => frame.remove();
  try {
    const doc = frame.contentDocument;
    const win = frame.contentWindow;
    if (!doc?.body || !win) throw new Error('Print preview is unavailable.');
    doc.title = 'AI Code Reviewer — Code review report';
    const style = doc.createElement('style');
    style.textContent = '@page {size:A4;margin:16mm} body{font:11pt/1.5 system-ui,sans-serif;color:#192030;margin:0} h1{font-size:23pt;margin:0 0 4mm} h2{font-size:15pt;border-top:1px solid #c9ced5;padding-top:3mm;break-after:avoid;margin-top:6mm} h3{font-size:12pt;break-after:avoid} p{margin:1.5mm 0;overflow-wrap:anywhere} .brand{color:#96600e;font-size:10pt;font-weight:bold;letter-spacing:.04em} .metrics{font-weight:bold;background:#f1f2f4;padding:3mm} pre{white-space:pre-wrap;overflow-wrap:anywhere;font:9pt/1.45 monospace;background:#f5f6f8;padding:2mm;tab-size:4} .note{color:#495567;font-size:9pt}';
    doc.head.appendChild(style);
    function add(tag, value, className) {
      const node = doc.createElement(tag);
      node.textContent = value;
      if (className) node.className = className;
      doc.body.appendChild(node);
    }
    add('p','AI CODE REVIEWER','brand');
    add('h1',report.title);
    add('p',`${report.language} · ${report.reviewType}`);
    add('p',`Review date: ${report.reviewDate || 'Not recorded'} · Exported: ${report.exportDate || 'Not recorded'}`);
    add('p',`Overall score: ${report.overallScore} · Findings: ${report.findings} · High priority: ${report.highPriority}`,'metrics');
    for (const section of report.sections) {
      add('h2',section.title);
      for (const block of section.blocks) {
        if (block.kind === 'text') add('p',block.text);
        else if (block.kind === 'field') add('p',`${block.name}: ${block.value}`);
        else if (block.kind === 'score') add('p',`${block.name}: ${block.value === null ? 'Not recorded' : block.value + '/100'}`);
        else if (block.kind === 'finding') {
          add('h3',`${block.index}. ${block.title}`);
          for (const [name,value] of findingDetails(block)) add('p',`${name}: ${value}`);
        } else if (block.kind === 'code') add('pre',block.text);
      }
    }
    add('h2','Review limitations');
    add('p',report.footerNote,'note');
    win.addEventListener('afterprint', cleanup, {once:true});
    win.focus();
    win.print();
    // Some engines do not notify afterprint; avoid leaving report content
    // mounted indefinitely. Native print remains user-controlled.
    setTimeout(cleanup, 300000);
  } catch (err) { cleanup(); throw err; }
}
