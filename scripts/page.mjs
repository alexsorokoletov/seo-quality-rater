#!/usr/bin/env node
// Facts about a page that the checklist asks for. No judgement, no dependencies.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', hellip: '…' };
const decode = s => s.replace(/&(#x?[\da-f]+|\w+);/gi, (m, e) => {
  if (e[0] !== '#') return ENT[e.toLowerCase()] ?? m;
  const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
});
const strip = h => decode(h.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const attr = (tag, name) => {
  const m = tag.match(new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return m ? decode(m[1] ?? m[2] ?? m[3]) : null;
};
const drop = (h, tags) => tags.reduce((x, t) => x.replace(new RegExp(`<${t}\\b[\\s\\S]*?</${t}\\s*>`, 'gi'), ' '), h);
const words = s => (s.match(/[\p{L}\p{N}][\p{L}\p{N}'’.,-]*/gu) ?? []).length;

function fromMarkdown(md) {
  const front = md.match(/^---\n([\s\S]*?)\n---\n/);
  const meta = k => front?.[1].match(new RegExp(`^${k}:\\s*["']?(.+?)["']?\\s*$`, 'mi'))?.[1];
  const inline = s => s
    .replace(/!\[([^\]]*)\]\(([^)\s]+)[^)]*\)/g, '<img alt="$1" src="$2">')
    .replace(/\[([^\]]+)\]\(([^)\s]+)[^)]*\)/g, '<a href="$2">$1</a>');
  const body = md.slice(front?.[0].length ?? 0).trim().split(/\n{2,}/).map(b => {
    const h = b.match(/^(#{1,6})\s+(.+)/);
    return h ? `<h${h[1].length}>${inline(h[2])}</h${h[1].length}>${inline(b.slice(h[0].length))}` : `<p>${inline(b)}</p>`;
  }).join('\n');
  const head = [
    meta('title') && `<title>${meta('title')}</title>`,
    meta('description') && `<meta name="description" content="${meta('description')}">`,
    meta('author') && `<meta name="author" content="${meta('author')}">`,
    (meta('date') ?? meta('pubDate')) && `<meta property="article:published_time" content="${meta('date') ?? meta('pubDate')}">`,
    (meta('updated') ?? meta('updatedDate')) && `<meta property="article:modified_time" content="${meta('updated') ?? meta('updatedDate')}">`,
  ].filter(Boolean).join('');
  return `<head>${head}</head><body><main>${body}</main></body>`;
}

const CLAIMS = /\b(we|i|our (?:team|experts?|editors?))\s+(?:\w+\s+)?(tested|tried|reviewed|measured|compared|analy[sz]ed|interviewed|surveyed)\b|\b(hands-on|first-hand|independent(?:ly)?|expert|medically|clinically)[ -](?:review(?:ed)?|test(?:ed|ing)?|proven|approved)\b|\b\d+\+? years of experience\b|\breviewed by\b|\b(?:trusted|loved|used) by\b/i;
const HYPE = /!!|\b(shocking|insane|unbelievable|mind-blowing|secret|ultimate|guaranteed|miracle|never|worst|game[- ]chang\w+|you won['’]t believe|#1|best ever)\b/i;
const LEFTOVER = /\bas an ai\b|\bas a large language model\b|\bknowledge cutoff\b|\blorem ipsum\b|\bTODO\b|\[(?:insert|your|link|source)[^\]]*\]|\bin today['’]s (?:fast-paced|digital)\b/gi;
const ADS = /googlesyndication|doubleclick|adsbygoogle|taboola|outbrain|mediavine|ezoic|adthrive|raptive/gi;

export function facts(input, { url = null, now = new Date() } = {}) {
  const html = input.replace(/<!--[\s\S]*?-->/g, ' ');
  const ld = [];
  for (const m of html.matchAll(/<script\b[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try { ld.push(JSON.parse(m[1])); } catch { ld.push({ invalid: true }); }
  }
  const nodes = [];
  const walk = x => { if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') { nodes.push(x); Object.values(x).forEach(walk); } };
  walk(ld);
  const ldGet = k => [...new Set(nodes.flatMap(n => n[k] ?? []).map(v => typeof v === 'string' ? v : v?.name).filter(Boolean))];

  const clean = drop(html, ['script', 'style', 'noscript', 'template', 'svg']);
  const meta = n => { const t = (clean.match(/<meta\b[^>]*>/gi) ?? []).find(x => (attr(x, 'name') ?? attr(x, 'property'))?.toLowerCase() === n); return t ? attr(t, 'content') : null; };
  const body = clean.replace(/<head\b[\s\S]*?<\/head\s*>/i, ' ');
  const pick = t => (body.match(new RegExp(`<${t}\\b[\\s\\S]*</${t}\\s*>`, 'i')) ?? [])[0];
  const mainHtml = drop(pick('main') ?? pick('article') ?? drop(body, ['header']), ['nav', 'footer', 'aside', 'form', 'button', 'select']);
  const text = strip(mainHtml);
  const tags = (h, t) => [...h.matchAll(new RegExp(`<${t}\\b[^>]*>([\\s\\S]*?)</${t}\\s*>`, 'gi'))].map(m => strip(m[1])).filter(Boolean);
  const title = tags(clean, 'title')[0] ?? null;
  const h1 = tags(body, 'h1');

  const links = h => [...h.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi)].map(m => ({ href: attr(m[1], 'href') ?? '', rel: attr(m[1], 'rel') ?? '', text: strip(m[2]) }));
  const host = url ? new URL(url).hostname.replace(/^www\./, '') : null;
  const outside = links(mainHtml).flatMap(l => { try { const h = new URL(l.href).hostname.replace(/^www\./, ''); return h && h !== host ? [{ ...l, host: h }] : []; } catch { return []; } });
  const site = {};
  for (const [k, re] of Object.entries({ about: /\babout\b/i, contact: /\b(contact|support|help cent(?:er|re))\b|^mailto:/i, privacy: /\bprivacy\b/i, terms: /\bterms\b/i, refunds: /\b(refunds?|returns?)\b/i })) {
    site[k] = links(body).find(l => re.test(l.text) || re.test(l.href))?.href ?? null;
  }

  // Blocks, so that a source counts for the paragraph or table row it stands in.
  const blocks = mainHtml.split(/<\/?(?:p|li|tr|h[1-6]|div|section|blockquote|figcaption|dt|dd)\b[^>]*>/i).map(h => ({ text: strip(h), linked: /<a\b/i.test(h) })).filter(b => b.text);
  const NUM = /[$€£]\s?\d|\d(?:[\d.,]*)\s?(?:%|percent|million|billion|users|people|times|x\b|years?|hours?|days?)/i;
  const imgs = mainHtml.match(/<img\b[^>]*>/gi) ?? [];
  const dates = {
    published: [...new Set([...ldGet('datePublished'), meta('article:published_time')].filter(Boolean))],
    modified: [...new Set([...ldGet('dateModified'), meta('article:modified_time')].filter(Boolean))],
    visible: [...new Set(strip(body).match(/\b(?:updated|published|reviewed|modified)\b[^.\n]{0,20}?(?:\d{4}-\d\d-\d\d|(?:\d{1,2} )?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? (?:\d{1,2},? )?\d{4})/gi) ?? [])].slice(0, 5),
  };
  const warnings = [];
  const count = words(text);
  if (count < 150) warnings.push(`only ${count} words of main text: a short page, or one drawn by JavaScript`);
  if (/noindex/i.test(meta('robots') ?? '')) warnings.push('noindex is set');
  if (h1.length !== 1) warnings.push(`${h1.length} h1 headings`);
  if (ld.some(x => x?.invalid)) warnings.push('a JSON-LD block does not parse');
  if ([...dates.published, ...dates.modified].some(d => Date.parse(d) > now.getTime() + 864e5)) warnings.push('a date lies in the future');
  if (dates.modified.length && !dates.visible.length) warnings.push('a modified date in the code, none visible to the reader');

  return {
    url, title, h1, description: meta('description'), headings: [...mainHtml.matchAll(/<h([23])\b[^>]*>([\s\S]*?)<\/h\1\s*>/gi)].map(m => `h${m[1]} ${strip(m[2])}`),
    words: count,
    wordsBeforeFirstH2: words(strip(mainHtml.split(/<h2\b/i)[0])),
    opening: text.split(' ').slice(0, 70).join(' '),
    dates,
    author: [...new Set([...ldGet('author'), meta('author')].filter(Boolean))],
    siteLinks: site,
    sources: { links: outside.length, hosts: [...new Set(outside.map(l => l.host))] },
    numbersWithoutLink: blocks.filter(b => !b.linked && NUM.test(b.text)).map(b => b.text.slice(0, 160)),
    claimsToProve: blocks.filter(b => CLAIMS.test(b.text)).map(b => b.text.slice(0, 200)),
    hypeInTitle: [title, ...h1].filter(t => t && HYPE.test(t)),
    leftovers: [...new Set(text.match(LEFTOVER) ?? [])],
    images: { total: imgs.length, withoutAlt: imgs.filter(i => attr(i, 'alt') === null).length },
    ads: [...new Set((html.match(ADS) ?? []).map(s => s.toLowerCase()))],
    paidLinks: outside.filter(l => /sponsored/i.test(l.rel) || /[?&](?:tag|aff|affid|ref)=/i.test(l.href)).length,
    warnings,
  };
}

export async function load(src) {
  if (!/^https?:/i.test(src)) {
    const raw = readFileSync(src, 'utf8');
    return [/\.(md|mdx|markdown)$/i.test(src) ? fromMarkdown(raw) : raw, {}];
  }
  const res = await fetch(src, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; seo-quality-rater)' }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${src}`);
  return [await res.text(), { url: res.url }];
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const src = process.argv[2];
  if (!src) { console.error('usage: page.mjs <url | file.html | file.md>'); process.exit(2); }
  try { console.log(JSON.stringify(facts(...await load(src)), null, 1)); } catch (e) { console.error(`error: ${e.message}`); process.exitCode = 1; }
}
