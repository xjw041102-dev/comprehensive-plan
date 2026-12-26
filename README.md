# 综合计划

把全年目标拆到今天，记录每天的行动和作息，周末回看一周的变化。

## [📖 操作手册（PDF）](site/guide.pdf)

第一次使用，打开第 2 页的目录，点想看的功能。安装后也可以直接点软件首页的「操作手册」。

**只想在电脑上使用？** 手机同步（Cloudflare）和 AI 计划助手都可跳过。两项分别征得你的同意后才开启。

[下载稳定版源码](https://github.com/xjw041102-dev/comprehensive-plan/releases/latest) · [给安装助手的步骤](AGENTS.md) · [计划助手提示词](site/assistant-prompt.txt) · [助手连接说明](bridge/README.md)

![第一次打开综合计划](docs/images/welcome.png)

## 让 Agent 安装

**给收到本仓库的安装助手**　先读 [AGENTS.md](AGENTS.md)，将同版[操作手册](site/guide.pdf) 作为附件发给当前对话里请你安装软件的使用者，不能附文件就给可打开的同版链接。先讲用法，分别询问数据存放和助手权限。未明确同意的功能保持关闭。

把项目文件夹或[项目链接](https://github.com/xjw041102-dev/comprehensive-plan)交给能操作你电脑的助手，再发下面这句话。可以先问问你常用的助手能不能在这台电脑上安装并打开软件。

> 请帮我安装并打开综合计划，把操作手册发给我，告诉我下次从哪里打开。如果装过，请保留原来的数据。手机同步和 AI 计划助手分别问过我再开。

| 你决定的两件事 | 可以怎么选 |
|---|---|
| 数据保存 | A 只用本机，B 电脑备份＋个人 Cloudflare。Cloudflare 托管网页并保存云端最新副本，让手机和电脑同步。 |
| AI 权限 | A 不连接或只聊草案，B 只读计划并复盘，C 可提交草案，由本人在软件里确认后生效。B 和 C 需先连接自己的 Cloudflare。 |

云电脑可以在远端运行助手。也可以使用支持相同工具的本机助手。账号、费用、常驻运行及推送能力由你选择的平台提供。仅开启云备份不会把数据交给 AI。

## 自己启动

1. 下载最新 Release 的 **Source code (zip)**，解压后放在固定位置。电脑安装 [Python 3.8 或更高](https://www.python.org/downloads/)，使用新版 Chrome、Edge 或 Safari。软件是本地网页，依赖已附带，本地使用无需安装 Node。
2. 在含 `start.py` 的文件夹打开终端。macOS 或 Linux 运行 `python3 start.py`，Windows 运行 `py -3 start.py`。也可在系统允许时打开 `start.command`（Mac）或 `start.cmd`（Windows）。若系统拦截，核对来源后使用上面的终端命令。
3. 浏览器打开 [电脑本地页](http://127.0.0.1:18437/)。首次引导有七页，可跳过。保持启动器运行，停止按 Ctrl+C。下次用同一命令、同一浏览器和网址。端口冲突先检查上次的服务，首次安装也可加 `--port 18438` 并一直使用新端口。
4. 已有公开版用户，先去「统计 → 工具 → 下载 JSON」。停止旧服务再用原地址启动。新版本按新规则重新计算历史分数，原始旧记录保留。不要把自己用过的目录、备份或访问码转给别人。

![空白任务页](docs/images/blank.png)

## 五个页面

**任务**　输入“明天 15:00 前整理照片”，核对日期与截止时间后点 ＋。改时间会调整排序。拖动右侧省略号可调序或并行，点锁固定时间。并行任务共享截止时间，逐条勾选。计划日按北京时间延续至次日 02:00，其他日期视图使用设备日历，请核对日期。

![并行任务和时间](docs/images/task-card.png)

写日反思，按需展开今日或明日顺延草案。周目标旁点「安排下一步」，可新建或关联当天任务。该周的回顾在周计划下方。

![日反思](docs/images/daily.png)
![顺延选择](docs/images/carry.png)
![周计划和关联动作](docs/images/week.png)
![周回顾](docs/images/reflection.png)

**回顾**　默认显示昨天。填睡眠时长、入睡时间，勾护肤，可记新联系人。碎片信息时间参考手机「屏幕使用时间」手动换算，例如 90 分钟填 1.5。仅作联系人记录不会加分。

![生活习惯](docs/images/habit.png)
![电子产品](docs/images/electronics.png)

**专项**　默认是分类运动。也可自己或请 Agent 在下方每行填一项，点「保存项目」。自定清单按完成比例计分。清空后保存可恢复分类训练，已记录日期沿用当天的项目。

![分类训练](docs/images/training.png)
![自定清单](docs/images/exercise.png)

**统计**　周一至周日的有效日综合分取平均，含零分，跳过未来和空白日期。默认任务 60%、生活习惯 20%、专项 10%、电子产品 10%。生活习惯由睡眠时长 50%、入睡时间 37.5%、护肤 12.5% 组成。「统计 → 工具 → 评分规则」看完整算法。「评分参考值」可调三项基准和四项权重，修改会重算历史。

![统计](docs/images/stats.png)
![周报](docs/images/report-week.png)
![月报](docs/images/report-month.png)
![点击日榜或周榜进入明细](docs/images/ranks.png)
![评分参考值](docs/images/settings.png)

**规划**　新建年计划，进入后添加月计划。周目标在任务页填写，跨月周按占四天或以上的月份归属。年、月、周、日的勾选各自独立。

![年目标与月计划](docs/images/year.png)
![月目标与对应周计划](docs/images/month.png)

## 数据在哪里

- 日任务点 ＋ 后保存，勾选、日反思、周回顾和每日回顾会自动存入当前浏览器。底部「保存」可再确认并立即尝试备份。年、月计划，专项清单设置和评分设置要点各自的保存按钮。
- 用 `start.py` 打开时，电脑的个人主目录下 `ComprehensivePlan/backups/18437/` 保存最近 30 个变化版本的 JSON，换端口后目录名相应变化。文件可直接阅读，请妥善保管。首次空白时不会产生备份。电脑端需要保持启动器和本地页面可用，等状态显示「已备份到电脑」再退出。
- 云同步成功后，手机改动才会在电脑本地页下次同步时写入电脑备份。只打开云端网址无法直接写电脑文件。无痕窗口、换地址、清除网站数据都可能导致浏览器副本不可见。
- 手动备份与恢复在「统计 → 工具」。先下载 JSON，再选「导入 JSON」。导入会替换本机记录、断开自动同步并触发一次恢复前下载。请确认文件已保存。CSV 和报告 Markdown 只用于阅读。离线可继续编辑，曾完整加载且支持 Service Worker 的浏览器可离线重新打开。

![备份和恢复工具](docs/images/backup.png)

## 手机和电脑一起用

Cloudflare 提供网页托管、同步接口和 D1 数据库。每人部署一套。不使用 Cloudflare 时，默认只有本地使用和电脑备份，也能手动转移 JSON。以下步骤仅在你同意使用自己账户后执行，先看 [操作手册第 10 页](site/guide.pdf#page=10)。

1. [注册账户](https://dash.cloudflare.com/sign-up)，完成邮件验证，登录「Workers & Pages」，按提示启用自己的 [workers.dev 子域名](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/)。无需购买域名。先核对[用量价格](https://developers.cloudflare.com/workers/platform/pricing/)与 [D1 限制](https://developers.cloudflare.com/d1/platform/limits/)。
2. 安装 [Node.js](https://nodejs.org/) 22.19.0 或以上版本（建议 24 LTS，含 npm）。从解压目录依次运行下列命令。Windows 可在命令提示符中把最后一行改成 `py -3 setup.py`。

```sh
cd cloud
npm ci
npx wrangler login
python3 setup.py
```

3. 浏览器由本人授权。确认要创建资源后输入 YES，核对本人账号和脚本显示的项目名，再输入该项目名。用密码管理器生成并保管 32–128 位随机访问码（英文字母、数字、短横线或下划线）。在本机终端输入两遍，输入时不会显示。程序给你新建个人 Worker 与 D1，使用 Worker Secret 保管访问码，只部署网页和接口。保留 `cloud/local.json` 供以后更新，不要上传。更新请核对同一账号与项目，使用原访问码。若失败先核对已有 Worker 和数据库，避免重复创建。
4. 等访问码写入成功，复制输出中的 `https://项目名.子域名.workers.dev`。电脑继续用本地页，点「备份」，填自己的云端网址和访问码，确认后开启。手机打开相同的 HTTPS 网址，点「备份」，输入同一码。仅在私人设备上选择记住访问码，否则关闭标签页后需重填。网页外壳可公开访问，持有访问码的人可读写全部数据，服务端能读取明文。请勿把访问码、备份或密码发给 Agent。
5. 两端核对同一版本与一条实际记录。前台约每分钟检查一次，重新联网、回到前台和修改后也会核对。关机或浏览器休眠时暂停。云端保存最近一份完整快照，请求不超过 8 MiB，压缩后不超过 1,900,000 字节。建议另外留存重要日期的 JSON。
6. 遇到冲突时自动暂停覆盖。点「处理冲突」，下载两份 JSON 后确定采用哪一份，另一个版本的改动手动补回。点「断开并忘记访问码」仅停止此设备自动同步，不删除云端数据。

![连接自己的云端](docs/images/connect.png)
![冲突处理](docs/images/conflict.png)
![手机窄屏任务页](docs/images/mobile.png)

### 其他方式

熟悉服务器的用户可改用原有的 Python 单人手动同步。先设置环境变量 `PLAN_SYNC_KEY` 为自有的随机访问码（至少 32 字符），在根目录运行 `python3 serve.py --port 18437 --data-dir ./private-data`。在「统计 → 其他方式 · Python 手动同步」先从主设备保存，其他设备读取服务端版本。远程使用需自己配置 HTTPS 反向代理。数据库为 `private-data/plan.sqlite3`，单次请求最多 8 MiB。请勿与自动同步混用。

![手动同步](docs/images/sync.png)

## 让 AI 管理计划

1. **只想试试对话**　打开「新手引导 → 助手 → 下载提示词」，把文字发给助手并提供选定的任务。无需账号连接，聊天里的建议不会自动写入。
2. **希望助手看见最新计划**　先部署本版本个人云端，确认「同步」里的版本。点「同步 → AI 计划助手 → 生成 · 只读」。助手可按日期多次读取任务、目标、个人反思、作息、专项与分数。只在可信客户端的安全栏保存助手码，勿给同步访问码。
3. **需要助手代排**　选择「生成 · 可提交草案」，按[连接步骤](bridge/README.md)设置远程 MCP、stdio 或 HTTP 工具。手册第 11–12 页介绍如何选择助手、查看和确认草案。只读自检可用 `python3 bridge/connect.py`（Windows 用 `py -3 bridge/connect.py`）。
4. **先试读**　发「只核对权限、计划日、云端版本和当天任务数，不提交」。与软件对照后再发「帮我拟明日清单，过期邀约不顺延，候选和并行分开列」。把[长期提示词](site/assistant-prompt.txt)放入项目指令，也可以在软件的「新手引导 → 助手」中下载。
5. **核对后保存**　提交后到「同步 → AI 计划助手 → 刷新状态」，对照编号和所有变动，点击「确认写入」或「放弃草案」。再让助手核对回执和实际计划。只在聊天里同意不会写入。换码和撤销会使原连接和待审草案失效。定时提醒需另行设置和试收。

| 分配权限 | 核对草案 |
|---|---|
| ![选择助手权限](docs/images/ai-access.png) | ![待确认的日任务、并行组与周目标](docs/images/ai-draft.png) |

## 许可

公开版不连接作者的私人服务，不主动读取手机屏幕用量，默认关闭 AI 连接，不含自动推送到微信或笔记服务的功能。运行依赖随网页附带，见 [版本清单](vendor-lock.json) 和 [云部署锁定文件](cloud/package-lock.json)。项目为 [MIT](LICENSE)，附带 [fflate](site/vendor/fflate-LICENSE.txt)、[figma-squircle](site/vendor/figma-squircle.LICENSE) 及 [Liquid Glass Components](site/vendor/glass/LICENSE) 的许可。
