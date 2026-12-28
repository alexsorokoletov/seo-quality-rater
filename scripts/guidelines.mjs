#!/usr/bin/env node
// Is the checklist still based on Google's current rater guidelines?
// check: compare Google's PDF with the edition we read. accept: record the new edition.
// Stores only section numbers, titles and hashes, never Google's text. Needs pdftotext (poppler).
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const PDF_URL = 'https://guidelines.raterhub.com/searchqualityevaluatorguidelines.pdf';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const EDITION = join(root, 'references/edition.json');
const CHECKLIST = join(root, 'references/checklist.md');

const sha = s => createHash('sha256').update(s).digest('hex').slice(0, 16);
// Letters and digits only: a re-export of the same text must not look like a change.
const squash = s => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
// Titles keep their signs: "Highly Meets" and "Highly Meets+" are two sections.
const titleKey = t => t.toLowerCase().replace(/\s+/g, '');

export function parse(raw) {
  const text = raw.replace(/[\u200b\f]/g, m => (m === '\f' ? '\n' : ''))
    .replace(/^.*Copyright \d{4}.*$/gm, '');
  const date = text.match(/General Guidelines\s+(\w+ \d{1,2}, \d{4})/)?.[1];
  const start = text.search(/^General Guidelines Overview\s*$/m);
  if (!date || start < 0) throw new Error('the PDF layout changed: no date or no start of text found');
  const toc = [];
  for (const line of text.slice(0, start).split('\n')) {
    const m = line.match(/^\s*(\d+(?:\.\d+)+)\s+(.+?)(?:\s{2,}\d+)?\s*$/);
    if (m) toc.push({ id: m[1], title: m[2] });
  }
  const body = squash(text.slice(start));
  let at = 0;
  const found = [], missing = [];
  for (const s of toc) {
    const i = body.indexOf(squash(s.id + s.title), at);
    if (i < 0) { missing.push(s.id); continue; }
    found.push({ ...s, i });
    at = i + 1;
  }
  const sections = found.map((s, n) => ({
    id: s.id, title: s.title, hash: sha(body.slice(s.i + squash(s.id + s.title).length, found[n + 1]?.i)),
  }));
  const log = text.slice(text.lastIndexOf('Guideline Change Log')).split('\n').slice(1)
    .map(l => l.trim().replace(/\s+/g, ' ')).filter(Boolean);
  return { date, sections, missing, log };
}

// Sections are matched by title, so a renumbered section is not reported as removed and added.
export function diff(oldS, newS) {
  const key = s => titleKey(s.title);
  const before = new Map(oldS.map(s => [key(s), s]));
  const after = new Map(newS.map(s => [key(s), s]));
  return {
    added: newS.filter(s => !before.has(key(s))),
    removed: oldS.filter(s => !after.has(key(s))),
    reworded: newS.filter(s => before.has(key(s)) && before.get(key(s)).hash !== s.hash),
    renumbered: newS.filter(s => before.has(key(s)) && before.get(key(s)).id !== s.id)
      .map(s => ({ ...s, was: before.get(key(s)).id })),
  };
}

export function itemsCiting(checklist, ids) {
  const want = new Set(ids);
  return checklist.split('\n').flatMap(line => {
    const cited = [...line.matchAll(/§(\d+(?:\.\d+)*)/g)].map(m => m[1]).filter(id => want.has(id));
    return cited.length ? [{ line: line.trim(), cited }] : [];
  });
}

async function fetchEdition() {
  const res = await fetch(PDF_URL);
  if (!res.ok) throw new Error(`download failed: HTTP ${res.status}`);
  const pdf = join(mkdtempSync(join(tmpdir(), 'seo-quality-rater-')), 'guidelines.pdf');
  writeFileSync(pdf, Buffer.from(await res.arrayBuffer()));
  let raw;
  try {
    raw = execFileSync('pdftotext', ['-layout', pdf, '-'], { maxBuffer: 1 << 28, encoding: 'utf8' });
  } catch (e) {
    throw new Error(e.code === 'ENOENT' ? 'pdftotext not found: install poppler' : `pdftotext failed: ${e.message}`);
  }
  return { pdf, ...parse(raw) };
}

async function main(cmd) {
  if (!['check', 'accept'].includes(cmd)) {
    console.error('usage: guidelines.mjs check | accept');
    return 2;
  }
  const now = await fetchEdition();
  if (now.missing.length) console.log(`warning: sections listed but not found in the text: ${now.missing.join(', ')}`);
  if (cmd === 'accept') {
    writeFileSync(EDITION, JSON.stringify({ date: now.date, source: PDF_URL, sections: now.sections }, null, 1) + '\n');
    console.log(`accepted: ${now.date}, ${now.sections.length} sections`);
    return 0;
  }
  const have = JSON.parse(readFileSync(EDITION, 'utf8'));
  const d = diff(have.sections, now.sections);
  const touched = d.added.length + d.removed.length + d.reworded.length + d.renumbered.length;
  if (have.date === now.date && !touched) {
    console.log(`current: ${now.date}`);
    return 0;
  }
  console.log(`changed: checklist is from ${have.date}, Google has ${now.date}\nPDF: ${now.pdf}\n`);
  const show = (name, list) => list.length && console.log(`${name}:\n${list.map(s => `  §${s.id} ${s.title}${s.was ? ` (was §${s.was})` : ''}`).join('\n')}`);
  show('added', d.added); show('removed', d.removed); show('reworded', d.reworded); show('renumbered', d.renumbered);
  // The checklist cites the numbers of the edition it was written from.
  const titles = new Set([...d.removed, ...d.reworded, ...d.renumbered].map(s => titleKey(s.title)));
  const ids = have.sections.filter(s => titles.has(titleKey(s.title))).map(s => s.id);
  const items = itemsCiting(readFileSync(CHECKLIST, 'utf8'), ids);
  console.log(`\nchecklist lines to review:\n${items.map(i => `  ${i.line}`).join('\n') || '  none cite these sections'}`);
  console.log(`\nGoogle's change log:\n${now.log.slice(0, 14).map(l => `  ${l}`).join('\n')}`);
  return 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main(process.argv[2]).then(c => { process.exitCode = c; }, e => { console.error(`error: ${e.message}`); process.exitCode = 2; });
}
