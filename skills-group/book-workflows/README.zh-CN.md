[English](./README.md) | **简体中文**

# 书籍工作流

可迁移的书籍 Skill Group，支持抓取公开网页书籍与文章、翻译审校和多语言朗读。翻译和朗读默认优先使用当前 Agent 的能力。

## Skills

| Skill | 用途 |
| --- | --- |
| [`book-crawl`](./skills/book-crawl/SKILL.md) | 按阅读顺序保存公开网页书籍，交付本地原文、来源链接和覆盖报告。 |
| [`book-translation`](./skills/book-translation/SKILL.md) | 翻译并审校来自本地文件、扫描件或网页版的书籍，保存断点并核对内容覆盖。 |
| [`book-translation-api`](./skills/book-translation-api/SKILL.md) | 用 Google Cloud Translation Advanced v3 分批生成初译稿，支持续跑、审校与成品导出。 |
| [`book-audio`](./skills/book-audio/SKILL.md) | 用当前 Agent 的语音工具朗读已核验原文或审定译文，必要时按篇、按语种回退。 |
| [`book-audio-api`](./skills/book-audio-api/SKILL.md) | 专门处理火山方舟 Seed Audio 1.5 的生成、恢复和核验。 |
| [`book-pipeline`](./skills/book-pipeline/SKILL.md) | 在同一可续跑任务中完成抓取、翻译、审校和音频交付。 |

## 工作流程

```text
原书文件、抓取资料包或已有翻译工作区
        ↓
建立原文清单和代表性试译
        ↓
分批翻译、审校和保存 Markdown 进度
        ↓
覆盖核对、合稿和完成报告
```

流程遵循原书的阅读顺序，可按卷、章、页、条目或图文版面组织。每个单元都有稳定 ID 和可回溯的原文位置。[工作流规范](./skills/book-translation/references/workflow.md) 说明遇到陌生格式时如何提取内容，以及合稿时如何核对范围。

## 安装

迁移整个 Skill Group 会一并打包各 Skill 的共享规范。Agent 需要能读取原书，并有可持久保存任务文件的工作区。

使用 Antigravity 时，在 `ying-skills` 目录运行以下命令。使用 Codex 时传入 `--tool codex`。两个工具都从项目的 `.agents/skills/` 加载 Skills。

```bash
pnpm install
pnpm migrate --path /书籍工作区的绝对路径 --group book-workflows --tool antigravity
```

在 Antigravity 桌面端或 CLI 用斜杠加 Skill 名称显式调用，例如 `/book-pipeline`。[Antigravity 调用说明](https://antigravity.google/docs/skills/)

## 交付朗读音频

```text
$book-pipeline 使用三篇伊索寓言示例，审校简体中文译文，规划独立的中英文 MP3。本次只做 dry-run。
```

已有原文或审定译文时，直接用 `$book-audio`。在支持本地文件的小浣熊等宿主中，也可让 Agent 读取本组的 `skills/book-audio/SKILL.md` 或 `skills/book-pipeline/SKILL.md`，保留共享规范和其他 Skill 的目录结构。

| 需求 | `audio.provider` | 调用示例 |
| --- | --- | --- |
| 优先宿主，无法完成时回退 | `auto`（默认） | `$book-audio 把这三篇审定稿分别读成 MP3。` |
| 仅用宿主 | `agent` | `$book-audio 只用小浣熊中的 Seko，无法生成时保留朗读稿。` |
| 指定火山方舟 | `seed-audio` | `$book-audio 用火山的 API 把这篇中文译文转成语音。` |

也可以说“把这本书翻译成中文，用火山的 API 转语音”。`book-pipeline` 会保留原有翻译方式，朗读直接使用方舟 Seed Audio 1.5。说“做不了再用火山”则保留自动选择。

在小浣熊中优先检查 Seko 是否可调用，其他宿主检查各自的语音工具。宿主能完成时无需方舟密钥。若只有英文无法合成，就只为英文评估方舟。dry-run 不试音、不提交合成。正式回退遵守外发限制和已有付费授权，结果未知的任务先查询原服务。

Google Cloud 翻译和方舟音频按需共用项目根目录的 `.env`，也可指定其他配置文件。[三篇寓言示例](./skills/book-pipeline/assets/example-aesop.json) · [方舟配置](./skills/book-audio-api/assets/.env.example) · [完整项目模板](./references/.env.example)

译风、语速、口音等要求可以直接说，也可以引用已有提示词。没有额外要求时，直接发起任务即可。

在仓库根目录运行下列命令验证方舟脚本。也可将 `AUDIO_TEST_EXAMPLE_WORKSPACE` 指向备有六份朗读稿和方舟专用 manifest 的寓言任务目录。离线测试不调用宿主语音工具。

```bash
node --test skills-group/book-workflows/skills/book-audio-api/scripts/generate-audio.test.mjs
```

## 发起翻译

打开书籍工作区，附上原书或提供路径、网址，然后调用一次 Skill。已有抓取资料包时，提供本地 `SOURCE.md` 即可。

```text
$book-translation 把这本书完整翻成简体中文。
```

也可以指定目标语、书籍版本、翻译范围、术语表或一种以上的交付格式。例如在请求后加上「只交付 PDF」或「同时交付 Word 和 Markdown」。Agent 自行完成试译、审校、修订和交付。任务中断后，将已有的 `translation/` 工作区交给 Skill 即可接续。

PDF (`.pdf`)、Word (`.docx`) 和 Markdown (`.md`) 都从同一份审定稿导出。Agent 逐个核验成品，并记录宿主无法生成的必需格式。未指定格式时，交付 Markdown 和完成报告，宿主支持时一并交付 Word。

## 使用 Google Cloud Translation v3 翻译

配置 Google Cloud 项目和已有服务账号或 Application Default Credentials。原先给 `book-translator` 设置的 `GOOGLE_CLOUD_*`、`GOOGLE_CLIENT_EMAIL` 和 `GOOGLE_PRIVATE_KEY` 可以复用。[配置模板](./skills/book-translation-api/assets/.env.example) · [API 调用说明](./skills/book-translation-api/references/google-cloud.md)

```text
$book-translation-api 用 Google Cloud Translation v3 把这本书翻成简体中文，只交付 PDF。
```

Agent 分批调用 API、保存可续跑的译稿、审校并导出指定格式。也可以先要求估算字符数，再决定是否执行。

## 抓取公开网页书籍

把书籍的公开入口或目录发给 Agent。

```text
$book-crawl https://example.org/book
```

抓取完成后会交付按顺序编排的原文、`SOURCE.md` 索引和抓取报告。也可以在同一条消息中要求 `$book-crawl` 抓取后，接着用 `$book-translation` 翻译已保存的原文。[抓取与翻译交接规范](./skills/book-crawl/references/workflow.md)

已有 `book-translator` 产物可以作为原文快照或待审草稿。[旧版工具衔接](./references/legacy-book-translator.md)
