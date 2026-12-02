# YTM RS Personal

Windows x64 免安装播放器，保留 ytm-rs 的原生界面、主题和访客播放。账号入口打开默认浏览器里的官方 YouTube Music。Google 会话留在浏览器中。

## 下载和更新

在 [PT Universe Releases](https://github.com/XiminHu66/PT-Universe/releases) 找到最新的 `ytm-rs-personal-v*` 正式发布。解压整个 `YTM-RS-Personal-Windows-x64.zip`，打开 `ytm-rs-personal.exe`。同目录下的 `portable.txt` 启用便携模式，数据在 `data-personal`。

打开「设置 → 关于 → 更新」可手动检查。自动检查默认在启动后及运行期间每六小时执行一次。发现新版后，点击下载，在退出播放器后将新版解压到原目录，保留已有的 `data-personal`。客户端先发现个人版的版本标签，再确认对应的正式发布有 Windows x64 ZIP。GitHub 请求无需账户令牌，下载在浏览器里执行。

## 开发和发布

`personal.patch` 记录个人版全部改动，`prepare.py` 用固定的上游提交重建完整源码。上游的 GPL-3.0 许可证随源码生成并随发布包提供。

```powershell
python tools/ytm-rs-personal/prepare.py ../ytm-rs-personal-build
cd ../ytm-rs-personal-build
cargo build --release --locked
```

Windows 本机构建使用 Rust stable 和 Visual Studio C++ Build Tools。发布新版本时，在补丁里同时更新 `Cargo.toml` 和 `Cargo.lock` 的播放器版本，然后在 PT Universe 的 Actions 中手动运行 **Release YTM RS Personal**。工作流以该版本发布独立的 `ytm-rs-personal-v<版本>`，附 Windows x64 便携 ZIP、对应源码和 SHA-256 校验文件。
