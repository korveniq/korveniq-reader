const app = require('./server/index');
const fs = require('fs');
const path = require('path');
const http = require('http');

async function runTests() {
  console.log('--- Starting Integration Tests ---');
  
  // Start in-memory listener on an ephemeral port or test via http server
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const base = `http://127.0.0.1:${port}`;
  console.log(`Test server running on ${base}`);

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

  try {
    // 1. Health check
    const hRes = await fetch(`${base}/api/health`);
    const hData = await hRes.json();
    assert(hRes.status === 200 && hData.ok === true, 'GET /api/health returns ok');

    // 2. Library list & seed verify
    const bRes = await fetch(`${base}/api/books`);
    const bData = await bRes.json();
    assert(bRes.status === 200 && Array.isArray(bData) && bData.length >= 2, `GET /api/books returns >= 2 books (found ${bData.length})`);

    // 3. Filter by language
    const ruRes = await fetch(`${base}/api/books?lang=ru`);
    const ruData = await ruRes.json();
    assert(ruData.every((b) => b.language === 'ru'), 'GET /api/books?lang=ru returns only Russian books');

    const enRes = await fetch(`${base}/api/books?lang=en`);
    const enData = await enRes.json();
    assert(enData.every((b) => b.language === 'en'), 'GET /api/books?lang=en returns only English books');

    // 4. Get page text and speech sentences
    const pRes = await fetch(`${base}/api/books/sample-pikovaya-dama/pages/1`);
    const pData = await pRes.json();
    assert(pRes.status === 200 && pData.pageNumber === 1, 'GET /api/books/:id/pages/1 returns page data');
    assert(Array.isArray(pData.sentences) && pData.sentences.length > 0, `Page contains sentences for TTS narration (${pData.sentences.length} sentences)`);

    // 5. Upload a PDF
    const pdfPath = path.join(__dirname, 'tmp/test.pdf');
    if (fs.existsSync(pdfPath)) {
      const fileBuffer = fs.readFileSync(pdfPath);
      const blob = new Blob([fileBuffer], { type: 'application/pdf' });
      const formData = new FormData();
      formData.append('file', blob, 'Russian_English_Story.pdf');
      formData.append('title', 'Bilingual Test Document');
      formData.append('author', 'Art Test Author');

      const uRes = await fetch(`${base}/api/books`, {
        method: 'POST',
        body: formData
      });
      const uData = await uRes.json();
      assert(uRes.status === 201 && uData.id, `POST /api/books uploads and parses PDF (${uData.title}, ${uData.totalPages} pages)`);

      if (uData.id) {
        // 6. Check reading progress update
        const progRes = await fetch(`${base}/api/books/${uData.id}/progress`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ page: 1, sentence: 2 })
        });
        const progData = await progRes.json();
        assert(progRes.status === 200 && progData.ok, 'PUT /api/books/:id/progress updates bookmark');

        // 7. Delete book
        const delRes = await fetch(`${base}/api/books/${uData.id}`, { method: 'DELETE' });
        const delData = await delRes.json();
        assert(delRes.status === 200 && delData.ok, 'DELETE /api/books/:id deletes uploaded book');
      }
    } else {
      console.log('  - tmp/test.pdf missing, skipping upload test');
    }

  } catch (err) {
    console.error('Error during test execution:', err);
    failed++;
  } finally {
    server.close();
    console.log(`
Tests finished: ${passed} passed, ${failed} failed.`);
    if (failed > 0) process.exit(1);
  }
}

runTests();
