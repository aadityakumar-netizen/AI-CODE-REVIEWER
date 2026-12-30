// Loaded on demand, not in the initial review workspace bundle.
import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { findingDetails } from './reviewReport.js';

const A4 = [595.28, 841.89];
const M = 42;
const WIDTH = A4[0] - M * 2;
const BOTTOM = 48;
const INK = rgb(.10,.12,.18);
const MUTED = rgb(.33,.37,.45);
const ACCENT = rgb(.78,.48,.07);
const PALE = rgb(.97,.95,.91);
const BORDER = rgb(.87,.89,.92);
const PAPER = rgb(.96,.97,.98);
const SEVERITY = { Critical: rgb(.66,.12,.18), High: rgb(.76,.27,.12), Medium: rgb(.69,.43,.08), Low: rgb(.12,.37,.55) };

export class PdfFontCoverageError extends Error {
  constructor() {
    super('Some characters in this report cannot be rendered reliably by the downloadable PDF fonts. Use Print / Save PDF or download Markdown to preserve them.');
    this.name = 'PdfFontCoverageError';
  }
}

function clean(value) {
  return String(value).replace(/\r\n?|\n/g, '\n').replace(/\t/g, '    ');
}

// Wrap all content, including single very long code lines, without clipping
// (and with no reliance on the DOM/canvas or an external rendering service).
function wrapText(value, font, size, width, preservesIndent = false) {
  const result = [];
  const cache = new Map();
  const charWidth = char => {
    if (!cache.has(char)) cache.set(char, font.widthOfTextAtSize(char, size));
    return cache.get(char);
  };
  for (const raw of clean(value).split('\n')) {
    const line = preservesIndent ? raw : raw.trim();
    if (!line) { result.push(''); continue; }
    let current = '', used = 0;
    // For prose, try a whole word; for source, keep every space.
    const chunks = preservesIndent ? Array.from(line) : line.match(/\s+|\S+/gu) || [];
    for (const token of chunks) {
      const chars = Array.from(token);
      const tokenWidth = chars.reduce((sum, char) => sum + charWidth(char), 0);
      if (!preservesIndent && current && used + tokenWidth > width && tokenWidth <= width && /\S/.test(token)) {
        result.push(current.trimEnd()); current = ''; used = 0;
      }
      for (const char of chars) {
        if (current && used + charWidth(char) > width) {
          result.push(preservesIndent ? current : current.trimEnd()); current = ''; used = 0;
        }
        if (!preservesIndent && !current && /\s/.test(char)) continue;
        current += char; used += charWidth(char);
      }
    }
    result.push(preservesIndent ? current : current.trimEnd());
  }
  return result;
}

export async function createReviewPdf(report, fontBytes) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const regular = await doc.embedFont(fontBytes.regular, { subset: true });
  const bold = await doc.embedFont(fontBytes.bold, { subset: true });
  const mono = await doc.embedFont(fontBytes.mono, { subset: true });
  const coverage = new Map([regular, bold, mono].map(font => [font, new Set(font.getCharacterSet())]));
  function ensureSupported(value, font) {
    const supported = coverage.get(font);
    for (const char of clean(value)) {
      if (char === '\n') continue;
      const cp = char.codePointAt(0);
      // No silent substitution for non-printing characters or unsupported glyphs.
      if (cp < 32 || (cp >= 127 && cp < 160) || !supported.has(cp)) throw new PdfFontCoverageError();
    }
  }

  doc.setTitle('AI Code Reviewer — Code review report');
  doc.setAuthor('AI Code Reviewer');
  doc.setSubject('Advisory code review findings and quality estimates');
  let page, y;
  function newPage() {
    page = doc.addPage(A4);
    const top = A4[1] - 34;
    page.drawText('AI CODE REVIEWER', { x: M, y: top, font: bold, size: 10, color: INK });
    page.drawRectangle({ x: M, y: top - 9, width: 28, height: 3, color: ACCENT });
    y = top - 28;
  }
  function need(height) {
    if (y - height < BOTTOM) newPage();
  }
  function gap(amount = 7) { y -= amount; }
  function paragraph(value, { font = regular, size = 10, color = INK, indent = 0, codeBlock = false, after = 5 } = {}) {
    ensureSupported(value, font);
    const step = size * 1.45;
    const padding = codeBlock ? 7 : 0;
    const x = M + indent;
    const width = WIDTH - indent - padding * 2 - 3;
    for (const line of wrapText(value, font, size, width, codeBlock)) {
      need(step + 3);
      if (codeBlock) page.drawRectangle({ x, y: y - step + 2, width: WIDTH - indent, height: step, color: PAPER });
      if (line) page.drawText(line, { x: x + padding, y: y - size, font, size, color });
      y -= step;
    }
    gap(after);
  }
  function heading(title) {
    need(58);
    gap(9);
    page.drawLine({ start: { x: M, y }, end: { x: A4[0] - M, y }, thickness: .8, color: BORDER });
    gap(10);
    paragraph(title, { font: bold, size: 14, color: INK, after: 7 });
  }
  function keyValue(name, value, indent = 0) {
    paragraph(`${name}: ${value}`, { size: 9.7, indent, after: 3 });
  }
  function scoreRow(block) {
    need(25);
    const valueText = block.value === null ? 'Not recorded' : `${block.value}/100`;
    page.drawText(block.name, { x: M, y: y - 11, font: regular, size: 10, color: INK });
    if (block.value !== null) {
      const x = M + 144, barWidth = WIDTH - 235;
      page.drawRectangle({ x, y: y - 10, width: barWidth, height: 6, color: BORDER });
      if (block.value) page.drawRectangle({ x, y: y - 10, width: barWidth * block.value / 100, height: 6, color: ACCENT });
    }
    page.drawText(valueText, { x: A4[0] - M - bold.widthOfTextAtSize(valueText, 10), y: y - 11, font: bold, size: 10, color: MUTED });
    gap(21);
  }

  newPage();
  paragraph(report.title, { font: bold, size: 24, after: 5 });
  paragraph(`${report.language} · ${report.reviewType}`, { size: 11, color: MUTED, after: 5 });
  keyValue('Review date', report.reviewDate || 'Not recorded');
  keyValue('Exported', report.exportDate || 'Not recorded');
  gap(5);
  const metrics = [
    ['Overall score', report.overallScore],
    ['Reported findings', String(report.findings)],
    ['High priority', String(report.highPriority)],
  ];
  const cardGap = 10;
  const cardWidth = (WIDTH - 2 * cardGap) / 3;
  metrics.forEach(([name, value], i) => {
    const x = M + i * (cardWidth + cardGap);
    page.drawRectangle({ x, y: y - 58, width: cardWidth, height: 58, color: i === 0 ? PALE : PAPER, borderColor: BORDER, borderWidth: .7 });
    page.drawText(name, { x: x + 10, y: y - 16, font: regular, size: 9, color: MUTED });
    page.drawText(value, { x: x + 10, y: y - 40, font: bold, size: value.length > 10 ? 13 : 20, color: INK });
  });
  gap(67);
  for (const section of report.sections) {
    heading(section.title);
    for (const block of section.blocks) {
      if (block.kind === 'text') paragraph(block.text);
      else if (block.kind === 'field') keyValue(block.name, block.value);
      else if (block.kind === 'score') scoreRow(block);
      else if (block.kind === 'code') {
        paragraph('Long lines wrap for readability. Use the Markdown export for source text.', { size: 8, color: MUTED });
        paragraph(block.text, { font: mono, size: 8.5, codeBlock: true, after: 8 });
      } else if (block.kind === 'finding') {
        need(60); gap(6);
        paragraph(`${block.severity.toUpperCase()} · ${block.type}`, { font: bold, size: 9, color: SEVERITY[block.severity] || MUTED, after: 3 });
        paragraph(`${block.index}. ${block.title}`, { font: bold, size: 11, after: 4 });
        for (const [name, value] of findingDetails(block).slice(2)) keyValue(name, value, 5);
        gap(4);
      }
    }
  }
  heading('Review limitations');
  paragraph(report.footerNote, { color: MUTED, size: 9, after: 0 });
  const pages = doc.getPages();
  pages.forEach((p, i) => {
    p.drawLine({ start: { x: M, y: 36 }, end: { x: A4[0] - M, y: 36 }, thickness: .7, color: BORDER });
    p.drawText('AI Code Reviewer · Advisory report', { x: M, y: 22, font: regular, size: 8, color: MUTED });
    const count = `Page ${i + 1} of ${pages.length}`;
    p.drawText(count, { x: A4[0] - M - regular.widthOfTextAtSize(count, 8), y: 22, font: regular, size: 8, color: MUTED });
  });
  return doc.save();
}
