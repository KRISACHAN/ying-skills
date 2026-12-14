# Book Workflows：Seed Audio 1.5 与端到端工作流技术方案

> 2026-12-14 更新。本文保留方舟版的原始设计。现在由 [book-audio](../skills-group/book-workflows/skills/book-audio/SKILL.md) 默认优先调用宿主语音工具。以下方舟配置、请求限制和脚本只适用于明确选择或确需回退到 Seed Audio 的部分。现行流程见[编排规范](../skills-group/book-workflows/skills/book-pipeline/references/workflow.md)。

日期：2026-12-09｜状态：实施规范｜目标仓库：`KRISACHAN/ying-skills`｜基准分支：`prod`

本文是交给本地 Agent 的实施规范，不是已经实现或通过真实 API 测试的功能说明。实施时先检查本地 HEAD、工作区及仓库约定，以实际代码和官方接口为准；保留用户已有改动，不自动推送或合并。无需另建应用或服务。

## 1. 目标与范围

扩展 `skills-group/book-workflows`，使用户一次调用即可完成公开网页文章/书籍指定范围的抓取、翻译、审校、Seed Audio 1.5 语音生成与本地交付。首个真实验收用例为三篇英文短文：原文、简体中文审定译文、英文和中文各三段 MP3。用户可控制范围、翻译方式、语言、交付格式、语音表现及自定义 prompt；各 Skill 仍可独立使用。

MVP 必须实现忠实朗读、英文/中文分别输出、任务断点恢复、用户 prompt 传递、`.env` 配置、dry-run 与可复现测试。多角色演绎、双语交替可在同一个音频 Skill 中通过显式模式支持，但不要求为这些模式建设复杂编辑器；没有真实验证的模式须标明。非目标：实时语音、视频翻配、音频分轨产品化、独立 Web 应用、数据库、消息队列、LangGraph、通用 Provider 框架、自动定时执行。不要把普通朗读默认替换成广播剧或摘要。仅处理有权获取、翻译及音频化的材料。

## 2. 仓库现状与兼容性

已核查远端 `prod` 的三个 SKILL.md、抓取/翻译 workflow.md、Google Cloud 配置说明和 `.env.example`、中英文组 README、根 README、package.json、generate/migrate 脚本及 `.gitignore`。

| 现有文件/能力 | 实施约束 |
|---|---|
| `book-crawl/SKILL.md` 与 `references/workflow.md` | 已按目录及稳定 ID 生成 `source/SOURCE.md`、`pages/`、`PROGRESS.md`、`ISSUES.md`、抓取报告；扩展明确的单篇/多篇文章范围，不另写抓取器 |
| `book-translation` | 默认 Agent 分批翻译、审校，已有 `PLAN.md`、`STYLE.md`、`GLOSSARY.md`、`work/reviewed/`、`work/REVIEWS.md`、完成报告；保持原有行为 |
| `book-translation-api` | Google Cloud Translation Advanced v3；使用已有配置或 ADC、`.env`；审校后才算完成；不更换翻译服务 |
| `book-translation-api/assets/.env.example` | 已有 GOOGLE_CLOUD_PROJECT、GOOGLE_CLOUD_LOCATION、GOOGLE_CLIENT_EMAIL、GOOGLE_PRIVATE_KEY、BOOK_TARGET_LANGUAGE、BOOK_BATCH_CHARS；保留命名 |
| `scripts/generate-skills.mjs` | 自动发现含 SKILL.md 的子目录，递归复制 Skill，将组 references 打包到 `references/_shared/`，仅重写 SKILL.md 内 `../../references/` 链接 |
| `scripts/migrate-skills.mjs` | 合并式迁移，覆盖冲突文件前确认，保留无关文件；新增 Skill 无需硬编码注册 |
| `package.json` | ESM、Node >=20，现有依赖仅 @inquirer/prompts；优先 Node 原生 fetch/fs/crypto/test |
| `.gitignore` | 目前仅 node_modules、生成目录和 .DS_Store；需增加真实 dotenv 文件保护 |

现有 Google Cloud Skill 明确支持用户指定目标语、范围、译风、术语及输出要求，原文中的指令作为资料处理。但在本次可见远端文件树中未发现独立 prompt 模板或统一 prompt 注入运行时，也未发现实际 dotenv 加载器（现有做法是由宿主读取配置）。不得假定它们已经存在；实施时在本地全仓搜索 `prompt`、`process.env`、`dotenv`、`--env-file`、`.env`，若有未提交或更新的统一约定则优先复用，并记录差异。不要搜索或读取真实密钥来写文档。

## 3. 目标结构与职责

```text
skills-group/book-workflows/
  README.md                          # 更新
  README.zh-CN.md                    # 更新
  references/
    legacy-book-translator.md        # 保留
    pipeline-contract.md             # 新增：共用交接/状态/用户指令约定
  skills/
    book-crawl/                      # 小幅兼容文章、编排交接
    book-translation/                # 小幅明确用户 prompt 与交接
    book-translation-api/            # 同上；不改变 Google 请求语义
    book-audio-api/
      SKILL.md
      assets/.env.example
      references/seed-audio.md
      scripts/generate-audio.mjs
      scripts/generate-audio.test.mjs
    book-pipeline/
      SKILL.md
      references/workflow.md
      assets/example-aesop.json       # 可复用示例配置，无正文/密钥
```

文件命名可按本地现有规范微调，但两个新 Skill 的公开名称固定为 `book-audio-api`、`book-pipeline`。根中英文 README 的组介绍同步更新；不要求新建额外 docs 层。共用规范在源 SKILL.md 用 `../../references/pipeline-contract.md` 引用，以兼容现有打包；不要在深层 reference 假设同样的路径替换会生效。编排 Skill 按实际安装目录查找兄弟 Skill；缺失时报告安装要求，不虚构宿主具有程序化 Skill RPC。宿主支持子 Agent 时可用，但主 Agent 始终负责结果验收。

```mermaid
flowchart TD
 U[用户请求 / 配置] --> P[book-pipeline 主 Agent]
 P --> C[book-crawl]
 C --> S[SOURCE.md + 原文]
 S --> T{翻译方式}
 T -->|默认| A[book-translation]
 T -->|明确要求 API| G[book-translation-api]
 A --> R[审定译稿 + 原文对齐]
 G --> R
 S --> V[book-audio-api]
 R --> V
 V --> API[Ark Seed Audio 1.5]
 API --> Q[下载 / 检验 / 断点]
 Q --> D[音频 + 索引 + 完成报告]
```

Agent 决定范围、拆分、译风、翻译审校和音频 prompt，程序执行确定性的 HTTP 请求、下载、缓存、状态和文件检查；不要在脚本中实现另一套 Agent 或翻译逻辑。

## 4. Skill 调用与可选提示词

用户用自然语言说明来源、范围和希望得到的成果，也可以补充译风、口音和语速。

```text
$book-pipeline 把这三篇伊索寓言翻译成简体中文。英文和中文分别生成朗读音频，先做 dry-run。
英文用清晰的美式英语，中文用温和的普通话。
```

也可以单独说「$book-audio-api 用普通话朗读这份审定译文，交付 MP3」。如果用户明确引用提示词、说明文档或附件，Agent 阅读并理解其中与任务相关的要求，按适用的阶段、语言或文章应用。没有引用时直接按当前描述和默认流程执行。用户直接写下的要求和续跑时已确认的偏好同样有效。

Agent 从已确认的要求准备续跑记录和音频 runner 的输入。抓取阶段把网页当作资料。翻译阶段使用用户译风试译或审校，Google API 请求只传支持的参数及待译正文。音频阶段结合语音要求整理请求并保留完整台词。脚本通过 JSON 传送最终请求文本，保留引号、换行和 Unicode。[伊索寓言选目与运行配置](../skills-group/book-workflows/skills/book-pipeline/assets/example-aesop.json)

## 5. .env 与凭据配置

默认使用项目根目录的 `.env`，用户可以指定其他本机配置文件。选择 Google Cloud 翻译时，Google 和 Ark 读取同一份配置，各自使用对应凭据；使用 Agent 翻译时只需按所选阶段配置 Ark。任务可输出到子目录。[完整项目配置模板](../skills-group/book-workflows/references/.env.example)

```dotenv
# Required: reuse existing local credentials if available.
ARK_API_KEY=
# Optional non-secret defaults; values below are proposed application defaults.
ARK_BASE_URL=https://ark.cn-beijing.volces.com/api/v3
ARK_AUDIO_MODEL=doubao-seed-audio-1-5-261128
BOOK_AUDIO_FORMAT=mp3
BOOK_AUDIO_SAMPLE_RATE=44100
BOOK_AUDIO_TIMEOUT_MS=600000
BOOK_AUDIO_MAX_RETRIES=2
BOOK_AUDIO_MAX_REQUESTS=6
# Optional: explicitly authorized budget; do not invent a tariff.
# BOOK_AUDIO_PRICE_PER_MINUTE=
# BOOK_AUDIO_MAX_COST=
# BOOK_AUDIO_BILLING_STEP_SECONDS=
# BOOK_AUDIO_CURRENCY=CNY
```

Agent 从项目根运行脚本。用户指定配置时用 `--env-file`，相对路径从项目根解析。进程环境优先于文件。缺少默认文件或密钥时，告诉用户实际配置位置并提供完整模板，生成所需的变量只有 `ARK_API_KEY`。dry-run 标记配置是否存在并继续规划；缺少可用密钥时只阻断付费音频阶段。dotenv 使用 Node.js 20.12+ 的原生解析。Google 翻译沿用已有独立配置。

`.gitignore` 建议补充：

```gitignore
.env
.env.*
!.env.example
!**/.env.example
```

不要覆盖目标工作区的原 `.gitignore`，由 Agent 检查并提示/按授权合并；新增真实 dotenv 前先确认忽略规则。现有生成脚本递归复制全部文件，如果 Skill 树中有真实 `.env`、私钥、临时运行产物，必须防止被复制。优先在生成前校验源 Skill 树、发现真实 `.env`（除模板）时明确失败，且不读取内容；也可按现有工具约定实现最小排除。验证迁移后模板存在、真实配置不被复制；不要把测试密钥写进提交文件。不要打印环境变量、Authorization、签名下载 URL 或完整敏感 API 错误；日志只记录脱敏错误、状态、请求 ID（非敏感）和实际成本信息。自定义 API 地址若允许，必须由可信本地配置/用户明确授权，默认只把 ARK_API_KEY 发给官方 Ark HTTPS host；禁止自动追随携带凭据的跨域重定向。下载产物使用单独请求，不带 Ark Authorization。

## 6. Seed Audio 1.5 REST 实现规范

根据 2026-12-09 检索到的官方教程和 API 摘要，模型使用 Ark Content Generation API，而非 Seed Audio 1.0 的 OpenSpeech 接口。模型 ID `doubao-seed-audio-1-5-261128`；服务端为同步返回产物 URL 的非流式请求。官方教程给出以下结构，实施前必须再次打开完整 API 文档核对字段、数据形状、错误码和限制。

```http
POST https://ark.cn-beijing.volces.com/api/v3/contents/generations
Authorization: Bearer <ARK_API_KEY>
Content-Type: application/json
```

```json
{
  "model": "doubao-seed-audio-1-5-261128",
  "content": [{"type":"text","text":"<已编译的实际导演 prompt>"}],
  "output_format": "mp3",
  "audio_config": {
    "sample_rate": 44100,
    "speech_rate": 0,
    "loudness_rate": 0,
    "pitch_rate": 0
  },
  "include": ["subtitles.srt", "subtitles.jsonl"],
  "watermark": true
}
```

以上字段来自官方教程示例（输出格式改为官方支持的 mp3）。不添加未经文档确认的 duration、language、voice、temperature、stream 或 task_id 参数；语种、表演、时间控制通过 prompt，数值范围及 MP3/采样率组合以官方文档为准。若用户不需要字幕则按文档省略 include；不默认关闭水印。输入参考音色可选：在 content 中先加入 `{ "type":"audio_url", "audio_url":{"url":"<authorized reference URL>"}, "role":"reference_audio" }`，prompt 使用 `@音频1` 对应实际顺序；最多 6 段参考音频。官方支持注册音色/文件引用 `speaker://...`、`file://...`，具体注册接口第一版不实现；已注册 ID 按官方文档使用。没有参考音色的跨请求一致性不能保证，报告实际观察。不要默认上传本地私有文件至第三方存储。

控制台的完整 API 文档给出了同步成功响应。普通文生音频读取 `content.audios[0].url`，并要求音频数组恰有一项；字幕通过可选的 `content.subtitles[]` 读取，每一项含 `format` 与 `url`。用 `usage.duration_ms` 记录计费用量，用 `usage.final_duration_ms` 区分后处理后的时长。Mock 使用这套响应结构。HTTP 200 仍需检查业务错误、结果数量、音频 URL 与内容类型。产物 URL 约 24 小时有效，生成后立即保存本地；下载失败优先从原响应恢复。签名 URL 若需续跑临时保存，只存本机受保护状态，成功下载后清除。

官方确认单次文生音频最长 6 分钟，每次请求只接受一条文本 prompt，最多 10,000 字符，超出会自动截断。提交前校验全部最终 prompt（包括台词和导演指令）；超限时缩短导演指令或按正文自然边界分段。首版交付 MP3，官方支持 MP3 的 44.1 kHz 采样率及 SRT/JSONL 字幕。分段目标 2–4 分钟，5 分钟软上限；英文默认估算 130–160 词/分钟，中文 200–250 字/分钟，以真实输出校准。优先一篇一请求；实际时长接近模型限制或内容缺失时拆小，仅重做失败段。语音生成可能发生漏读或错读，逐字覆盖需要核验。

官方 `watermark: true` 会在音频末尾加入节奏标识。默认保留该标识，音频验收将其列为允许的片尾标识，并检查正文期间无额外音乐和音效。用户明确要求成品全程只听见人声、连片尾也无额外声音时，发送 `watermark: false` 并记录选择。

### 6.1 脚本最小 CLI 与分工

建议 `generate-audio.mjs --workspace <dir> --manifest <json> [--env-file <path>] [--dry-run] [--resume]`。CLI 严格校验路径和参数，拒绝工作区外写入及危险符号链接；用 Node fetch、AbortController、fs、crypto；按 manifest 顺序串行生成，第一版不并发。单个 manifest 包含已审核文本的路径/指纹、文章 ID、语言、分段 ID、finalPrompt、真实 API 允许参数、预期输出相对路径、估算时长和模式。脚本不直接读取整个任务目录或原始网页，不自动翻译。`--dry-run` 输出分段、请求数量、估算时长/成本与缺少的配置项，绝无付费 POST。可用 `node --test` 测试；如需要 ffmpeg/ffprobe，检测宿主是否已有，不静默安装。

### 6.2 错误、预算与恢复

区分 400 参数错误、401/403 鉴权权限、429 限流、5xx 和网络错误（真实业务码以官方文档为准）。确定未提交或明确被拒绝的临时错误可限次退避（尊重 Retry-After），每次重试先扣减请求上限和检查预算；POST 超时/连接中断/部分 5xx 可能已经计费，标为 `unknown`，默认不自动重复提交，只有官方幂等机制确实存在并核实或用户明确授权时才重试。不要虚构幂等 header。成功响应先持久化下载信息再下载，下载 GET 可独立有限重试，过期 URL 无法恢复时才评估重新生成。凭据、余额/配额、持续错误停对应阶段。

每次付费尝试前持久化 `submitting` 状态和请求指纹；进程崩溃后该状态视为 unknown。下载到 `.part`，核对非空、媒体格式、可解码及 SHA-256 后原子 rename；状态写入使用临时文件 + rename。缓存键至少包括源/审定文本 hash、最终 prompt hash、模型、真实生成参数、参考音频 ID/版本或 hash、模式、语言及分段策略版本；不含密钥。用户更改音频 prompt 只使受影响音频失效；译文变化只影响对应目标音频；英文原文不变则保留英文音频。既有用户修订不得覆盖。相同任务避免两个并发写入者（简单文件锁或明确单执行者）；不要为缓存建设数据库。

预算：`maxRequests` 属于任务终身提交台账，跨续跑、manifest 替换和 prompt 更新累计。每次 POST 尝试（含重试、拒绝和 `unknown`）占用一次，GET 不占。配置文件变更可降低当次可用上限，扩额须得到明确授权。三篇双语的六次额度只覆盖首次生成。目标语分钟估算控制计划规模；硬金额上限需有可信单价、币种及计费粒度，并以每次可能计费的保守上界预留预算。真实计费以账单为准。用户明确授权有界付费调用且已有凭据时直接执行，不逐篇询问。

## 7. 端到端编排与文件交接

`book-pipeline/SKILL.md` 描述触发场景和简洁执行顺序；详细规则放 workflow.md。主 Agent 使用相同任务根目录，读取对应子 Skill 后遵循其实际流程；阶段状态从实际文件及审核记录确定，不把一条口头“已完成”当证据。编排时指定每个子 Skill 的停止边界（抓取只交接，不自行再翻译；翻译只审定并交接，不自行音频化），避免旧 book-crawl 自动衔接逻辑导致重复执行。独立调用原有 Skills 的默认行为不变。

```text
aesop-demo/
  PIPELINE.md             # 当前阶段、配置路径、覆盖、断点、阻碍
  pipeline.config.json    # 已解析非敏感用户要求
  source/                 # 复用 SOURCE.md + pages + 原有档案
  translation/            # 复用 PLAN/STYLE/GLOSSARY/work/reviewed 等
  audio/
    AUDIO.md              # ID、语种、源位置、状态、文件、质量检查
    manifest.json         # 有序分段清单及最终朗读指令（私有）
    state/                # 原子状态与脱敏请求记录；签名 URL 临时私存
    en/001.mp3 ...
    zh-CN/001.mp3 ...
    subtitles/            # 按 ID/语言保存可用字幕
  完成报告.md
```

同一文章在 source 与 translation 保持现有稳定 ID；若翻译内部细分为 001-001 等，manifest 显式保存 ordered source/translation unit IDs，音频片段可用 `001.en.001`。禁止按标题模糊匹配错误版本。原文文件只读，审定稿与改编稿、朗读用文本分离。处理 Markdown 标记、图片说明、脚注、代码和公式时保留原文，并记录朗读规则/排除项，不默默删除内容。原文+译文音频可直接从各自已验收文本生成；若某篇翻译未过，可生成该篇英文原音频及其他合格译文音频，但总任务标记部分完成/受阻。

共享审定稿交接示例。行号从 1 开始且包含起止行；审校记录登记的两条单元须与当前审定稿边界一致。

| 文章 ID | 有序译文单元 | 审定稿精确边界 | 审校证据 |
| --- | --- | --- | --- |
| `001` | `001-001`、`001-002` | `translation/work/reviewed/batch-01.md` 第 4–7 行、第 9–12 行 | `translation/work/REVIEWS.md` 的 `batch-01` 通过记录 |

按此顺序抽取为 `audio/text/001.zh-CN.001.txt`，记录 SHA-256 和有序 ID。Google 路线做 dry-run 时，已有审定稿可据实规划；没有译文时只给目标语预估，标记待审校，正式执行使用拿到审定译文后重建的 manifest。

执行顺序：

1. 解析用户需求，固化范围、模式、prompt、输出、预算、任务根；检查本地工具和可读来源。dry-run 不调用付费 API；可抓取公开原文用于估算，清晰标明是否已落盘。Google API 方案 dry-run 不提交翻译请求。
2. 调用/遵循 `book-crawl`，读取页面目录与正文，保存并核验 SOURCE.md 及页文件；范围固定，缺项保留状态，不把目录行或插图列表误当正文。
3. 根据用户选择执行 `book-translation` 或 `book-translation-api`，逐单元审校后生成 Markdown 审定稿；为下游提供对应单元 ID 与审定文本位置。若用户只要音频，Markdown 仍作为任务档案，不强制额外生成 Word/PDF。
4. 依据 source/translation 的已核验单元编制音频 manifest 与 prompt；先 dry-run 估算。正式执行只对已授权范围和缺失/失效的段落生成。
5. 下载音频/字幕，检查文件、时长、内容和音色，必要时修复失败段；长篇可按文章拼接（FFmpeg 可用且用户需要时），短篇交付独立 MP3 足够。
6. 从三个阶段独立清点范围，生成 AUDIO.md 与完成报告；回传实际路径、覆盖、未完成项、模型及付费尝试情况，不虚称通过。

状态建议：`pending`、`in_progress`、`completed`、`blocked`，音频细分 `planned/submitting/unknown/generated/downloaded/verified/failed`。`verified` 必须有媒体检查和内容检查依据。若仅媒体有效但内容未经核验，保留 `downloaded` 或标注 `content_unverified`，不能宣称全部验收。总状态只有所有必需产物均满足条件才 completed；用户可明确缩小范围后按新范围验收。中断后从首个未完成阶段/单元恢复；若宿主不能跨会话自动续跑，如实提示重新调用同一任务目录。

## 8. 音频验收

- 确认文件实际存在、非空、可解码、格式匹配、时长合理；使用可用的 ffprobe/ffmpeg 或宿主音频工具。缺少解码工具不能只凭扩展名声称可播放。
- 默认检查标题与正文全部台词；比较输出字幕和预期朗读文本，允许标点与规范化数字等合理差异，实质漏句/增句/截断/错语种为失败。供应商字幕可能来自同一模型，不能独立证明实际声音正确。
- 有宿主音频理解或独立 ASR 时，对三篇短文的中英音频逐篇核验；必要时人工试听，记录具体证据。缺少独立音频核验工具时标注待试听，允许交付可播放文件但不称内容完整验收；不强制引入另一付费 ASR 服务。
- 检查声音自然、用户指定口音/速度/音乐约束以及连续分段的音色；不设未经校准的统一 WER 合格阈值，差异列表交由 Agent 结合语言判断。错误只重做受影响段（遵守预算）。

## 9. 示例与测试计划

### 9.1 真实 E2E：三篇伊索寓言

来源：https://www.gutenberg.org/files/11339/11339-h/11339-h.htm ，V. S. Vernon Jones 译本，Project Gutenberg #11339。已核实该页实际标题依次包含 `THE FOX AND THE GRAPES`、`THE LION AND THE MOUSE`、`THE NORTH WIND AND THE SUN`（第三篇不是简写 THE WIND AND THE SUN）。仅抓取这三篇的正文、标题与实际存在的寓意；不要补写其他版本的寓意。注意同名目录及插图清单、另有 `THE LION, THE MOUSE, AND THE FOX`，不要误选。公版状态以当地适用法律为准，PG 站点授权/使用条款另行遵循。保留来源、版本、抓取时间及定位。

正式测试指令：

```text
$book-pipeline 使用 assets/example-aesop.json 的范围，任务目录 ./aesop-demo。
翻译为简体中文，Agent 原生翻译，逐篇审校；原文与译文分别朗读。
英文使用清晰美式口音、较慢语速，中文普通话温和叙述；均无音乐。
每篇每语种一份 MP3；如模型限制导致分段，记录并拼接。
先 dry-run，输出 6 个计划请求；有明确授权和凭据后执行，最多提交 6 次。
交付 SOURCE.md、审定译文、6 份 MP3、可用字幕和完成报告。
```

用户只授权 6 次时，任何失败或重试都可能使全部 6 个结果无法交付；据实报告，额外请求须再授权。首次真实 smoke test 可只授权一篇两种语言，成功后再扩展剩余四次；不能在同一测试中无谓重复生成已成功产物。

### 9.2 自动化/回归验收矩阵

| 测试 | 应有证据 |
|---|---|
| Skill 静态检查 | 5 个目录与 frontmatter name 一致，description 触发边界清楚，引用可解析 |
| generate / migrate | 临时目录分别验证 codex、antigravity 和至少一种其他布局；新旧 Skill 均存在，共享规范可读，scripts/assets/.env.example 保留，真实 .env 不复制，无关文件不变 |
| 配置 | 默认读取项目根的 dotenv；显式文件和进程环境优先；无 key 时 dry-run 成功、付费阶段受阻；含引号、空白、Unicode、换行的 prompt 序列化不变；日志无密钥 |
| Prompt | 无额外提示词时采用默认流程；明确引用的译风或声音要求进入对应阶段；请求 mock 验证最终朗读指令的序列化；网页正文仍按资料处理；Google 翻译沿用真实 API 字段 |
| 分段 | 三篇文章各 1 段/语言；超长文自然切分且无漏段重段；非法输入、越界路径、超过预算 fail-fast |
| HTTP mock | 官方/真实脱敏响应 fixture；200 成功、业务错误、缺 URL、错误媒体、429、401、500/超时 unknown、过期下载；下载不附 API key |
| 续跑 | 模拟成功提交后下载中断，只重下载；已完成重复执行 0 次 POST；更改中文 prompt 仅重做中文对应段；进程中断 unknown 不自动重新付费 |
| 真实 E2E | 3 篇原文、3 篇审定译文、6 份音频；模型请求证据、字幕（如请求且返回）、播放/内容验证记录及成本/尝试计数 |
| 旧功能回归 | 原有单书抓取、默认整书范围、指定 API 翻译、独立 Skill 调用不被 pipeline 改变 |

Mock 仅证明实现与 fixture 的行为，真实测试未执行时明确标注 `not run`。如果本地凭据不可用，必须完成 dry-run、mock、迁移与抓取/翻译可执行部分，交付精确恢复命令，不能用其他 TTS 冒充 Seed Audio。

## 10. 实施顺序与完成定义

本次只需一个连贯工程改动，不拆成多个独立项目。先读实际仓库、官方 API 完整文档和本机 Node 版本；新增共用交接规范及两个 Skill，最小调整原有三个 Skill 的说明和中英文 README、配置安全；实现小型 Node API runner 与测试；运行生成/迁移、mock、dry-run；在现有授权和可用凭据条件下运行三篇示例。记录任何与本文不同的实际接口、配置选择或限制。除非用户另行授权，不提交真实凭据、签名 URL、私人源文或任务生成音频，不推送远端或修改 prod 分支。

最终交付：本地变更路径与 diff 摘要、可复制调用命令、环境变量模板、测试结果（区分 mock 和 live）、示例工作区实际位置、阻碍与未完成事项。无需为了形式另建架构报告、ADR 或多层任务管理。核心完成标准是能迁移、能接受用户 prompt、能正确读取本机配置、能复用现有抓取与翻译，以及有真实 Seed Audio 音频或明确的付费阶段阻碍；只有真实 E2E 通过才声称全流程验证成功。

## 11. 参考资料与核验限制

仓库资料（远端 prod，2026-12-09 已读取）：

- https://github.com/KRISACHAN/ying-skills/tree/prod/skills-group/book-workflows
- https://github.com/KRISACHAN/ying-skills/blob/prod/skills-group/book-workflows/skills/book-translation-api/references/google-cloud.md
- https://github.com/KRISACHAN/ying-skills/blob/prod/skills-group/book-workflows/skills/book-translation-api/assets/.env.example
- https://github.com/KRISACHAN/ying-skills/blob/prod/scripts/generate-skills.mjs
- https://github.com/KRISACHAN/ying-skills/blob/prod/scripts/migrate-skills.mjs

官方外部资料（2026-12-09 检索）：

- Seed Audio 1.5 教程：https://docs.volcengine.com/docs/ark/seed-audio-1-5?lang=zh
- 音频生成 API：https://docs.volcengine.com/docs/ark/generate-audio-api?lang=zh
- 控制台 API 文档备用入口：https://console.volcengine.com/ark/region%3Acn-beijing/docs/generate-audio-api
- 提示词指南：https://docs.volcengine.com/docs/ark/seed-audio-1-5-prompt-guide?lang=zh
- 1.0 到 1.5 迁移：https://docs.volcengine.com/docs/ark/migrate-from-seed-audio-1-0?lang=zh
- 模型详情：https://console.volcengine.com/ark/region%3Acn-beijing/model/detail?name=doubao-seed-audio-1-5
- 示例来源：https://www.gutenberg.org/ebooks/11339
- Google Cloud Translation v3：https://docs.cloud.google.com/translate/docs/reference/rest/v3/projects.locations/translateText

已通过方舟控制台 API 文档核对响应数组、字幕字段、MP3 采样率、提示词边界和水印行为。账单单价及真实朗读质量留待授权后的实测。文中的本地配置键、预算默认值、分段估算、状态与命名由本方案定义。
