const fs = require('fs');
const path = require('path');
const { db } = require('./server/db');
const auth = require('./server/auth');
const { parsePdf, detectLanguage, splitIntoSentences, performOcr } = require('./server/pdfService');
const { parseDocument, ACCEPTED } = require('./server/documentService');
const { listProviders, translateSentences } = require('./server/tts');
const { seedIfEmpty } = require('./server/seed');

async function runAllUnitTests() {
  console.log('--- Running Product Unit Tests ---');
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

  // 1. Password hashing with bcryptjs
  const plain = 'SecretPass123!';
  const hash = auth.hashPassword(plain);
  assert(hash.startsWith('$2'), `bcryptjs password hashed correctly (${hash.slice(0, 15)}...)`);
  assert(auth.checkPassword(plain, hash), 'bcryptjs password verification succeeds with correct password');
  assert(!auth.checkPassword('WrongPass', hash), 'bcryptjs password verification rejects wrong password');

  // 2. JWT signing and verification
  const token = auth.signToken('test-user-id');
  assert(typeof token === 'string' && token.split('.').length === 3, 'JWT signed with 3 segments');
  const verified = auth.verifyToken(token);
  assert(verified && verified.sub === 'test-user-id', 'JWT verified successfully with correct user payload');
  assert(auth.verifyToken('invalid.token.here') === null, 'JWT verification safely rejects tampered token');

  // 3. Multi-format support & document parsing
  assert(ACCEPTED.includes('pdf') && ACCEPTED.includes('epub') && ACCEPTED.includes('fb2') && ACCEPTED.includes('txt') && ACCEPTED.includes('docx'), 'ACCEPTED array contains PDF, EPUB, FB2, TXT, DOCX');

  // 3a. TXT document test
  const txtBuffer = Buffer.from('Chapter 1\n\nOnce upon a time in a distant land, there lived an old storyteller. He possessed immense wisdom and loved reading aloud to children.\n\nChapter 2\n\nThe story continues here with more adventures and exciting travels.', 'utf8');
  const txtResult = await parseDocument(txtBuffer, 'Story.txt', parsePdf);
  assert(txtResult.totalPages >= 1, `TXT parsed into ${txtResult.totalPages} page(s)`);
  assert(txtResult.totalWords > 20, `TXT word count accurate (${txtResult.totalWords} words)`);
  assert(txtResult.language === 'en', 'TXT detected as English');

  // 3b. Russian TXT test
  const ruBuffer = Buffer.from('Глава первая\n\nЖил-был в далеком царстве добрый сказочник. Он очень любил читать книги вслух своим друзьям и жителям города.', 'utf8');
  const ruResult = await parseDocument(ruBuffer, 'Russian_Story.txt', parsePdf);
  assert(ruResult.language === 'ru', 'Russian TXT detected as Russian');

  // 3c. FB2 document test
  const fb2Xml = `<?xml version="1.0" encoding="utf-8"?>
  <FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0">
    <description>
      <title-info>
        <book-title>Тестовая Сказка</book-title>
        <author><first-name>Иван</first-name><last-name>Иванов</last-name></author>
      </title-info>
    </description>
    <body>
      <p>Это первое предложение книги FB2.</p>
      <p>А это второе предложение в формате FB2 для чтения вслух.</p>
    </body>
  </FictionBook>`;
  const fb2Result = await parseDocument(Buffer.from(fb2Xml, 'utf8'), 'test.fb2', parsePdf);
  assert(fb2Result.title === 'Тестовая Сказка', `FB2 title extracted correctly: ${fb2Result.title}`);
  assert(fb2Result.language === 'ru', 'FB2 Russian detected');
  assert(fb2Result.totalPages >= 1, 'FB2 pages created');

  // 4. TTS providers listing (empty when no API keys are supplied)
  const providers = listProviders();
  assert(Array.isArray(providers), 'listProviders returns array of enabled external providers');
  console.log(`  ℹ Configured server TTS providers: ${providers.map(p => p.id).join(', ') || 'None (native browser TTS active)'}`);

  // 5. OCR function presence check
  assert(typeof performOcr === 'function', 'performOcr function exported from pdfService');

  // 5b. Cross-language translation: same-language should be an identity shortcut without a network call
  if (process.env.OPENAI_API_KEY) {
    const translated = await translateSentences(['Hello world.'], 'en', 'ru');
    assert(Array.isArray(translated) && translated.length === 1 && translated[0].length > 0,
      `Cross-language translation returns sentence array (${translated && translated[0]})`);
  }

  const identity = await translateSentences(['Hello world.'], 'en', 'en');
  assert(identity.length === 1 && identity[0] === 'Hello world.', 'Same-language translation returns original sentences unchanged');

  // 6. Sentence segmentation for reading aloud
  const sentences = splitIntoSentences('Первое предложение. Второе предложение! Третье предложение?');
  assert(sentences.length === 3, `Sentence splitter segmented 3 sentences correctly (found ${sentences.length})`);

  // 7. Seed verification in database
  seedIfEmpty();
  const sampleCount = db.prepare('SELECT count(*) c FROM books WHERE is_sample = 1').get();
  assert(sampleCount.c >= 2, `Database contains seeded classic books (${sampleCount.c})`);

  console.log(`\nResult: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

runAllUnitTests().catch((err) => {
  console.error('Test crashed:', err);
  process.exit(1);
});
