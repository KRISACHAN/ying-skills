---
name: book-audio-api
description: Generates and resumes MP3 narration from reviewed book or article text with the Volcengine Ark Seed Audio 1.5 API. Use for standalone narration, per-language voice prompts, subtitles, or the audio phase of a book pipeline.
---

# Seed Audio 1.5 朗读

接收已核验的原文、审定译文或已有音频任务。可以直接说“用普通话朗读这份审定译文，交付 MP3”，也可以引用提示词来说明语音要求。用户引用了就阅读并应用相关要求；否则根据正文和当前描述准备朗读。先读 [调用与验收](references/seed-audio.md)；接手上游任务时查阅 [交接约定](../../references/pipeline-contract.md)。

1. 确认朗读范围和语音要求。按自然边界整理台词，优先一篇一段；标题和正文都应覆盖。把适用的声音要求和完整台词写进最终朗读指令。
2. 从项目根目录运行 dry-run，核对次数、估算和预算。默认读取项目根的 `.env`，用户指定其他文件时沿用其选择。缺少默认文件或 `ARK_API_KEY` 时，先告知应配置的位置，给出完整 [配置模板](assets/.env.example) 并说明生成只必填 `ARK_API_KEY`。dry-run 可以继续；付费尝试需要可用密钥和用户明确授权。
3. 运行同一个 runner，始终复用任务根和提交台账。已成功提交而下载中断时继续下载。提交结果未知、下载链接失效或需要重新生成时，先核对已有产物、尝试次数和明确授权。
4. 将 runner 的结果和文件检查登记到 `audio/AUDIO.md`。逐段确认实际音频、内容、口音、语速和音乐要求；没有独立音频证据的段落标为待试听。报告给出音频、可用字幕、核验状态、请求次数及续跑位置。
