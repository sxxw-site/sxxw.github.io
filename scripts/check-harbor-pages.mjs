import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkHarborPages } from './harbor-pages.mjs';

// Accept an isolated build's output directory without rewriting the tracked docs/.
const root = process.argv[2] ?? 'docs';
const languageCatalog = JSON.parse(readFileSync(new URL('../src/i18n/languages.json', import.meta.url), 'utf8'));
const readPage = url => readFileSync(join(root, new URL(url).pathname, 'index.html'), 'utf8');
const counts = checkHarborPages({ root, origin: 'https://sxxw.site', languageCatalog, readPage });
console.log(`Harbor checks passed: ${counts.pages} pages, ${counts.questions} FAQ entries, ${counts.references} local references.`);
