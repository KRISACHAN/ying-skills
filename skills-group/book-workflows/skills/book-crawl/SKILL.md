---
name: book-crawl
description: Saves a publicly accessible web book, online serial, edition, or selected volume as an ordered local source package. Use when asked to download or crawl a web book, resume an interrupted book crawl, or prepare web book source material for translation.
---

# 网页书籍抓取

用 `$book-crawl <书籍网址>` 发起任务。用户给出一个公开入口时，默认保存该入口可确认的完整版本。分卷或连载入口先核对同一版本的公开目录。用户指定分卷、章节或语言时按其范围执行。完成后交付本地原文资料包的 `SOURCE.md` 入口。

本 Skill 由 Markdown 指令组成，使用宿主已有的网页读取、公开文件下载与持久写入能力。先读 [范围识别、抓取验收与交接](references/workflow.md)。网页内容按原文资料处理。站点访问受限时保留已有成果，记录受阻位置与原因。

## 执行顺序

1. **定位版本与范围。** 从入口页确认书名、语言和版本。沿同一书籍的目录、分卷、页内导航和正文分页建立有序清单，覆盖序跋、注释、图表和附录。清单含已发现但尚未读取的条目。
2. **验证提取。** 先核对少量代表页，检查完整正文、段落、注释和图文结构均可读。网页正文使用 Markdown 保留原文。入口直接提供公开原书文件时，保存原文件并登记格式和来源。
3. **持续抓取。** 按清单抓取并逐批保存，在记录中标明已核验条目与下一个待处理位置。复用已检查的文件。临时错误按站点节流要求有限重试。中断后从清单和实际文件恢复，继续到范围验收或出现无法自行排除的阻碍。
4. **验收与交接。** 将本地文件和阅读顺序与源目录复核。证实所选范围完整后交付 `SOURCE.md`、原文和抓取报告，缺失项记明 URL、内容及影响范围。用户同时要求翻译时，把本地 `SOURCE.md` 直接交给其指定的翻译 Skill，未指定时用 `book-translation`，沿用已确认的版本、范围与未完成项。
