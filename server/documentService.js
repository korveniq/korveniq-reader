const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { cleanText, countWords, detectLanguage, getRandomColor } = require('./pdfService');

const ACCEPTED = ['pdf', 'txt', 'fb2', 'epub', 'docx'];
function extension(filename) { return path.extname(filename || '').slice(1).toLowerCase(); }
function makePages(text, wordsPerPage = 500) {
  const blocks = cleanText(text).split(/\n{2,}/).filter(Boolean);
  const pages = []; let current = '';
  for (const block of blocks) {
    if (countWords(current) && countWords(current) + countWords(block) > wordsPerPage) {
      pages.push(current); current = block;
    } else current += (current ? '\n\n' : '') + block;
  }
  if (current) pages.push(current);
  return pages.map((text, index) => ({ pageNumber: index + 1, text, wordCount: countWords(text) }));
}
function xmlDecode(input) {
  return String(input || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ').replace(/&quot;/gi, '"').replace(/&apos;/gi, "'")
    .replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&amp;/gi, '&');
}
function extractFb2(buffer) {
  const xml = buffer.toString('utf8');
  const title = (xml.match(/<book-title[^>]*>([\s\S]*?)<\/book-title>/i) || [])[1];
  const author = (xml.match(/<author[^>]*>[\s\S]*?<first-name[^>]*>([\s\S]*?)<\/first-name>[\s\S]*?<last-name[^>]*>([\s\S]*?)<\/last-name>/i) || []);
  const text = xmlDecode(xml.replace(/<binary[\s\S]*?<\/binary>/gi, ''));
  return { title: cleanText(xmlDecode(title)) || '', author: author[1] ? `${xmlDecode(author[1])} ${xmlDecode(author[2])}` : '', text };
}
function unzipText(buffer, entryPattern) {
  const temp = path.join(require('os').tmpdir(), `reader-${Date.now()}-${Math.random().toString(16).slice(2)}.zip`);
  try {
    fs.writeFileSync(temp, buffer);
    const names = execFileSync('/usr/bin/unzip', ['-Z1', temp], { encoding: 'utf8', timeout: 15000 }).split('\n');
    const entry = names.find((n) => entryPattern.test(n));
    if (!entry) throw Object.assign(new Error('No readable document content found'), { status: 422 });
    return execFileSync('/usr/bin/unzip', ['-p', temp, entry], { encoding: 'buffer', maxBuffer: 25 * 1024 * 1024, timeout: 20000 });
  } finally { fs.rmSync(temp, { force: true }); }
}
function extractDocx(buffer) {
  const xml = unzipText(buffer, /(^|\/)word\/document\.xml$/i).toString('utf8');
  return { text: xml.replace(/<w:tab[^>]*\/>/g, '\t').replace(/<w:br[^>]*\/>/g, '\n').replace(/<\/w:p>/g, '\n\n').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&') };
}
function extractEpub(buffer) {
  const temp = path.join(require('os').tmpdir(), `reader-${Date.now()}-${Math.random().toString(16).slice(2)}.epub`);
  try {
    fs.writeFileSync(temp, buffer);
    const names = execFileSync('/usr/bin/unzip', ['-Z1', temp], { encoding: 'utf8', timeout: 15000 }).split('\n');
    const html = names.filter((n) => /\.(x?html?)$/i.test(n)).sort();
    const parts = html.map((entry) => execFileSync('/usr/bin/unzip', ['-p', temp, entry], { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 }).replace(/<\/p>|<\/h[1-6]>/gi, '\n\n').replace(/<[^>]+>/g, ' '));
    return { text: parts.join('\n\n') };
  } finally { fs.rmSync(temp, { force: true }); }
}
async function parseDocument(buffer, filename, parsePdf) {
  const format = extension(filename);
  if (!ACCEPTED.includes(format)) throw Object.assign(new Error('Supported formats: PDF, EPUB, FB2, TXT and DOCX'), { status: 400 });
  if (format === 'pdf') return { ...(await parsePdf(buffer, filename)), format, needsOcr: false };
  let extracted;
  if (format === 'txt') extracted = { text: buffer.toString('utf8') };
  if (format === 'fb2') extracted = extractFb2(buffer);
  if (format === 'docx') extracted = extractDocx(buffer);
  if (format === 'epub') extracted = extractEpub(buffer);
  const text = cleanText(extracted.text);
  if (!text) throw Object.assign(new Error('No readable text was found in this document'), { status: 422 });
  const pages = makePages(text);
  const title = extracted.title || path.basename(filename, path.extname(filename)).replace(/[_-]+/g, ' ');
  return { title, author: extracted.author || 'Unknown Author', language: detectLanguage(text), format, totalPages: pages.length, totalWords: countWords(text), pages, coverColor: getRandomColor(title), needsOcr: false };
}
module.exports = { parseDocument, ACCEPTED, extension };
