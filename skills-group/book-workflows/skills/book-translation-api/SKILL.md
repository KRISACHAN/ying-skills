---
name: book-translation-api
description: Translates books or selected chapters using the Google Cloud Translation Advanced v3 API, with source-aligned batches, local checkpoints, and reviewed manuscript delivery. Use when the user explicitly requests Google Cloud Translation or API-based book translation.
---

# 书籍 API 翻译

用 `$book-translation-api 把这本书翻成简体中文，只交付 PDF` 发起任务，附上原书、原文资料包的 `SOURCE.md` 或现有翻译任务路径。默认翻译可确认版本的全书，目标语默认为简体中文。用户指定章节、目标语、字符预算或交付格式时沿用这些要求。

先读 [Google Cloud 配置与调用](references/google-cloud.md)。可以复用已有的服务账号配置，也可以从 [环境变量模板](assets/.env.example) 准备本机配置。使用宿主现有的 Google Cloud SDK、API 客户端或支持凭据的 REST 工具执行。

用户给出译风或引用翻译提示词时，理解相关要求并用于 Agent 审校。Google 的 `translateText` 请求只接收文档支持的参数和待翻译正文。编排交接审定单元、精确文件边界及审核记录；仅估算时可用已有审定稿或清楚标记目标语音频为预估。[跨阶段交接](../../references/pipeline-contract.md)

1. **勘察与估算。** 确认版本、范围和阅读顺序，给标题、段落、表格、注释等原文单元分配稳定 ID。PDF 先核对文本层和图中文字。接手抓取资料包时按 `SOURCE.md` 读取本地正文，并把缺页带入翻译计划。记录原语、目标语、必需成品和实际可导出的格式。在本地估算待提交字符。用户只要求估算时交付统计；实际翻译前再检查可用凭据。
2. **试译与连续调用。** 用 Cloud Translation v3 试译代表段，核对语言、结构和术语后继续。按有序的译文单元分批调用，核对响应数量、内容和对应关系，再保存结果。原始 API 译稿、经审校译稿和进度分别保存。临时错误按参考规范恢复，遇到权限、配额或预算阻碍时保留已完成部分和准确断点。
3. **接续与审校。** 优先复用原文和翻译配置均一致的已落盘译稿。修订术语时只复核受影响的部分。Agent 对照原文审查完整性、专名、数字、经文或其他引文及脚注，修订机器译稿。只有成功取得 API 译文且完成审校的单元才计入完稿。
4. **合稿与交付。** 逐项核对清单，按原书顺序合并审定稿，并按要求导出、重新打开核验。未指定时交付 Markdown 和报告，宿主可导出时一并提供 Word。报告记录覆盖范围、API 提交字符估算、复用情况、实际检查及未解决缺口。

宿主有 `book-translation` 时，可沿用它的原文整理、审校和成品验收规范。本任务的初译由 Google Cloud Translation v3 执行。默认连续推进，凭据缺失、权限不足、持续失败或用户设定的预算耗尽时再提示用户处理。
