---
name: book-audio-api
description: Generate or resume MP3 narration with Volcengine Ark Seed Audio 1.5. Use for explicit requests such as “用火山的 API 转语音” or “指定火山方舟朗读”, existing Ark jobs, or confirmed fallback from book-audio. For general narration use book-audio first.
---

# Seed Audio 1.5 朗读

用户指定本 Skill 或要求用火山 API 转语音时直接使用方舟，无需先试宿主工具。恢复已有方舟任务或接收 `book-audio` 确认的回退时也使用本 Skill。普通朗读优先读取同组 `book-audio/SKILL.md`。先核对未决任务、外发权限和剩余预算，将确需方舟处理的条目写入专用清单，设 `audio.provider` 为 `seed-audio`。不要重复提交符合要求的成品、处理中或结果未知的条目。

接收已核验的原文、审定译文或已有音频任务。可以直接说“用普通话朗读这份审定译文，交付 MP3”，也可以引用提示词来说明语音要求。用户引用了就阅读并应用相关要求；否则根据正文和当前描述准备朗读。先读 [调用与验收](references/seed-audio.md)；接手上游任务时查阅 [交接约定](../../references/pipeline-contract.md)。

1. 每篇每语种默认生成并交付一份 MP3。先把标题、正文和声音要求写进同一份朗读指令，按指定语速和停顿估算整篇。用户未要求分段且预计不超过 5 分钟、最终指令不超过 10,000 字符时，只规划一次请求。标题与正文间的停顿在同一请求中表达。
2. 从项目根目录运行 dry-run，核对次数、估算和预算。同篇同语种出现多个请求时，先按参考文档核实分段原因。默认读取项目根的 `.env`，用户指定其他文件时沿用其选择。缺少默认文件或 `ARK_API_KEY` 时，先告知应配置的位置，给出完整 [配置模板](assets/.env.example) 并说明生成只必填 `ARK_API_KEY`。dry-run 可以继续；付费尝试需要可用密钥和用户明确授权。
3. 运行同一个 runner，始终复用任务根和提交台账。已成功提交而下载中断时继续下载。提交结果未知、下载链接失效或需要重新生成时，先核对已有产物、尝试次数和明确授权。
4. 因模型限制分段时，核验各段后按正文顺序合成一份 MP3，保留分段供续跑。用户明确要求分文件时照办。将最终音频和检查结果登记到 `audio/AUDIO.md`，标注可用字幕、内容核验状态、请求次数及续跑位置。
