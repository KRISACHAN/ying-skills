**English** | [简体中文](./README.zh-CN.md)

# Book Workflows

A portable Skill Group for collecting public web books and articles, reviewing translations, and producing multilingual narration. Translation and narration prefer the current agent’s capabilities by default.

## Skills

| Skill | Purpose |
| --- | --- |
| [`book-crawl`](./skills/book-crawl/SKILL.md) | Save a public web book in reading order, with local source files, origin links, and a coverage report. |
| [`book-translation`](./skills/book-translation/SKILL.md) | Translate and review a book from a local file, scan, or web edition, with clear checkpoints and coverage checks. |
| [`book-translation-api`](./skills/book-translation-api/SKILL.md) | Use Google Cloud Translation Advanced v3 for the draft, with batch checkpoints, review, and format-specific delivery. |
| [`book-audio`](./skills/book-audio/SKILL.md) | Narrate verified source text or reviewed translations using the agent’s speech tools, with fallback per article and language. |
| [`book-audio-api`](./skills/book-audio-api/SKILL.md) | Generate, resume and verify narration specifically with Volcengine Ark Seed Audio 1.5. |
| [`book-pipeline`](./skills/book-pipeline/SKILL.md) | Run collection, translation, review, and narration from a single resumable task. |

## Workflow

```text
Book file, crawled source, or existing translation workspace
                   ↓
Source inventory and representative sample
                   ↓
Batch translation, review, and Markdown checkpoints
                   ↓
Coverage check, manuscript, and completion report
```

The workflow follows the book's reading order. It works with volumes, chapters, pages, entries, and illustrated layouts. Each unit has a stable ID and a source location. The [workflow reference](./skills/book-translation/references/workflow.md) explains how to handle an unfamiliar format and how to check the full manuscript.

## Install

Migrate this group into the Agent's project to bundle each Skill with the shared workflow references. The Agent needs access to the source and a directory where task files can survive a chat interruption.

For Antigravity, run these commands from `ying-skills`. For Codex, use `--tool codex`. Both tools read the installed Skills from `.agents/skills/`.

```bash
pnpm install
pnpm migrate --path /path/to/book-workspace --group book-workflows --tool antigravity
```

In the Antigravity App or CLI, use the Skill name with a slash, such as `/book-pipeline`. [Antigravity skill usage](https://antigravity.google/docs/skills/)

## Produce a narrated edition

```text
$book-pipeline Use the three-fable Aesop example. Review the Simplified Chinese translation, and plan separate English and Chinese MP3s. Dry-run only.
```

For an existing source or reviewed manuscript, use `$book-audio`. Hosts with local file access can also read `skills/book-audio/SKILL.md` or `skills/book-pipeline/SKILL.md` from this group. Keep the shared references and sibling Skills together.

| Preference | `audio.provider` | Example |
| --- | --- | --- |
| Agent first, fallback if needed | `auto` (default) | `$book-audio Narrate these three reviewed articles as separate MP3s.` |
| Agent only | `agent` | `$book-audio Use only Seko in 小浣熊. Save the scripts if unavailable.` |
| Explicit Ark request | `seed-audio` | `$book-audio Use the Volcengine API to narrate this translation.` |

In `book-pipeline`, “translate this book into Chinese and use the Volcengine API for narration” selects Ark Seed Audio 1.5 without trying host speech tools or changing the translation provider. “Use Ark if needed” keeps automatic selection.

Check for Seko in 小浣熊 or equivalent speech tools in other hosts. Agent narration needs no Ark key. If only English is unsupported, consider Ark only for English. Dry-runs never synthesize speech. Respect data sharing restrictions and spending approvals. Resolve pending jobs with the original provider before switching.

Google Cloud translation and Ark narration can share a project-root `.env` or use a specified configuration file. [Aesop example](./skills/book-pipeline/assets/example-aesop.json) · [Ark configuration](./skills/book-audio-api/assets/.env.example) · [Complete project template](./references/.env.example)

Describe any preferences for translation style, pace, or accent in the request, or reference an existing prompt. Both are optional.

Run the offline Ark tests from the repository root. Optionally set `AUDIO_TEST_EXAMPLE_WORKSPACE` to an Aesop task directory with six reading texts and an Ark-specific manifest. These tests do not invoke the host's speech tools.

```bash
node --test skills-group/book-workflows/skills/book-audio-api/scripts/generate-audio.test.mjs
```

## Run a translation

Open the book workspace, attach the source or give its path or URL, and invoke the Skill once. To translate a crawled book, supply the local `SOURCE.md`.

```text
$book-translation Translate this entire book into Simplified Chinese.
```

You can specify a different language, a selected edition or range, a glossary, or one or more output formats. For example, append “deliver PDF only” or “deliver both Word and Markdown.” The Agent handles calibration, review, revision, and delivery. To resume an interrupted task, point the Skill to the existing `translation/` workspace.

PDF (`.pdf`), Word (`.docx`), and Markdown (`.md`) all use the same reviewed manuscript. The Agent checks each exported file and reports any required format the host cannot produce. With no format specified, the Agent delivers Markdown, a completion report, and Word when available in the host.

## Translate with Google Cloud Translation v3

Configure a Google Cloud project and an existing service account or Application Default Credentials. You can reuse the `GOOGLE_CLOUD_*`, `GOOGLE_CLIENT_EMAIL`, and `GOOGLE_PRIVATE_KEY` configuration from `book-translator`. [Configuration template](./skills/book-translation-api/assets/.env.example) · [API guide](./skills/book-translation-api/references/google-cloud.md)

```text
$book-translation-api Use Google Cloud Translation v3 to translate this book into Simplified Chinese and deliver PDF.
```

The Agent translates in batches, saves drafts for resuming, reviews the text, and exports the requested formats. You can also ask for a character estimate before making API calls.

## Save a public web book

Give the Agent the book's public page or table of contents.

```text
$book-crawl https://example.org/book
```

The Agent follows the book's reading order and saves the source with a `SOURCE.md` index and a report. For both steps in one request, ask `$book-crawl` to save the book and then use `$book-translation` on the saved source. [Collection and handoff workflow](./skills/book-crawl/references/workflow.md)

Existing `book-translator` material can supply a source snapshot or a draft to review. [Legacy workflow notes](./references/legacy-book-translator.md)
