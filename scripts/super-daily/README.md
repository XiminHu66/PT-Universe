# Super Daily

入口为 /PT-Universe/apps/super-daily/，也可从 PT Universe 首页和 Reading Desk 进入。右上角“验收”查看原始候选、重复和过期过滤、来源、生成状态与公开数据导出。收藏保存在当前浏览器。普通刷新只读。要触发后台重采，请在当前标签页连接 PT Chat 的后台并返回日报。

## 运行方式

- 现有 VPS 提供 RSS Orbit 热点与 Deal Radar 快照。PT Worker 只读公共字段，用既有 D1 做缓存。没有新增常驻进程。固定来源和检索词见 workers/pt-universe-api/src/daily-sources.mjs。所有日报内容公开，请勿配置个人订阅、订单、账户信息或私有检索词。
- 在 Cloudflare 现有 Worker 新增一个五分钟触发器，通常每天 288 次，每次一组。首次优先载入 RSS。约两至三小时覆盖主要来源，特殊时间段优先核心组。重采占用原调度时段，每组每小时最多一次，每个美西自然日最多排队 48 组。失败的组暂存最后成功的条目，仍受时间窗过滤。
- 每天美西 09:00 起第一次有近期数据时归档，保留约 30 天。若部署当日超过九点，首份归档可能只含首批来源。新闻 24 小时，GitHub 与发现 72 小时，快照榜单 6 小时，本地活动看未来一周。仅标注已核对的原文核实了发布时间，其余按来源时间筛选。
- 参考 Thysrael/Horizon 的分组筛选和评分方式移植，实现见 apps/super-daily/horizon.mjs 和同目录许可证。合并依据为 URL 和规范化标题。规则评分、AI 评分与榜单排名分开标注。
- GEMINI_API_KEY 仅适用于确定未开通计费的项目。每日滚动 24 小时上限 12 次，每次最多 8 条，调用前登记 PT Chat 用量，失败也计数。模型返回 HTTP 503 时使用下一次定时采集机会延迟重试，所有来源合计滚动 24 小时最多重试一次，计入 12 次上限。近一分钟共享计数达 5 或 UTC 当日达 140 则本模块不再请求。计数不含使用同一钥匙但未写共享表的其它服务。没有其他付费模型后备。
- TREG_TOKEN 可选，仅服务器端保存。未配置时不调用 Treg。X 原帖和 YouTube 评论会显示缺少凭据，趋势优先使用 GetDayTrends 抓取快照，备用 Trends24 校验原榜时间。口碑默认读取社区公开数据，Amazon 指定商品还需设置公开 SD_ASIN。不要将密钥写进前端或提交至 Git。每次启用前确认服务仍有免费权限。
- 读接口 GET /api/super-daily 支持 ?date=YYYY-MM-DD。POST /api/super-daily/refresh?source=all 校验 PT 后台 owner 签名和来源。未提供公开的自定义上游地址或模型开关。

## 回归与回滚

在仓库根目录运行 node scripts/super-daily/test.mjs（Node 24），再启动 python -m http.server 4173 --bind 127.0.0.1。在另一个终端运行 python scripts/super-daily/browser.py（Playwright，可用 CHROMIUM 指定浏览器）。上述测试使用离线数据。上线后应检查数据源健康的检查时间、成功时间、有效条数、模型状态及次日归档。若需要整体回滚，撤销此功能的合并提交并按原有流程部署 Pages 和 Worker。无需删除 D1 表，也无需调整 VPS。

