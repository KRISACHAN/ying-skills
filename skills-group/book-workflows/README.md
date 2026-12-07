**English** | [简体中文](./README.zh-CN.md)

# Book Workflows

A portable Skill Group for working with books. It saves public web books and translates entire books or selected ranges, with Google Cloud Translation v3 as a separate workflow. The Agent can hand a local source package directly from collection to translation.

## Skills

| Skill | Purpose |
| --- | --- |
| [`book-crawl`](./skills/book-crawl/SKILL.md) | Save a public web book in reading order, with local source files, origin links, and a coverage report. |
| [`book-translation`](./skills/book-translation/SKILL.md) | Translate and review a book from a local file, scan, or web edition, with clear checkpoints and coverage checks. |
| [`book-translation-api`](./skills/book-translation-api/SKILL.md) | Use Google Cloud Translation Advanced v3 for the draft, with batch checkpoints, review, and format-specific delivery. |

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

Copy the complete Skill folders you need into the Skills location for your Agent. The Agent needs access to the source and a place to save text that survives a chat interruption. The API Skill also includes a configuration template. [book-crawl](./skills/book-crawl/) · [book-translation](./skills/book-translation/) · [book-translation-api](./skills/book-translation-api/)

For Antigravity, run these commands from `ying-skills`. For Codex, use `--tool codex`. Both tools read the installed Skills from `.agents/skills/`.

```bash
pnpm install
pnpm migrate --path /path/to/book-workspace --group book-workflows --tool antigravity
```

In the Antigravity App or CLI, use `/book-crawl`, `/book-translation`, or `/book-translation-api`. [Antigravity skill usage](https://antigravity.google/docs/skills/)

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
