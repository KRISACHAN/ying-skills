# Google Cloud 配置与调用

## 本机配置

用户明确指定配置文件时使用该文件，默认读项目根目录的 `.env`。已注入的环境变量优先，已有 ADC 可以直接复用。需要新配置时，按 [Google 环境变量模板](../assets/.env.example) 准备本机配置。与音频一起编排时使用 `book-pipeline` 入口提供的完整项目模板。项目需启用 Cloud Translation API，具备计费设置，且调用身份有使用该项目执行翻译的权限。[Google Cloud 设置](https://docs.cloud.google.com/translate/docs/setup)

| 配置 | 用途 |
| --- | --- |
| `GOOGLE_CLOUD_PROJECT` | v3 请求中的 Google Cloud 项目 ID。也可由宿主明确提供。 |
| `GOOGLE_CLOUD_LOCATION` | 请求位置，默认 `global`。 |
| `GOOGLE_APPLICATION_CREDENTIALS` | 通过 Application Default Credentials（ADC）读取的本机凭据文件路径。已有 ADC 的宿主可直接使用。 |
| `GOOGLE_CLIENT_EMAIL` / `GOOGLE_PRIVATE_KEY` | 同旧版 `book-translator` 的服务账号邮箱和私钥，作为一组传给支持的 Google SDK。若私钥以字面 `\n` 保存，在传入 SDK 前恢复换行。 |
| `BOOK_TARGET_LANGUAGE` / `BOOK_BATCH_CHARS` | 默认目标语 `zh-CN` 和每批 4,500 个 Unicode 字符。用户指定的目标语优先。 |

明确指定的凭据方式优先。两项服务账号字段均为空时使用已有 ADC；只填一项且未另行指定凭据方式时报告缺少的字段。通过已有 SDK 或可信认证工具在本机取得 OAuth 访问令牌。v3 使用 OAuth 或 ADC，普通 Google API key 适用于 Basic v2。[认证方式](https://docs.cloud.google.com/translate/docs/authentication)

把 `.env` 当作数据读取。私钥、令牌和凭据文件保留在本机的私密位置，译稿、审校记录和请求日志中只记录非敏感配置与结果。提交给服务的内容是须翻译的原文片段。用户明确要求用 Google 翻译 API 执行时，可按指定范围和预算直接调用。创建密钥、启用计费或调整 IAM 由相应的授权任务处理。

## 发送 v3 请求

有 Google Cloud Translation v3 SDK 时，调用 `TranslationServiceClient.translateText`。使用服务账号字段时，在客户端配置中把它们映射到 `credentials.client_email` 和 `credentials.private_key`。使用 ADC 时按 SDK 的默认认证方式初始化。SDK 请求中的 `parent` 为 `projects/{project}/locations/{location}`，其余业务字段与下方 JSON 一致。[客户端调用示例](https://docs.cloud.google.com/translate/docs/translate-text)

从宿主已有的 REST 工具发送时，使用下列端点和请求结构，将 OAuth Bearer token 交给工具的受保护请求头。用户凭据调用中，如项目要求指定配额项目，按官方说明设置 `x-goog-user-project`。认证使用 `cloud-translation` 或 `cloud-platform` OAuth 范围。[REST 端点与请求字段](https://docs.cloud.google.com/translate/docs/reference/rest/v3/projects.locations/translateText)

```http
POST https://translate.googleapis.com/v3/projects/{project}/locations/{location}:translateText
Authorization: Bearer <access-token>
Content-Type: application/json
```

```json
{
  "mimeType": "text/plain",
  "sourceLanguageCode": "en",
  "targetLanguageCode": "zh-CN",
  "contents": ["The title", "The first paragraph."]
}
```

原语已知时填写 `sourceLanguageCode`，需要自动识别时省略。混合语种按已知原语分别分批。默认使用 v3 标准模型。原有 `book-translator` 如果已装好且明确有适配原书 URL 的适配器，可以复用 `--provider google`，并先用 `translate --dry-run` 核对范围和字符量。其他来源按通用的提取和 v3 文本调用流程执行。

## 分段、重试和续跑

1. 提取并保留原书结构，在本地记录稳定单元 ID、页码或 URL。只将需要翻译的文本片段放入 `contents`。标题、表格单元格和脚注按其结构独立关联，Markdown 标记、代码、公式、链接目标和引用标号留在本地。过长段落优先沿自然句段边界拆开。每批默认 4,500 个 Unicode 字符，计入空白。按 API 对字符数和 `contents` 条目数的上限组批。[请求大小与配额](https://docs.cloud.google.com/translate/quotas)
2. 先记录本次请求的有序片段 ID。收到结果后，要求 `translations` 条目数与 `contents` 一致，逐项确认 `translatedText` 有内容，再按提交顺序关联并恢复结构。返回缺段、空译文或结构不可恢复时先保留问题位置，处理该批后再计入进度。[v3 响应结构](https://docs.cloud.google.com/translate/docs/reference/rest/v3/TranslateTextResponse)
3. 保存每批 API 译稿和审校记录。例如在 `translation/work/api/` 保存按 ID 对齐的原文和译文，在 `PROGRESS.md` 登记项目、位置、所用模型、语言、已完成 ID 与下一批。续跑前核对原文片段内容、语言和 API 配置一致。可以用宿主可得的内容指纹辅助对照。已审核的译稿保持独立，术语回改先按影响范围复核。
4. 暂时的服务端错误、连接问题或每分钟限额采用有限退避重试，计入每次实际尝试提交的字符。鉴权失败、访问权限、项目设置、日配额和不可修正的请求参数需要检查原因。启用用户字符上限时在每次请求和重试前检查余量。超时后服务端可能已接收请求，在报告中标出此类可能重复计费的尝试。[限额错误说明](https://docs.cloud.google.com/translate/quotas)

估算提交量按源语、目标语、请求片段和重复提交统计。只需估算时复用相同的分段和缓存核对流程，跳过网络翻译请求。已有审定稿可以直接用当前宿主的能力导出 PDF、Word、Markdown 等指定成品。
