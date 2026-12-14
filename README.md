**English** | [简体中文](./README.zh-CN.md)

# ying-skills

Reusable AI skill groups and migration tooling for local projects.

The repository keeps each skill group in a tool-neutral source format, then generates and merges the corresponding project-level skill layout for supported AI coding tools.

## Repository Layout

```text
ying-skills/
├── scripts/
│   ├── generate-skills.mjs
│   └── migrate-skills.mjs
└── skills-group/
    ├── code-engineering/
    │   ├── README.md
    │   ├── README.zh-CN.md
    │   ├── references/
    │   └── skills/
    ├── chatgpt-integration/
    │   ├── README.md
    │   ├── README.zh-CN.md
    │   ├── references/
    │   └── skills/
    └── book-workflows/
        ├── README.md
        ├── README.zh-CN.md
        ├── references/
        └── skills/
```

- `skills-group/` is the source-of-truth directory for reusable Skill Groups.
- `scripts/` generates tool-specific layouts and merges them into existing projects.
- Generated output is not committed. Source skills and shared references remain tool-neutral.

## Quick Start

```bash
pnpm install
pnpm generate
pnpm migrate
```

Generate a specific group/tool combination:

```bash
pnpm generate --group code-engineering --tool codex
pnpm generate --group code-engineering --tool claude --tool gemini
pnpm generate --group chatgpt-integration --tool codex
pnpm generate --group book-workflows --tool antigravity
```

Non-interactive migration:

```bash
pnpm migrate \
  --path ../ying-knowledge \
  --group code-engineering \
  --tool codex

# Example: install the ChatGPT local/private integration skills
pnpm migrate \
  --path ../your-project \
  --group chatgpt-integration \
  --tool codex
```

Migration is merge-based: unrelated project files are preserved and colliding generated files follow the migration overwrite flow. Removed source Skills are not automatically deleted from target projects.

## Supported AI Tool Layouts

| Tool | Project-level Skills directory |
| --- | --- |
| OpenAI Codex | `.agents/skills/` |
| Google Antigravity | `.agents/skills/` |
| Cursor | `.cursor/skills/` |
| Gemini CLI | `.gemini/skills/` |
| Claude Code | `.claude/skills/` |
| Kiro | `.kiro/skills/` |
| GitHub Copilot | `.github/skills/` |

Selecting Codex and Antigravity together migrates one shared copy to `.agents/skills/`. [Antigravity skill locations](https://antigravity.google/docs/skills/)

Generated artifacts are written under:

```text
skills-group/<group>/.generated/
```

Each generated Skill is self-contained. Shared group references are bundled into that Skill under `references/_shared/`, while the source repository maintains one copy of the shared group guidance.

## Skill Groups

### [Code Engineering](./skills-group/code-engineering/)

A general-purpose engineering workflow for AI-assisted software development and brownfield refactoring.

```text
Guardrails
  ↓
Architecture Analysis
  ↓
Solution / Refactor Planning
  ↓
Implementation + Verification
```

Support capabilities include separate **structured code comments** and **engineering documentation** Skills. Code comments form a code-level semantic knowledge layer for requirements, capabilities, responsibilities, boundaries, contracts, lifecycle, and tradeoffs; engineering documentation manages README, AGENTS, ADRs, architecture indexes, and progressive repository navigation.

An independent optional Review subsystem can be applied to refactoring, features, bug fixes, architecture proposals, and ordinary implementation work.

The `git-commit` support Skill drafts and validates messages using target-project conventions, defaults to Chinese Conventional Commits with selective Lore decision trailers, and verifies commits for injected AI/tool attribution. It creates local commits when requested and supports message-only drafts.

The default engineering baseline emphasizes Refactoring, Clean Code, module-first and layered architecture, Ports & Adapters, Strategy/Plugin where justified, structured semantic context for humans and AI, anti-overengineering, and evidence-based verification.


### [ChatGPT Integration](./skills-group/chatgpt-integration/)

Integration capabilities for connecting ChatGPT with local and private environments.

The initial `local-workspace` Skill connects selected local code and documentation to regular ChatGPT through a filesystem MCP server and OpenAI Secure MCP Tunnel. It defaults to read-only access and can switch to read-write only after an explicit user request.

Its intended workflow is:

```text
Local/private project context
           +
       Web Search
           ↓
regular ChatGPT
           ↓
research / architecture / solution design
```

Generate it:

```bash
pnpm generate -- \
  --group chatgpt-integration \
  --tool codex
```

Or migrate it into an existing project:

```bash
pnpm migrate -- \
  --path ../your-project \
  --group chatgpt-integration \
  --tool codex
```

Then invoke the generated `local-workspace` Skill. It guides workspace-root selection, read-only/read-write mode selection, filesystem MCP setup, OpenAI Secure MCP Tunnel, ChatGPT connection, and end-to-end verification. Read-only is the default; enabling writes must not broaden the authorized workspace roots.

### [Book Workflows](./skills-group/book-workflows/)

Portable Skills for collecting public web books or articles, reviewing translations, and narrating them with the current agent’s speech tools. Volcengine Ark Seed Audio 1.5 can handle unsupported parts. Run an individual stage or use the resumable pipeline.
