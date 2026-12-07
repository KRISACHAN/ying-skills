[English](./README.md) | **简体中文**

# 书籍工作流

面向书籍任务的通用 Skill Group，提供公开网页书籍抓取、书籍翻译和 Google Cloud Translation v3 API 翻译。Agent 可以用本地原文资料包衔接抓取和翻译。

## Skills

| Skill | 用途 |
| --- | --- |
| [`book-crawl`](./skills/book-crawl/SKILL.md) | 按阅读顺序保存公开网页书籍，交付本地原文、来源链接和覆盖报告。 |
| [`book-translation`](./skills/book-translation/SKILL.md) | 翻译并审校来自本地文件、扫描件或网页版的书籍，保存断点并核对内容覆盖。 |
| [`book-translation-api`](./skills/book-translation-api/SKILL.md) | 用 Google Cloud Translation Advanced v3 分批生成初译稿，支持续跑、审校与成品导出。 |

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

将所需 Skill 的完整目录复制到相应 Agent 的 Skills 位置。Agent 需要能读取原书，并有可持久保存文本的工作区。API 翻译 Skill 附带配置模板。[book-crawl](./skills/book-crawl/) · [book-translation](./skills/book-translation/) · [book-translation-api](./skills/book-translation-api/)

使用 Antigravity 时，在 `ying-skills` 目录运行以下命令。使用 Codex 时传入 `--tool codex`。两个工具都从项目的 `.agents/skills/` 加载 Skills。

```bash
pnpm install
pnpm migrate --path /书籍工作区的绝对路径 --group book-workflows --tool antigravity
```

在 Antigravity 桌面端或 CLI 可以用 `/book-crawl`、`/book-translation` 或 `/book-translation-api` 显式调用。[Antigravity 调用说明](https://antigravity.google/docs/skills/)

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
