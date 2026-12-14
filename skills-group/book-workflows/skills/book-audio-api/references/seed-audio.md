# Seed Audio 1.5 调用与验收

`generate-audio.mjs` 接收 Agent 根据已确认的台词和语音要求准备的内部 manifest。用户另给的提示词由 Agent 理解并转化为适用要求。脚本负责同步提交、累积预算、下载、哈希校验和续跑。首版支持普通朗读与独立的多语种 MP3。

## 运行方式

从项目根目录调用已安装的 Skill 脚本。任务目录已存在，manifest 路径以任务目录为基准。工作区内的输入与输出使用普通文件和路径，无符号链接。

```bash
node /path/to/book-audio-api/scripts/generate-audio.mjs --workspace ./task --manifest audio/manifest.json --dry-run
node /path/to/book-audio-api/scripts/generate-audio.mjs --workspace ./task --manifest audio/manifest.json --resume
```

使用 Node.js 20+，从 dotenv 加载需要 20.12+。默认读取项目根的 `.env`。将项目根作为命令工作目录，任务可以输出到子目录。用户明确指定其他配置时传入 `--env-file`，相对路径按项目根解析。已注入的进程环境优先。dry-run 的 `envFile` 会显示选定位置和文件是否存在，密钥不足仍可规划。缺少默认文件或 API Key 时，把完整 [.env.example](../assets/.env.example) 提供给用户，说明只有 `ARK_API_KEY` 是生成所需的配置。API Key 仅用于官方 Ark HTTPS 地址，下载 GET 不附带 API Key；两类请求均拒绝重定向。

## 规划每篇朗读

先把同一篇、同一语种的标题和正文按阅读顺序编成一份朗读文本。用实际语速、段间停顿估算整篇时长，并统计包括声音指令和台词在内的最终 prompt 字符数。预计时长至多 5 分钟、且 prompt 至多 10,000 字符时，同篇同语种只放一个 manifest 条目，用户明确要求分段时除外。标题、段落和对话可在一个请求中保留自然停顿，续跑可以整篇为单位。

5 分钟用于给单次 6 分钟硬上限留出余量。整篇预计超过 5 分钟、最终 prompt 超出字符限制、实测发生截断，或用户明确要求分段时，才沿自然段或句子边界拆分。超长文章拆分后可把每段控制在 2–4 分钟。dry-run 同篇同语种出现多个请求时，核对整篇估时、字符数和实际分段原因，然后再提交。比如预计 2 分多钟、完整 prompt 约 700 字符的报道，标题与正文一起生成一份 MP3。

## Manifest

此清单仅供方舟脚本使用。在 `book-audio` 完成选择后单独生成，勿把全局的 `auto` 或 `agent` 配置传给脚本。旧版未标注服务的方舟清单仍可恢复。回退时脚本只统计方舟尝试，若任务有总次数上限，脚本累计上限至多为总上限减去已占用的宿主次数。剩余额度不足时不提交。沿用原任务目录、已有方舟记录和用户明确授权的上限。

```json
{
  "schemaVersion": 1,
  "splitVersion": "paragraph-v1",
  "maxRequests": 6,
  "maxEstimatedMinutes": 15,
  "audio": {
    "provider": "seed-audio",
    "mode": "narration",
    "format": "mp3",
    "watermark": true,
    "includeSubtitles": true
  },
  "segments": [
    {
      "id": "001.en.001",
      "articleId": "001",
      "unitIds": ["001"],
      "language": "en",
      "textPath": "audio/text/001.en.001.txt",
      "textSha256": "<SHA-256 of the UTF-8 file>",
      "finalPrompt": "A single narrator reads with a calm American English voice and no music. Read exactly: “The actual reading text.”",
      "estimatedSeconds": 12,
      "output": "audio/en/001.mp3"
    }
  ]
}
```

`finalPrompt` 必须完整包含对应纯文本文件去掉首尾空白后的台词。事先决定哪些脚注、图像说明或标记应读。不同语种或文章的风格应进入各自的最终 prompt。脚本维护最终发出的请求指纹。

可选 `audio.sampleRate`、`speechRate`、`loudnessRate`、`pitchRate` 映射为真正的请求字段。参考音频为 `audio.referenceAudio` 或分段级 `referenceAudio` 数组，每项包含 `url`。已注册引用用 `speaker://` 或 `file://`；直接 HTTPS 参考 URL 另需 `version`，用版本或 SHA-256 标记内容，按数组次序在 prompt 中用 `@音频1` 等引用。直接 URL 指向用户授权的 MP3/WAV，每段 2–30 秒且不超过 15 MB，最多 6 个参考。脚本不会上传本地参考文件。

默认保留方舟片尾节奏水印，验收允许这一片尾标识。用户明确要求连片尾也无额外声音时设 `watermark: false`。正文期间遵守用户的音乐和音效要求。字幕由 `includeSubtitles` 控制，缺失的格式会在摘要中列出。

## 恢复和验收

- 台账保存在 `audio/state/ledger.json`，包含历史请求指纹、状态、次数和必要时的临时签名 URL。该目录为私有任务状态。每次 POST 前先持久化计数。疑似已提交的超时、连接中断或服务端错误保留为 `unknown`。若进程硬中断留下 `audio/state/run.lock`，确认其中记录的进程已经终止后移除陈旧锁，保留台账。
- 已生成时优先重取原下载；音频和字幕分别恢复。已下载的文件用 SHA-256 验证，已下载后变化的文件按用户文件保留。相同指纹再次执行不会重新付费。变更分段使用新指纹，保留旧版本。
- 用户明确授权后，可用 `--retry-segment <id>` 提交需要重新生成的指定段落，且使用同一台账。配置提高 `maxRequests` 不会扩充历史授权，用户确实提高了任务的累计授权时传入 `--authorize-max-requests <累计上限>`，并同步任务配置。所有 POST 尝试均计数，下载不计数。超过预算、权限错误或持续限流时查看结构化摘要。
- 金额上限需要明确的单位价格、币种与计费步长。对每次拟提交以及结果未知的请求，用 6 分钟上界预留；对已确认成功的请求记录 API 返回的计费用量。实际扣费以账单为准。估算分钟上限只用于计划。
- 音频先做媒体类型、签名、非空和 SHA-256 校验。FFmpeg 在命令搜索路径中可用时还会完整解码；否则标记 `decoder_unavailable`，由宿主可用的工具补做。听检或独立转写用于确认内容覆盖、语种和风格。逐段核对实际时长；拿到字幕或状态 `downloaded` 时，内容核验仍是 `pending`。
- 同篇同语种的技术性分段按正文顺序合并成一个交付 MP3，工作分段留作续跑。检查成品可解码、衔接顺序和总时长。使用已有片段完成合并，避免重新提交。用户明确要求分文件时依其要求交付。合并工具缺失或合成失败时，在报告中标明单文件成品待完成。

同步接口和响应结构见 [火山方舟音频生成 API](https://console.volcengine.com/ark/region%3Acn-beijing/docs/generate-audio-api)。
