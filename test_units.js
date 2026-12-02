const fs = require('fs');
const path = require('path');
const { db } = require('./server/db');
const { parsePdf, detectLanguage, splitIntoSentences, cleanText, reflowPage, countWords } = require('./server/pdfService');
const { seedIfEmpty } = require('./server/seed');

async function testAll() {
  console.log('--- Testing Offline / Sandbox Units ---');
  let passed = 0;
  let failed = 0;
  const assert = (cond, msg) => {
    if (cond) {
      console.log(`  ✓ ${msg}`);
      passed++;
    } else {
      console.error(`  ✗ FAIL: ${msg}`);
      failed++;
    }
  };

  // 1. Language detection
  assert(detectLanguage('Привет, как дела?') === 'ru', 'detectLanguage detects Russian correctly');
  assert(detectLanguage('Hello, how are you doing today?') === 'en', 'detectLanguage detects English correctly');
  assert(detectLanguage('Mixed text with few words но большинство русских букв') === 'ru', 'detectLanguage detects predominant Cyrillic');

  // 2. Sentence splitting
  const enSentences = splitIntoSentences('First sentence. Second sentence! Third one? Yes.');
  assert(enSentences.length === 4, `splitIntoSentences (EN) splits 4 sentences (got ${enSentences.length})`);
  
  const ruSentences = splitIntoSentences('Это первое предложение. А это второе! И третье? Конечно.');
  assert(ruSentences.length === 4, `splitIntoSentences (RU) splits 4 sentences (got ${ruSentences.length})`);

  // 3. Database & Seed verification
  const seeded = seedIfEmpty();
  const books = db.prepare('SELECT * FROM books').all();
  assert(books.length >= 2, `Database contains seeded books (found ${books.length})`);

  const hasEn = books.some((b) => b.language === 'en');
  const hasRu = books.some((b) => b.language === 'ru');
  assert(hasEn && hasRu, 'Both English and Russian sample books exist in database');

  // 4. Test reading pages for sample books
  const sampleRu = books.find((b) => b.language === 'ru');
  const pages = db.prepare('SELECT * FROM book_pages WHERE book_id = ?').all(sampleRu.id);
  assert(pages.length > 0, `Sample Russian book has ${pages.length} pages stored in database`);

  // 5. Test PDF parsing with real PDF
  const pdfPath = path.join(__dirname, 'tmp/test.pdf');
  if (fs.existsSync(pdfPath)) {
    const buf = fs.readFileSync(pdfPath);
    const result = await parsePdf(buf, 'Sample_Story.pdf');
    assert(result.totalPages >= 1, `parsePdf extracted ${result.totalPages} pages`);
    assert(result.totalWords > 0, `parsePdf extracted ${result.totalWords} words`);
    assert(result.pages[0].text.length > 0, 'First page has extracted text');
    console.log('Sample extracted text preview:', JSON.stringify(result.pages[0].text.slice(0, 100)));
  }

  console.log(`\nResult: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

testAll().catch((e) => {
  console.error('Test crashed:', e);
  process.exit(1);
});
