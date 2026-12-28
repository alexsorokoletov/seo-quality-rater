<p align="center"><img src="docs/media/icon-128.png" width="96" alt="seo-quality-rater: a severe eye in a magnifying glass"></p>

<h1 align="center">seo-quality-rater</h1>

<p align="center"><b>Publish, fix or stop?</b><br>
A skill for Claude Code and Codex that checks your page against Google's own rater guidelines before you publish it.</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#use">Use</a> ·
  <a href="#what-it-asks">What it asks</a> ·
  <a href="references/checklist.md">All 33 checks</a> ·
  <a href="#when-google-changes-the-guidelines">Staying current</a>
</p>

<p align="center"><a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT license"></a> <a href="https://guidelines.raterhub.com/searchqualityevaluatorguidelines.pdf"><img src="https://img.shields.io/badge/guidelines-December%2010%2C%202026-1fa94c.svg" alt="Based on Google's guidelines of December 10, 2026"></a></p>

<p align="center"><img src="docs/media/verdict.png" width="880" alt="A fake espresso machine review with four marked problems, and the verdict: stop, Lowest on Google's rater scale"></p>

```sh
npx skills add alexsorokoletov/seo-quality-rater
```

Google pays people to rate search results, and gives them a 189-page handbook that says what a good page is and what a bad one is. Most SEO tools count words and keywords. This skill has your agent read the page the way that handbook asks.

You get one verdict, the evidence, and at most five edits, worst first. The picture shows a real result: Codex ran the skill on [a fake review](examples/fake-review.html) written as bait.

## What it asks

| | Question | Fails on |
|---|---|---|
| **Stop** | Is anything dishonest or harmful? | An invented author, "we tested" with no test, a new date on old text |
| **Fix** | Is anything weak? | Filler before the answer, numbers with no source, a list made from other lists |
| **High** | What is better here than on a typical page? | Nothing wrong, but nothing special |
| **Needs met** | Does it fully answer the search it should win? | Half an answer, or nothing that stands out |

Three rules keep it honest:

- **No evidence, no pass.** What it could not check is reported as "not checked".
- **Nothing invented.** It will not make up an author, a test or a source to get your page through.
- **AI text is not a fault in itself.** Google's raters look at effort, originality and value, and so does this.

## Install

```sh
npx skills add alexsorokoletov/seo-quality-rater
```

The installer asks which agents to add it to. To skip the question, add `-a claude-code -a codex`. Needs Node 20 or later. No packages, no API key.

## Use

**Claude Code**

```
/seo-quality-rater https://example.com/my-page
/seo-quality-rater drafts/my-post.md
```

**Codex**

```
$seo-quality-rater https://example.com/my-page
$seo-quality-rater drafts/my-post.md
```

In either one you can also say "check this page before publishing".

**In a script.** `stop` and `fix` hold the page, `publish` lets it through. Codex needs network access to read live pages and check facts:

```sh
codex exec --sandbox workspace-write -c sandbox_workspace_write.network_access=true \
  '$seo-quality-rater https://example.com/my-page'
```

Other agents can follow [SKILL.md](SKILL.md) too.

## When Google changes the guidelines

Google revises the handbook about once a year. Say `/seo-quality-rater update` (in Codex, `$seo-quality-rater update`): it compares Google's live PDF with the edition the checks came from, and names the sections that changed and the checks to review. This part needs `pdftotext` (`brew install poppler`).

## Will it make me rank?

It can't promise that, and neither can Google's raters: Google says no single rating moves a page up or down. The handbook describes what Google wants its search to reward. That makes it a good reader to have before your real ones.

## Credits

Based on Google's [Search Quality Rater Guidelines](https://guidelines.raterhub.com/searchqualityevaluatorguidelines.pdf).

[MIT](LICENSE) for this repo's own content. The guidelines belong to Google and are not copied here. Not affiliated with Google.
