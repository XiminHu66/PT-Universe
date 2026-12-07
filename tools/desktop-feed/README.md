# 桌面信息流 0.5.0

Windows 11 x64 便携预览版。完全退出旧版，解压到单独目录，然后运行 DesktopFeed.exe。0.1.0 的自选、提醒、窗口位置和行情快照仍可读取。新首页从上到下是日期提醒、常驻便签、自选行情、天气、日历。

## 使用

- **提醒**：点日历日期可切换顶部提醒；从顶部或日历新增会自动填入所选日期，已到时间的事项有数量提示。支持一次、每日、工作日和每周，可完成、编辑或延后 10 分钟。双击托盘图标恢复，在「⋯」菜单中选择完全退出。应用关闭时不会即时提醒。
- **常驻便签**：点击浅杏色便签即可输入多行文字，停止输入后自动保存到本机。便签跨日期保留，高窗口会给便签更多书写空间。
- **行情**：表格显示代码、开盘价、现价、涨跌幅，逐行有分隔线。表头显示当前来源、自选股最近一次成功读取的本地时间，悬停单行可看该股的报价和刷新时间。开盘价取报价所属常规交易日开盘，涨跌幅相对上一交易日收盘。开盘价缺失时显示「—」。默认复用投资工作台公开报价，免密钥。盘中默认 6 分钟轮询，中转缓存 5 分钟。点击股票代码查看报价时间、距今时间、中转取数和桌面读取时间。到价规则需要显式允许延迟来源，旧快照与倒序报价不会触发。每次只读最新样本，盘中短暂触价可能漏掉。首版默认源已验证，备用 Twelve Data 的可用性以实际密钥及其套餐为准。
- **天气**：首页点「选择城市」，在天气设置里选城市，或输入名称与经纬度，然后点「确认启用天气」。确认后向 Open-Meteo 发送四舍五入到 0.1° 的市区级坐标，应用无设备定位权限。默认关闭天气请求。启用后每 30 分钟读取当前天气和三日预报，可切换 °F / °C。请求失败时仍可查看最后成功的本地快照。
- **日历**：月视图可翻月、回今天。带点的日期有本地提醒。点日期再打开「日程」，可查看或添加对应日期的提醒。本版的日历基于应用内的本地提醒。
- **窗口**：按住顶部六点手柄或旁边的空白区域移动窗口。拖动四周边缘或右下角调整宽高，窗口会进入自由模式。双击标题栏可在就近贴边与自由窗口之间切换，菜单内也可切换停靠状态。窗口记住自由模式的位置、大小和置顶状态。
- **置顶**：点击标题栏的图钉按钮切换，高亮表示已开启。放映或全屏应用运行时会自动让出前景。菜单 → 窗口与数据设置可指定贴边屏幕、左右和宽度。
- **布局**：窄窗口用单列卡片，宽窗口并排显示行情和天气日历。拖矮窗口后可滚动查看更多。数据存放在当前用户的 %LOCALAPPDATA%/DesktopFeed。

## 下载和更新

在 [PT Universe Releases](https://github.com/XiminHu66/PT-Universe/releases) 找到标签以 `desktop-feed-v` 开头的发布，完整解压 `DesktopFeed-Windows-x64.zip` 后运行 `DesktopFeed.exe`。

从 0.1.x / 0.2.x 升到 0.3.0 时，退出旧版，解压运行新版一次。以后通过「菜单 → 检查更新 → 更新并重启」升级。客户端只选择 PT Universe 里属于 DesktopFeed 的正式版本，使用 GitHub 提供的文件 SHA-256 验证下载，然后原位更新可执行文件。当前用户的自选、提醒和天气设置存放在 Windows 用户目录中，更新时沿用。

发布时同步提高 `Cargo.toml` 和 `Cargo.lock` 的应用版本。手动运行 PT Universe 的 **Release DesktopFeed**，或推送与 Cargo 版本对应的 `desktop-feed-v<版本>` 标签。发布前执行 Windows 构建及更新交接测试。正式发版使用独立标签，不改其他工具的发布。

## 构建

Rust 1.100.1。Windows 原生 MSVC 目标需要 Visual Studio C++ Build Tools 和 Windows SDK，运行：

```powershell
cargo build --locked --release
```

Linux 交叉构建已验证。安装 LLVM-MinGW UCRT 后将其 bin 目录加入 PATH，并执行：

```bash
rustup target add x86_64-pc-windows-gnullvm
CARGO_TARGET_X86_64_PC_WINDOWS_GNULLVM_LINKER=x86_64-w64-mingw32-clang \
CC_x86_64_pc_windows_gnullvm=x86_64-w64-mingw32-clang \
AR_x86_64_pc_windows_gnullvm=llvm-ar \
cargo build --locked --release --target x86_64-pc-windows-gnullvm
```

命令行可传入 --preview 打开明确标注的演示界面。该模式使用样例，不发出行情或天气请求，也不读取或保存个人提醒。

来源：[投资工作台](https://ximinhu66.github.io/PT-Universe/apps/investment-desk/) · [Yahoo Finance 市场数据说明](https://help.yahoo.com/kb/yahoo-finance-plus/partnerships-sln2310.html) · [Open-Meteo](https://open-meteo.com/en/docs) · [NYSE 交易日历](https://www.nyse.com/trade/hours-calendars)。
