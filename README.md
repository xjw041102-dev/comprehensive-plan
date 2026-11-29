# 综合计划

一款中文本地优先计划工具。把周目标拆成每日行动，在同一页安排截止时间、并行任务和周回顾。可在桌面和窄屏浏览器使用。

## 安装与启动

需要 Python 3.8 或更高版本，以及支持现代 JavaScript 的浏览器。从 [v0.1.0 发布页](https://github.com/xjw041102-dev/comprehensive-plan/releases/tag/v0.1.0) 的 Assets 下载 **Source code (zip)** 并解压，进入包含本 README 的文件夹，在终端运行以下命令。网页依赖已随源码打包，无需安装 npm 包或注册账号。

~~~sh
python3 -m http.server 18437 --bind 127.0.0.1 --directory site
~~~

Windows 使用 Python 启动器时，把开头的 `python3` 换成 `py -3`。打开 [本地综合计划](http://127.0.0.1:18437/)。停止服务按 Ctrl+C，下次在相同地址打开即可。若端口被占用，可把命令和网址里的端口改为同一个空闲端口。不同端口有各自的数据空间。

## 第一次使用

首页从空计划开始。在「任务」输入第一项行动，按右侧 **＋** 添加。可输入「明天 15:00 前整理草图」并核对识别出的日期和截止时间。点击圆圈记录完成，点击时间修改截止时间，拖动右侧操作柄调整顺序或组成并行组。

![含并行时段的日计划](docs/images/tasks.png)

在日任务下写日反思，继续往下可添加周目标，给目标安排下一步行动，并填写同一周的回顾。切换日期可回看记录。昨日未完成事项会出现在顺延草案中，可选择保留、拆小或等待。

![周目标与周回顾](docs/images/week.png)
![未完成任务的顺延选择](docs/images/carry.png)

「规划」管理年计划和月计划，按目标勾选进度。「回顾」按所选日期记录作息、习惯和屏幕时间，填写后点保存。

![年度规划与月份入口](docs/images/planning.png)
![每日回顾](docs/images/review.png)

「运动记录」里每行填写一个训练项目，保存后按日勾选。已记录日期保留当时的清单。在「统计」可查看趋势、日历和周分数，也可调整任务完成率、睡眠时长和碎片时间的评分参考值，以及四项分数的权重。修改参考值后，重新查看统计会按新值计算。

![自定训练项目和打卡](docs/images/exercise.png)
![统计与完成率](docs/images/stats.png)
![窄屏任务页](docs/images/mobile.png)

## 保存、备份与恢复

记录存在当前浏览器、当前网址的本地存储中。关闭浏览器后仍可读回；清除网站数据、无痕浏览、换浏览器或换地址都可能让记录无法访问。

在「统计」底部点 **下载 JSON** 保存完整备份。换设备或浏览器时，打开同一公开版，点 **导入 JSON**，选取自己导出的备份并确认。恢复会替换当前公开版记录，确认时也会下载一份覆盖前的备份。可另行导出 CSV 查看日维度统计。完整恢复使用 JSON。

![评分设置和备份工具](docs/images/backup.png)

## 可选：自己的同步服务

同一人需要在多台设备间共享记录时，可以用源码中的 Python 服务代替静态服务器。默认静态模式不会上传记录。需要 Python 3.8+（含标准库 sqlite3）。先在终端设置环境变量 `PLAN_SYNC_KEY` 为自己生成并保存的随机访问码（至少 32 字符），再运行：

~~~sh
python3 serve.py --port 18437 --data-dir ./private-data
~~~

可用 `python3 -c "import secrets; print(secrets.token_urlsafe(32))"` 生成访问码。macOS / Linux 用 `export PLAN_SYNC_KEY='自己的随机访问码'` 设置，Windows PowerShell 用 `$env:PLAN_SYNC_KEY='自己的随机访问码'` 设置。请把访问码保存在自己的密码管理器里。

在「统计 → 自托管同步」输入本站访问码。首台设备点 **保存到服务端**；下一台打开同一服务，点 **读取服务端版本**。编辑结束后主动保存。两台设备同时修改时，服务会拒绝覆盖较新的版本；先导出本机 JSON，读取服务端版本，再合并需要保留的改动。

![自托管同步入口](docs/images/sync.png)

服务只监听本机回环地址。远程使用需在自己的服务器上配置 HTTPS 反向代理，将页面和接口一起转发到本机端口。每个实例仅供一个人使用。服务端保存最近一次完整版本到指定目录的 `plan.sqlite3`，单次请求上限 8 MiB；请定期下载 JSON，或停止服务后另存数据库文件。访问码仅用于本次打开的表单。

## 平台与限制

- 本机运行依靠浏览器和静态文件服务。手机使用时，可将 `site/` 中的内容部署到自己的 HTTPS 静态站点，再用手机浏览器打开。浏览器支持时可添加到主屏幕。首次完整联网加载后，支持 Service Worker 的浏览器可离线打开。
- 不同设备各自保存数据，可用 JSON 转移，也可选用下述自托管同步。微信推送、AI 代理、Obsidian 自动写入和屏幕时间采集属于私人部署，本版未集成。
- 发布内容是网页源码。桌面使用本地网址，无需原生安装包。截图使用虚构的社区展览计划。

## 第三方组件

前端附带 fflate 0.8.2、figma-squircle 1.1.0 和 Liquid Glass Components 2.1.0。各文件的 SHA-256 校验值见 [依赖清单](vendor-lock.json)。许可证分别位于 [fflate](site/vendor/fflate-LICENSE.txt)、[figma-squircle](site/vendor/figma-squircle.LICENSE) 和 [Liquid Glass Components](site/vendor/glass/LICENSE)。

项目源码采用 [MIT 许可证](LICENSE)。
