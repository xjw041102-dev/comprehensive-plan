# 连接自己的 AI 计划助手

可以只使用[聊天提示词](../site/assistant-prompt.txt)。需要读取最新记录或提交草案时，先按[主说明](../README.md)部署同一版本的个人 Cloudflare。已有云端的用户，先导出 JSON，保留自己的 cloud/local.json，在新包的 cloud 目录恢复该配置，核对账号、项目与数据库后用原访问码运行部署流程，以创建助手授权表。仅用本机启动器或旧版 Python 手动同步时没有此网桥。

## 用户如何选择

1. 本人打开综合计划，点「同步 → AI 计划助手」。只想要总结选「生成 · 只读」。还想安排任务选「生成 · 可提交草案」。任何时候都可只聊天。
2. 复制本人的 MCP 网址与助手码。助手码只显示一次，单独存进密码管理器。可分次读取各日期的任务、目标、日反思、周回顾、作息、专项与分数。联系人字段、设备标识、整库下载和管理权限不提供给助手。自己写在任务或反思中的个人信息同样会被读取，请先评估服务商的数据处理方式。
3. 只把助手码交给可信客户端的专用密钥栏或本机隐藏输入框。不要粘贴到聊天、URL、项目配置、共享终端或截图。不要把同步访问码交给助手。连接码同时只保留一个，30 天到期。换码和撤销会让旧码及待审草案失效。已由他方读取的信息仍须按该服务的隐私设置处理。
4. 在项目根目录用本机终端运行 `python3 bridge/connect.py`（Windows 用 `py -3 bridge/connect.py`）。输入自己的 workers.dev 根网址并确认，再输入助手码。此命令只读，输出权限、日期、版本和任务数。可直接在助手里完成同样的读取检查。
5. 选下列一种方式接入，再将提示词放入 AI 的项目指令或新对话。先让它读出同一日期和数量。停止连接用软件中的「撤销连接」，还应删除客户端保存的密钥、连接配置和已设置的定时任务。仅在设备上断开云同步不会撤销助手权限。

## 已有助手或云电脑

先确认它是否支持 **Streamable HTTP 和预设 Bearer 令牌**、本地 stdio 工具或可保密的 HTTPS 操作。不同平台、账户、地区和版本开放的功能可能不同。只支持 OAuth 登录、旧式 SSE、普通聊天或不能保管连接码时不要填入凭据，可下载提示词手工起草。软件不代购云电脑，也不会自动联系微信。

### 方式一 · 远程 MCP

在助手的工具或连接器设置添加 MCP 服务器。类型选 Streamable HTTP，粘贴软件给出的完整 `https://项目名.子域名.workers.dev/mcp`。认证选 Bearer，令牌栏只填助手码。若使用自定义头，名称为 `Authorization`，值由客户端拼接 `Bearer ` 和安全变量中的助手码。保存后刷新工具。此服务为无会话的 JSON 响应，支持协议版本 2025-03-26、2025-06-18、2025-11-25。仅 POST，不提供持续 SSE 流或 OAuth 授权页。[MCP 传输规范](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports)

### 方式二 · 本地 MCP

客户端能启动子进程时，安装 [Node.js](https://nodejs.org/) 22.19 或更高。将整个项目解压在运行客户端的机器上。类型选 stdio，命令为 node，参数为 bridge/stdio.mjs 的实际绝对路径。没有额外包需要安装。通过客户端的安全环境注入两个变量，PLAN_ORIGIN 为本人的 workers.dev 根网址，末尾无斜杠，不加 /mcp，PLAN_ASSISTANT_KEY 为助手码。以下仅为命令结构，路径改为本机实际位置，未注入变量时不会连接。

```json
{"mcpServers":{"comprehensive_plan":{"command":"node","args":["/path/to/comprehensive-plan/bridge/stdio.mjs"]}}}
```

### 方式三 · 没有现成助手时，以 Codex CLI 为例

从[官方安装页](https://developers.openai.com/codex/cli/)选择系统对应的方法。用自己的账号启动一次 `codex`，完成登录后退出。重新打开终端，在项目根目录运行以下命令。云电脑也须具备交互终端、网络和受信任的运行环境。

```sh
python3 bridge/connect.py --codex
```

Windows 请使用 `py -3 bridge/connect.py --codex`。此选项需要兼容的 Codex CLI。先核对只读结果，再确认客户端位置和账号。确认后启动单次会话，使用 [MCP 配置](https://developers.openai.com/codex/mcp/)和随包提示词，不修改常驻配置。助手码通过进程环境提供，客户端可使用该权限。请勿与其他不可信工具或项目同开。退出后下次重新运行。核对当前套餐、用量与工具授权。普通终端会话不提供持续的闹钟服务。

### 方式四 · 只支持 HTTP 工具

在支持密钥保管的接口工具中建立 POST 操作，地址为软件给出的 /api/assistant。设置 Content-Type 为 application/json，使用上文同一 Bearer 认证。不要将凭据写在请求体里。先查状态，再使用实际日期读取。以下示例的日期和版本需替换。第四条会产生一份待审草案，仅在确实需要时提交。

```json
{"tool":"plan_status","arguments":{}}
```

```json
{"tool":"plan_read","arguments":{"date":"2027-01-06","days":2,"includeReview":false}}
```

```json
{"tool":"plan_search_history","arguments":{"query":"展览 海报","days":90,"status":"all","limit":5}}
```

```json
{"tool":"plan_propose","arguments":{"revision":3,"changes":[
  {"kind":"add_task","date":"2027-01-06","text":"起草展签","dueTime":"14:00","group":"A"},
  {"kind":"add_task","date":"2027-01-06","text":"整理素材索引","dueTime":"14:00","group":"A"}
]}}
```

## 工具与字段

- plan_status 返回 scope、北京时间计划日 planDay、revision、pending 和最近一条 receipt。空库版本为 0。
- plan_read 从 date 连续读取 days 天（默认 1，最多 7），返回 days、weeks、months、years。周一为一周起点，周编号如 2027-W1。includeReview 默认关闭，开启后增加作息、回顾备注、手机习惯和专项明细。日反思、周月回顾和分数在基础结果中。零分和无记录的 null 含义不同。
- plan_search_history 在 read 和 draft 下都是只读。query 必填，2 到 120 个字符。until 指定窗口尾日，默认为当前计划日。days 为 1 至 365 天，默认 90。status 可选 all、done（当日已勾选）、open（当日未勾选）。limit 默认 5，最多 8。
- 检索结果只含任务标题片段、勾选状态、日期与 ref，不检索笔记、作息或联系人。ref 是该版本内的日期和任务数组序号，从 1 开始。回答时附上 [ref]，需要回读时按 date 调用 plan_read。注意回读还会包含反思、较长周期目标等信息，请按需授权。revision 改变时先重新检索。partial 表示扫描或标题截断，同名任务只显示最近一条。没有结果时请换词，不能据此判断任务是否已完成。
- plan_propose 仅 draft 权限可用，需刚读取的 revision 和 1 至 20 个 changes，请求不超过 32 KiB。所有动作都要 kind 和真实计划日期 date。时间用北京时间 HH:MM，00:00 至 02:00 包括整个 02:00 分钟均属于该计划日的次日凌晨。时间不明确可留空。标题上限 200 字符，追加正文上限 1500 字符。

| kind | 其余字段与作用 |
|---|---|
| add_task | text，选填 dueTime、group 和本周未完成目标 goalId。同日新增任务同组至少两条，须共用截止时间或都留空。group 用 1–24 位字母、数字、短横线或下划线。 |
| set_time | taskId 与 dueTime，空串清除时间。已有并行组会整组改变，锁定或完成的组不能改时。 |
| complete_task | taskId 与布尔 completed。勾选记软件内确认时刻，取消勾选会清空该时刻。 |
| add_week_goal | text，添加到 date 所在周。 |
| add_year_goal | text，另填 title 新建年计划，或用已有 annualId 追加。 |
| add_month_goal | text，按已有 annualId 归属。只有一个年计划时可省略 ID。 |
| append_day_note | text，追加到日反思。 |
| append_review | text，追加到每日回顾备注。 |
| append_week_review | text，追加到指定周的周回顾。 |
| check_special | item 和布尔 completed。按 includeReview 返回的 special.available 项目名勾选或取消。 |

## 确认与故障处理

同一时间只保留一份待审草案，最多有效 24 小时且不超过助手码有效期。软件点「同步 → AI 计划助手 → 刷新状态」。若只同意一部分，放弃整份并让助手重提选中的几条。本人点「确认写入」后，助手核对 receipt.id 与原草案一致、state 为 approved，再读相应日期和版本。确认后旧版本不能再次提交。过期或撤销后不再接受该草案，近期回执只保留上一条处理结果。

| 情况 | 如何处理 |
|---|---|
| 401 或找不到工具 | 核对 /mcp、Bearer、助手码与到期时间，换码后刷新客户端。仅支持 OAuth 时换用兼容的客户端。 |
| 403 或没有提交工具 | 本版只读有 plan_status、plan_read 和 plan_search_history。旧端只有前两个。需要提交草案时由本人重新授权并换码。 |
| 409 或 stale | 当前计划已有变化或前一份仍待审。同步设备后核对旧草案，放弃后重读最新版，不强制覆盖。 |
| 404、503 或没有助手入口 | 核对本地与 Worker 是否同一新版，部署时是否执行 schema.sql。旧云端不会因更新本地文件自动升级。 |
| 断线、请求超时 | 恢复后查 pending 和 receipt，再读实际计划，不盲目补交。 |
| 能对话，没收到早晚通知 | 另查平台定时任务、时区和通知权限。先验收一次无隐私通知，确认接收后再启用。 |

当前助手连接不提供整库替换、删除、自动同意、随意改写评分配置或向外发送消息。请在综合计划中自行处理未列出的编辑。
