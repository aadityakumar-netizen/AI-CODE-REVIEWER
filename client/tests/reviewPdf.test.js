import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import test from 'node:test';
import { createReviewReport } from '../src/utils/reviewReport.js';
import { createReviewPdf, PdfFontCoverageError } from '../src/utils/reviewPdf.js';
import { PDFDocument } from 'pdf-lib';

async function fonts() {
  const root = new URL('../node_modules/dejavu-fonts-ttf/ttf/',import.meta.url);
  return {
    regular: await fs.readFile(new URL('DejaVuSans.ttf',root)),
    bold: await fs.readFile(new URL('DejaVuSans-Bold.ttf',root)),
    mono: await fs.readFile(new URL('DejaVuSansMono.ttf',root)),
  };
}

const review = {
  guest:true,language:'javascript',score:82,summary:'A contextual review with café and Ω.',
  scoreBreakdown:{correctness:90,security:82,performance:78,maintainability:76,quality:84},
  issues:[{title:'A long finding',severity:'high',type:'security',source:'ai',line:1,explanation:'Details '.repeat(100),suggestion:'Validate incoming data'}],
  sourceCode:'const important = "ORIGINAL";\n' + 'const line = "a";\n'.repeat(180) + 'const longText = "'+'x'.repeat(900)+'";\n',
  improvedCode:'const improved = true;\n',
};

test('generates a PDF with real pages, Unicode font embedding and paginated long code', async () => {
  const bytes = await createReviewPdf(createReviewReport(review,null,{includeOriginal:true,includeSuggested:true}),await fonts());
  assert.equal(Buffer.from(bytes.subarray(0,5)).toString(),'%PDF-');
  const doc = await PDFDocument.load(bytes);
  assert.ok(doc.getPageCount() >= 4);
  assert.equal(doc.getTitle(),'AI Code Reviewer — Code review report');
  assert.ok(bytes.length > 5000);
});

test('fails safely rather than silently dropping unsupported glyphs', async () => {
  const r = createReviewReport({...review,summary:'Unsupported: 漢字'},null,{});
  await assert.rejects(createReviewPdf(r,await fonts()), PdfFontCoverageError);
});
