const { db } = require('./db');
const { countWords } = require('./pdfService');

// Public-domain sample books so the library is not empty on first launch.
const sampleBooks = [
  {
    id: 'sample-the-happy-prince',
    title: 'The Happy Prince (excerpt)',
    author: 'Oscar Wilde',
    language: 'en',
    description: 'A classic fairy tale about compassion and sacrifice.',
    coverColor: '#2563eb',
    pages: [
      `High above the city, on a tall column, stood the statue of the Happy Prince. He was gilded all over with thin leaves of fine gold, for eyes he had two bright sapphires, and a large red ruby glowed on his sword-hilt.\n\nHe was very much admired indeed. "He is as beautiful as a weathercock," remarked one of the Town Councillors who wished to gain a reputation for having artistic tastes; "only not quite so useful," he added, fearing lest people should think him unpractical, which he really was not.`,
      `One night there flew over the city a little Swallow. His friends had gone away to Egypt six weeks before, but he had stayed behind, for he was in love with the most beautiful Reed. He had met her early in the spring as he was flying down the river after a big yellow moth.\n\n"Shall I love you?" said the Swallow, who liked to come to the point at once, and the Reed made him a low bow.`,
      `"Far away," continued the statue in a low musical voice, "far away in a little street there is a poor house. One of the windows is open, and through it I can see a woman seated at a table. Her face is thin and worn, and she has coarse, red hands, all pricked by the needle, for she is a seamstress."\n\n"I am waited for in Egypt," said the Swallow. "My friends are flying up and down the Nile, and talking to the large lotus-flowers."`
    ]
  },
  {
    id: 'sample-pikovaya-dama',
    title: 'Пиковая дама (отрывок)',
    author: 'Александр Сергеевич Пушкин',
    language: 'ru',
    description: 'Классическая повесть о тайне трёх карт, азарте и судьбе.',
    coverColor: '#dc2626',
    pages: [
      `Однажды играли в карты у конногвардейца Нарумова. Долгая зимняя ночь прошла незаметно; сели ужинать в пятом часу утра. Те, которые остались в выигрыше, ели с большим аппетитом; прочие, в рассеянности, сидели перед пустыми своими приборами. Но шампанское явилось, разговор оживился, и все приняли в нём участие.`,
      `— Что ты сделал, Сурин? — спросил хозяин.\n\n— Проиграл, по обыкновению. Надобно признаться, что я несчастлив: играю мирандолем, никогда не горячусь, ничем меня с толку не собьёшь, а всё проигрываюсь!`
    ]
  }
];

function seedIfEmpty() {
  const { c } = db.prepare('SELECT COUNT(*) AS c FROM books').get();
  if (c > 0) return 0;

  const insertBook = db.prepare(`
    INSERT INTO books (id, title, author, description, language, total_pages, total_words, cover_color, is_sample)
    VALUES (@id, @title, @author, @description, @language, @totalPages, @totalWords, @coverColor, 1)
  `);
  const insertPage = db.prepare(
    'INSERT INTO book_pages (book_id, page_number, text, word_count) VALUES (?, ?, ?, ?)'
  );

  const run = db.transaction(() => {
    for (const b of sampleBooks) {
      const totalWords = b.pages.reduce((n, t) => n + countWords(t), 0);
      insertBook.run({
        id: b.id,
        title: b.title,
        author: b.author,
        description: b.description,
        language: b.language,
        totalPages: b.pages.length,
        totalWords,
        coverColor: b.coverColor
      });
      b.pages.forEach((text, i) => insertPage.run(b.id, i + 1, text, countWords(text)));
    }
  });
  run();
  return sampleBooks.length;
}

module.exports = { seedIfEmpty };
