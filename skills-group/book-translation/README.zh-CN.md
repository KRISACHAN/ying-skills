[English](./README.md) | **简体中文**

# Book Translation

把整本书或指定范围一次交给 Agent 的通用 Skill Group。Agent 自行提取原文、分批翻译、审校、断点接续和交付。

## Skills

| Skill | 用途 |
| --- | --- |
| [`book-translation`](./skills/book-translation/SKILL.md) | 翻译并审校来自本地文件、扫描件或网页版的书籍，保存断点并核对内容覆盖。 |

## 工作流程

```text
原书或已有翻译工作区
        ↓
建立原文清单和代表性试译
        ↓
分批翻译、审校和保存 Markdown 进度
        ↓
覆盖核对、合稿和完成报告
```

流程遵循原书的阅读顺序，可按卷、章、页、条目或图文版面组织。每个单元都有稳定 ID 和可回溯的原文位置。[工作流规范](./skills/book-translation/references/workflow.md) 说明遇到陌生格式时如何提取内容，以及合稿时如何核对范围。

## 安装

将 [完整 `book-translation` 目录](./skills/book-translation/) 复制到所用 Agent 的 Skills 位置。目录内只有 Markdown 文件。Agent 需要能读取原书，并有可持久保存文本的工作区。

Codex 也可以通过仓库的迁移工具安装。在 `ying-skills` 目录运行以下命令。

```bash
pnpm install
pnpm migrate --path /书籍工作区的绝对路径 --group book-translation --tool codex
```

## 发起翻译

打开书籍工作区，附上原书或提供路径、网址，然后调用一次 Skill。

```text
$book-translation 把这本书完整翻成简体中文。
```

也可以指定目标语、书籍版本、翻译范围、术语表或必需的交付格式。Agent 自行完成试译、审校、修订和交付。任务中断后，将已有的 `translation/` 工作区交给 Skill 即可接续。

标准交付为 Markdown 和完成报告。Word 导出、OCR 和跨对话自动续跑使用当前宿主提供的能力。Agent 会登记无法读取的原文或仍有缺口的必需交付。

已有 `book-translator` 产物可以作为原文快照或待审草稿。[旧版工具衔接](./references/legacy-book-translator.md)
