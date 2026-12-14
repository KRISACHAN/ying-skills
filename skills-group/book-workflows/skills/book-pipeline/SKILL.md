---
name: book-pipeline
description: Orchestrates public book or article collection, source-aligned translation, review and agent-first narration into one resumable delivery. Use for combined source-to-audio tasks and dry-runs.
---

# 书籍音频流水线

接收书籍或文章和期望交付，按任务保存阶段结果。用户可以直接描述译风、发音等要求，也可以引用提示词。只在明确引用时读取并应用相关要求。先读[编排工作流](references/workflow.md)和[共享交接约定](../../references/pipeline-contract.md)。

1. 识别新任务或恢复，固定来源版本、文章顺序、配置、阶段和断点。在实际安装目录读取用到的兄弟 Skill，缺少能力时继续可执行阶段。
2. 用 `book-crawl` 获取并核验指定公开范围。已有本地原书或 `SOURCE.md` 时先检查版本和覆盖。默认用 `book-translation` 做原生翻译与审校，仅在用户选用 Google Cloud 时使用 `book-translation-api`。
3. 把已核验原文和审定译文交给 `book-audio`。用户说“用火山的 API 转语音”时，对指定范围设 `audio.provider=seed-audio`，直接走 `book-audio-api`，不试用宿主语音，翻译方式保持不变。未指定时优先当前 Agent 的语音工具（如小浣熊中可用的 Seko），确实不能完成时才对缺项回退。遵守预算和外发限制。先规划再生成，dry-run 到计划为止。仅在选用相应 API 时检查[项目配置](../../references/.env.example)。
4. 每篇每语种默认交付一份 MP3。对照实际文件和核验记录更新 `PIPELINE.md`，交付原文、审定译文、约定的音频与字幕及完成报告。标明未完成范围、原因与续跑位置。

[三篇伊索寓言示例](assets/example-aesop.json)
