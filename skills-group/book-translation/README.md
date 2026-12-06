**English** | [简体中文](./README.zh-CN.md)

# Book Translation

A portable Skill Group for handing an entire book or a specified range to an Agent. The Agent prepares the source, translates and reviews it in batches, resumes after interruptions, and delivers the finished manuscript.

## Skills

| Skill | Purpose |
| --- | --- |
| [`book-translation`](./skills/book-translation/SKILL.md) | Translate and review a book from a local file, scan, or web edition, with clear checkpoints and coverage checks. |

## Workflow

```text
Book or existing translation workspace
                   ↓
Source inventory and representative sample
                   ↓
Batch translation, review, and Markdown checkpoints
                   ↓
Coverage check, manuscript, and completion report
```

The workflow follows the book's reading order. It works with volumes, chapters, pages, entries, and illustrated layouts. Each unit has a stable ID and a source location. The [workflow reference](./skills/book-translation/references/workflow.md) explains how to handle an unfamiliar format and how to check the full manuscript.

## Install

Copy the [complete `book-translation` folder](./skills/book-translation/) into the Skills location for your Agent. The folder contains Markdown only. The Agent needs access to the source and a place to save text that survives a chat interruption.

For Codex, the repository can install the Skill into a book workspace. Run these commands from `ying-skills`.

```bash
pnpm install
pnpm migrate --path /path/to/book-workspace --group book-translation --tool codex
```

## Run a translation

Open the book workspace, attach the source or give its path or URL, and invoke the Skill once.

```text
$book-translation Translate this entire book into Simplified Chinese.
```

You can specify a different language, a selected edition or range, a glossary, or a required output format. The Agent handles calibration, review, revision, and delivery. To resume an interrupted task, point the Skill to the existing `translation/` workspace.

Markdown and a completion report are the standard outputs. Word export, OCR, and automatic continuation across chats use the capabilities available in the host. The Agent records any unreadable source or required output that remains outstanding.

Existing `book-translator` material can supply a source snapshot or a draft to review. [Legacy workflow notes](./references/legacy-book-translator.md)
