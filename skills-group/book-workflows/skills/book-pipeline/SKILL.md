---
name: book-pipeline
description: Orchestrates public book or article collection, source-aligned translation and review, and Seed Audio narration into one resumable local delivery. Use for a combined source-to-audio workflow or a dry-run of that workflow.
---

# 书籍音频流水线

接收书籍或文章和期望交付，按任务保存阶段结果。用户可以直接描述译风、发音或其他要求，也可以引用一份提示词。引用时读懂并应用相关内容；没引用就按当前描述和默认流程执行。先读 [编排工作流](references/workflow.md) 和 [共享交接约定](../../references/pipeline-contract.md)。

Google Cloud 翻译和 Ark 音频可以共用项目根的 `.env`。用户指定其他文件时沿用其选择。配置缺失时给用户 [完整项目模板](../../references/.env.example)，并指出已选阶段需要的配置。

1. 识别是新任务还是恢复，固定来源版本、文章顺序、配置、阶段和断点。在实际 Skills 安装位置读取兄弟 Skill 的入口；明确缺失的能力，继续可执行阶段。
2. 调用或遵循 `book-crawl`，抓取并核验指定公开范围。用户提供本地原书或 `SOURCE.md` 时先检查版本和覆盖。读取 `book-translation` 做原生翻译与审校；仅在用户选用 Google Cloud 时使用 `book-translation-api`。
3. 把已核验原文和审定译文交给 `book-audio-api`，按篇、按语种规划朗读并做 dry-run。标题和正文能在单次请求内完成时合为一个请求。若计划拆段，按音频 Skill 的规则核实原因后再提交。付费调用需要用户授权及凭据。仅做 dry-run 时交付计划；Google 路线缺审定译文时把目标语计划标为预估。
4. 每篇每语种默认交付一份 MP3。因模型限制分段时，先按正文顺序合成一份；用户明确要求分文件时照办。对照实际文件和核验记录更新 `PIPELINE.md`，交付原文、审定译文、约定的音频与字幕及完成报告。断点或质量存疑时给出确切范围、状态与续跑位置。

[三篇伊索寓言示例](assets/example-aesop.json)
