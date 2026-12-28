// node --test scripts/test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { facts, load } from './page.mjs';
import { parse, diff, itemsCiting } from './guidelines.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pdf = (over = '') => `General Guidelines            December 10, 2026
   1.0 First things                 5
     1.1 Long title that wraps in the contents
      page                           6
   2.0 Dates                        7
General Guidelines Overview
Welcome. See Section 2.0.
1.0   First things
Alpha text.
                     Copyright 2026      5
\f1.1   Long title that wraps in the contents page
Beta text.
2.0   Dates
${over || 'Gamma text.'}
Appendix 2: Guideline Change Log
 December 2026     ● Something new
`;

test('guidelines: sections, date and change log are read', () => {
  const p = parse(pdf());
  assert.equal(p.date, 'December 10, 2026');
  assert.deepEqual(p.sections.map(s => s.id), ['1.0', '1.1', '2.0']);
  assert.deepEqual(p.missing, []);
  assert.match(p.log.join(' '), /Something new/);
});
test('guidelines: new spacing is no change, new words are', () => {
  const a = parse(pdf()).sections;
  assert.equal(diff(a, parse(pdf('Gamma\n   text .')).sections).reworded.length, 0);
  assert.deepEqual(diff(a, parse(pdf('Delta text.')).sections).reworded.map(s => s.id), ['2.0']);
});
test('guidelines: a moved section is renumbered, not removed', () => {
  const d = diff([{ id: '9.4', title: 'Dates', hash: 'x' }], [{ id: '9.5', title: 'Dates', hash: 'x' }]);
  assert.equal(d.added.length + d.removed.length, 0);
  assert.equal(d.renumbered[0].was, '9.4');
});
test('guidelines: titles that differ by a sign stay apart', () => {
  const a = [{ id: '13.2.3', title: 'Highly Meets+ (HM+)', hash: 'x' }, { id: '13.3', title: 'Highly Meets (HM)', hash: 'y' }];
  assert.deepEqual(diff(a, a), { added: [], removed: [], reworded: [], renumbered: [] });
});
test('guidelines: a changed section leads to its checklist lines', () => {
  const list = readFileSync(join(root, 'references/checklist.md'), 'utf8');
  assert.deepEqual(itemsCiting(list, ['5.4']).map(i => i.line.slice(4, 7)), ['F12']);
});
test('checklist: every cited section exists in the recorded edition', () => {
  const ids = new Set(JSON.parse(readFileSync(join(root, 'references/edition.json'), 'utf8')).sections.map(s => s.id));
  for (const f of ['references/checklist.md', 'SKILL.md']) {
    for (const [, id] of readFileSync(join(root, f), 'utf8').matchAll(/§(\d+(?:\.\d+)+)/g)) assert.ok(ids.has(id), `${f} cites §${id}`);
  }
});

const page = `<html><head><title>The SHOCKING truth about kettles!!</title><meta name="robots" content="noindex">
<script type="application/ld+json">{"@type":"Article","author":{"@type":"Person","name":"Jo Doe"},"dateModified":"2031-01-01"}</script></head>
<body><header><h1>Kettles</h1><a href="/about">About</a><a href="/">kettles.help</a></header><nav>Menu 40% off</nav>
<main><p>We tested 12 kettles.</p><p>Boils in 3 hours.</p><p>Uses 20% less, <a href="https://example.org/s">study</a>.</p>
<img src="a.jpg"><img src="b.jpg" alt=""><h2>Next</h2><p>As an AI, I cannot.</p></main></body></html>`;
test('page: finds what the checklist asks about', () => {
  const f = facts(page, { url: 'https://kettles.test/a', now: new Date('2026-12-28') });
  assert.deepEqual(f.author, ['Jo Doe']);
  assert.equal(f.siteLinks.about, '/about');
  assert.equal(f.siteLinks.contact, null);
  assert.deepEqual(f.sources.hosts, ['example.org']);
  assert.deepEqual(f.numbersWithoutLink, ['Boils in 3 hours.']);
  assert.deepEqual(f.claimsToProve, ['We tested 12 kettles.']);
  assert.equal(f.hypeInTitle.length, 1);
  assert.equal(f.leftovers.length, 1);
  assert.deepEqual(f.images, { total: 2, withoutAlt: 1 });
  assert.ok(f.warnings.includes('noindex is set'));
  assert.ok(f.warnings.includes('a date lies in the future'));
});
test('page: reads a Markdown draft', async () => {
  const p = join(mkdtempSync(join(tmpdir(), 'rc-')), 'd.md');
  writeFileSync(p, '---\ntitle: "Kettle guide"\nauthor: Jo Doe\n---\n\n# Kettles\n\nA [study](https://example.org/s) says so.\n\n## Next\n\nMore.\n');
  const f = facts(...await load(p));
  assert.equal(f.title, 'Kettle guide');
  assert.deepEqual(f.h1, ['Kettles']);
  assert.deepEqual(f.author, ['Jo Doe']);
  assert.equal(f.sources.links, 1);
});
