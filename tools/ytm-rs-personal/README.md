# YTM RS Personal

Windows x64 免安装播放器，保留 ytm-rs 的原生界面、主题和访客播放。侧栏的「下载」显示本机曲目。设置的账号页打开默认浏览器里的官方 YouTube Music，Google 会话留在浏览器中。

## 下载和更新

在 [PT Universe Releases](https://github.com/XiminHu66/PT-Universe/releases) 找到最新的 `ytm-rs-personal-v*` 正式发布。解压整个 `YTM-RS-Personal-Windows-x64.zip`，打开 `ytm-rs-personal.exe`。同目录下的 `portable.txt` 启用便携模式，数据在 `data-personal`。

打开「设置 → 关于 → 更新」，点击「立即检查」。从 0.4.5 起，发现新版后点击「立即更新」。客户端从 PT Universe 下载 Windows x64 便携包并校验 GitHub 发布的 SHA-256，替换程序文件后重启。检查和更新由你手动发起，GitHub 请求无需账户令牌。

从 0.4.4 或更早版本升级时，先关闭播放器，将 0.4.5 完整解压到原文件夹，保留 `data-personal`。

简体中文界面使用内置的 Noto Sans SC，适配菜单和歌词中的中文。首次构建时，准备脚本会从固定版本下载字体和许可证并校验。

## 开发和发布

`personal.patch` 记录个人版全部改动，`prepare.py` 用固定的上游提交重建完整源码。上游的 GPL-3.0 许可证随源码生成并随发布包提供。

```powershell
python tools/ytm-rs-personal/prepare.py ../ytm-rs-personal-build
cd ../ytm-rs-personal-build
cargo build --release --locked
```

Windows 本机构建使用 Rust stable 和 Visual Studio C++ Build Tools。发布新版本时，在补丁里同时更新 `Cargo.toml` 和 `Cargo.lock` 的播放器版本，然后在 PT Universe 的 Actions 中手动运行 **Release YTM RS Personal**。工作流以该版本发布独立的 `ytm-rs-personal-v<版本>`，附 Windows x64 便携 ZIP、对应源码和 SHA-256 校验文件。
