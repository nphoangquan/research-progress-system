// Text rules of the search: no server or database needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { strToU8, zipSync } from 'fflate';
import { correctWord, makeSnippet, matchedWords, parseQuery } from '../src/utils/searchText.ts';
import { extractText, splitText } from '../src/utils/extractText.ts';

const OFFICE = 'application/vnd.openxmlformats-officedocument.';
const DOCX = `${OFFICE}wordprocessingml.document`;
const zip = (parts) =>
  Buffer.from(
    zipSync(Object.fromEntries(Object.entries(parts).map(([name, xml]) => [name, strToU8(xml)]))),
  );

test('queries are split like the index: accents, punctuation, common words', () => {
  assert.deepEqual(
    parseQuery('Đề tài về C++ (2026)'.normalize('NFD')).map(({ plain, common }) => [plain, common]),
    [
      ['de', false],
      ['tai', false],
      ['ve', true],
      ['cplusplus', false],
      ['2026', false],
    ],
  );
  assert.ok(parseQuery('là gì').every(({ common }) => !common));
});

test('typos are corrected to known words, the closest and most used first', () => {
  const known = new Map([
    ['prototype', 2],
    ['robot', 3],
    ['hien', 9],
    ['hieu', 5],
    ['cao', 9],
  ]);
  assert.deepEqual(correctWord('protoype', known), ['prototype']);
  assert.deepEqual(correctWord('orbot', known), []);
  assert.deepEqual(correctWord('robto', known), ['robot']);
  assert.deepEqual(correctWord('hienn', known), ['hien']);
  assert.deepEqual(correctWord('cap', known), [], 'too short to guess');
});

test('the snippet shows the matching passage, not the start', () => {
  const text = `${'Mở đầu dài. '.repeat(60)}Phương pháp lọc cộng tác. ${'Phần sau. '.repeat(60)}`;
  const matches = matchedWords(text, ['loc', 'cong', 'ta*']);
  assert.deepEqual(matches, ['loc', 'cong', 'tac']);
  const snippet = makeSnippet(text, matches);
  assert.match(snippet, /^… .*lọc cộng tác.* …$/);
  assert.ok(snippet.length < 240);
});

test('Word, PowerPoint and Excel text is read, in order, without markup', async () => {
  const word = zip({
    'word/document.xml':
      '<w:p><w:r><w:t>Nghi</w:t></w:r><w:r><w:t>ên cứu &amp; đánh giá</w:t></w:r></w:p>' +
      '<w:p><w:r><w:instrText>PAGE</w:instrText><w:t>Kết luận</w:t></w:r></w:p>',
    'word/styles.xml': '<x>not text</x>',
  });
  assert.equal(await extractText(word, DOCX), 'Nghiên cứu & đánh giá\nKết luận');
  const slides = zip({
    'ppt/slides/slide10.xml': '<a:p><a:t>Mười</a:t></a:p>',
    'ppt/slides/slide2.xml': '<a:p><a:t>Hai</a:t></a:p>',
  });
  assert.equal(await extractText(slides, `${OFFICE}presentationml.presentation`), 'Hai\n\nMười');
  const sheet = zip({
    'xl/sharedStrings.xml': '<si><t>Điểm</t></si>',
    'xl/worksheets/sheet1.xml': '<row><c><v>9.5</v></c></row>',
  });
  assert.equal(await extractText(sheet, `${OFFICE}spreadsheetml.sheet`), 'Điểm');
});

test('PDF text is read', async () => {
  const stream = 'BT /F1 12 Tf 20 100 Td (Collaborative filtering) Tj ET';
  const pdf = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj
4 0 obj<</Length ${stream.length}>>stream
${stream}
endstream endobj
5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj
trailer<</Root 1 0 R>>`;
  assert.equal(await extractText(Buffer.from(pdf), 'application/pdf'), 'Collaborative filtering');
});

test('unreadable types give null, damaged files an error', async () => {
  assert.equal(await extractText(Buffer.from('x'), 'image/png'), null);
  await assert.rejects(extractText(Buffer.from('x'), DOCX));
  await assert.rejects(extractText(zip({ 'a.txt': 'x' }), DOCX));
});

test('splitting loses no words and always ends', () => {
  const words = Array.from({ length: 3000 }, (_, i) => `từ${i}${i % 17 ? '' : '.'}`);
  const parts = splitText(words.join(' '));
  const kept = new Set(parts.join(' ').split(' '));
  assert.ok(words.every((word) => kept.has(word)));
  assert.ok(parts.every((part) => part.length <= 1200));
  assert.equal(splitText('x'.repeat(5000)).join('').length >= 5000, true);
  assert.deepEqual(splitText(''), []);
});
