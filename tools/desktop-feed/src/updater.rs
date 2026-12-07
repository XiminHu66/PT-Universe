use crate::net;
use eframe::egui;
use reqwest::{Url, blocking::Client};
use ring::digest::{Context, SHA256};
use serde::Deserialize;
use std::{
    io::{self, Read, Write},
    sync::mpsc::{self, Receiver, TryRecvError},
    time::Duration,
};

#[cfg(windows)]
mod install;

pub const REPOSITORY_RELEASES: &str = "https://github.com/XiminHu66/PT-Universe/releases";
pub const VERSION: &str = env!("CARGO_PKG_VERSION");
const TAG_PREFIX: &str = "desktop-feed-v";
const ASSET: &str = "DesktopFeed.exe";
const MAX_BINARY: u64 = 40 * 1024 * 1024;
const RELEASES_PER_PAGE: usize = 30;

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
struct Version([u32; 3]);

impl Version {
    fn parse(value: &str) -> Option<Self> {
        let mut parts = value.split('.');
        let mut result = [0; 3];
        for number in &mut result {
            let part = parts.next()?;
            if part.is_empty()
                || (part.len() > 1 && part.starts_with('0'))
                || !part.bytes().all(|b| b.is_ascii_digit())
            {
                return None;
            }
            *number = part.parse().ok()?;
        }
        parts.next().is_none().then_some(Self(result))
    }
}

#[derive(Debug, Clone)]
pub struct Release {
    pub tag: String,
    version: Version,
    size: u64,
    digest: [u8; 32],
}

#[derive(Deserialize)]
struct GitHubRelease {
    tag_name: String,
    draft: bool,
    prerelease: bool,
    assets: Vec<GitHubAsset>,
}

#[derive(Deserialize)]
struct GitHubAsset {
    name: String,
    state: String,
    size: u64,
    digest: Option<String>,
}

fn checksum(hex: &str) -> Option<[u8; 32]> {
    if hex.len() != 64 || !hex.bytes().all(|b| b.is_ascii_hexdigit()) {
        return None;
    }
    let mut bytes = [0; 32];
    for (i, b) in bytes.iter_mut().enumerate() {
        *b = u8::from_str_radix(&hex[i * 2..i * 2 + 2], 16).ok()?;
    }
    Some(bytes)
}

impl GitHubRelease {
    fn release(self) -> Option<Release> {
        if self.draft || self.prerelease {
            return None;
        }
        let version = Version::parse(self.tag_name.strip_prefix(TAG_PREFIX)?)?;
        let exe = self
            .assets
            .into_iter()
            .find(|a| a.name == ASSET && a.state == "uploaded")?;
        if !(1024..=MAX_BINARY).contains(&exe.size) {
            return None;
        }
        Some(Release {
            tag: self.tag_name,
            version,
            size: exe.size,
            digest: checksum(exe.digest?.strip_prefix("sha256:")?)?,
        })
    }
}

fn find_release(client: &Client) -> Result<Option<Release>, &'static str> {
    let mut best = None;
    for page in 1..=3 {
        let response = client
            .get("https://api.github.com/repos/XiminHu66/PT-Universe/releases")
            .header("Accept", "application/vnd.github+json")
            .query(&[("per_page", RELEASES_PER_PAGE), ("page", page)])
            .send()
            .map_err(|_| "连接 GitHub 失败，请稍后重试。")?;
        let value =
            net::json(response).map_err(|_| "无法读取 PT Universe 发布记录，请稍后重试。")?;
        let releases: Vec<GitHubRelease> =
            serde_json::from_value(value).map_err(|_| "GitHub 返回了无效的发布记录。")?;
        let finished = releases.len() < RELEASES_PER_PAGE;
        for release in releases.into_iter().filter_map(GitHubRelease::release) {
            if best
                .as_ref()
                .is_none_or(|b: &Release| release.version > b.version)
            {
                best = Some(release);
            }
        }
        if finished {
            break;
        }
    }
    Ok(best)
}

fn allowed_asset_url(url: &Url) -> bool {
    net::public_url(url.as_str()).is_some()
        && matches!(
            url.host_str(),
            Some(
                "github.com"
                    | "release-assets.githubusercontent.com"
                    | "objects.githubusercontent.com"
            )
        )
}

fn read_verified(input: impl Read, mut output: impl Write, release: &Release) -> io::Result<()> {
    let mut input = input.take(release.size + 1);
    let mut hash = Context::new(&SHA256);
    let mut magic = [0u8; 2];
    input.read_exact(&mut magic)?;
    if magic != *b"MZ" {
        return Err(io::Error::other("invalid Windows image"));
    }
    hash.update(&magic);
    output.write_all(&magic)?;
    let mut total = 2;
    let mut buffer = [0; 64 * 1024];
    loop {
        let n = input.read(&mut buffer)?;
        if n == 0 {
            break;
        }
        total += n as u64;
        if total > release.size {
            return Err(io::Error::other("unexpected update size"));
        }
        hash.update(&buffer[..n]);
        output.write_all(&buffer[..n])?;
    }
    if total != release.size || hash.finish().as_ref() != release.digest {
        return Err(io::Error::other("update checksum mismatch"));
    }
    output.flush()?;
    Ok(())
}

fn download<W: Write>(release: &Release, output: W) -> Result<(), &'static str> {
    let client =
        net::client_with_timeout(Duration::from_secs(180)).map_err(|_| "无法建立更新连接。")?;
    let mut url = Url::parse(&format!(
        "{REPOSITORY_RELEASES}/download/{}/{ASSET}",
        release.tag
    ))
    .map_err(|_| "发布地址无效。")?;
    for _ in 0..5 {
        if !allowed_asset_url(&url) {
            return Err("更新地址未通过校验。");
        }
        let response = client
            .get(url.clone())
            .send()
            .map_err(|_| "更新下载失败，请重试。")?;
        if response.status().is_redirection() {
            url = response
                .headers()
                .get("location")
                .and_then(|h| h.to_str().ok())
                .and_then(|s| url.join(s).ok())
                .ok_or("GitHub 下载跳转无效。")?;
            continue;
        }
        if !response.status().is_success() {
            return Err("GitHub 更新文件暂时无法下载。");
        }
        return read_verified(response, output, release)
            .map_err(|_| "更新文件下载不完整或 SHA-256 校验失败。");
    }
    Err("GitHub 下载跳转次数超限。")
}

#[derive(Default)]
pub enum State {
    #[default]
    Idle,
    Checking,
    NoRelease,
    Current,
    Available(Release),
    Downloading,
    Restarting,
    Failed(&'static str),
}

enum Outcome {
    Checked(Result<Option<Release>, &'static str>),
    Install(Result<(), &'static str>),
}

#[derive(Default)]
pub struct Updater {
    pub state: State,
    pending: Option<Receiver<Outcome>>,
}

impl Updater {
    pub fn check(&mut self, ctx: &egui::Context) {
        self.state = State::Checking;
        self.run(ctx, || {
            Outcome::Checked(
                net::client()
                    .map_err(|_| "无法建立更新连接。")
                    .and_then(|c| find_release(&c)),
            )
        });
    }

    pub fn install(&mut self, ctx: &egui::Context, release: Release) {
        self.state = State::Downloading;
        self.run(ctx, move || Outcome::Install(prepare(&release)));
    }

    fn run(&mut self, ctx: &egui::Context, task: impl FnOnce() -> Outcome + Send + 'static) {
        let (sender, receiver) = mpsc::channel();
        let ctx = ctx.clone();
        self.pending = Some(receiver);
        std::thread::spawn(move || {
            let _ = sender.send(task());
            ctx.request_repaint();
        });
    }

    pub fn poll(&mut self) -> bool {
        let Some(pending) = &self.pending else {
            return false;
        };
        self.state = match pending.try_recv() {
            Err(TryRecvError::Empty) => return false,
            Err(TryRecvError::Disconnected) => State::Failed("更新任务意外中断。"),
            Ok(Outcome::Checked(Ok(None))) => State::NoRelease,
            Ok(Outcome::Checked(Ok(Some(r))))
                if Version::parse(VERSION).is_some_and(|v| r.version > v) =>
            {
                State::Available(r)
            }
            Ok(Outcome::Checked(Ok(Some(_)))) => State::Current,
            Ok(Outcome::Checked(Err(message)) | Outcome::Install(Err(message))) => {
                State::Failed(message)
            }
            Ok(Outcome::Install(Ok(()))) => State::Restarting,
        };
        self.pending = None;
        matches!(self.state, State::Restarting)
    }
}

#[cfg(windows)]
fn prepare(release: &Release) -> Result<(), &'static str> {
    install::prepare(release)
}

#[cfg(not(windows))]
fn prepare(release: &Release) -> Result<(), &'static str> {
    // Keep the fetch and verification path type-checked on non-Windows test hosts.
    let _ = (download::<io::Sink>, release);
    Err("程序替换只支持 Windows。")
}

pub fn handle_worker() -> bool {
    #[cfg(windows)]
    {
        install::handle_worker()
    }
    #[cfg(not(windows))]
    {
        false
    }
}

pub fn startup_notice() -> Option<&'static str> {
    #[cfg(windows)]
    install::cleanup();
    for argument in std::env::args_os() {
        match argument.to_str() {
            Some("--desktopfeed-update-complete") => return Some("已完成客户端更新。"),
            Some("--desktopfeed-update-failed") => return Some("更新未完成，已重新打开原版本。"),
            _ => (),
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{from_value, json};

    fn sample(tag: &str, pre: bool, name: &str, digest: Option<&str>) -> GitHubRelease {
        from_value(
            json!({"tag_name":tag,"draft":false,"prerelease":pre,"assets":[
                {"name":name,"state":"uploaded","size":2048,"digest":digest}
            ]}),
        )
        .unwrap()
    }

    #[test]
    fn only_product_stable_releases_with_valid_digest_are_candidates() {
        let digest = format!("sha256:{}", "a".repeat(64));
        assert!(
            sample("desktop-feed-v0.4.0", false, ASSET, Some(&digest))
                .release()
                .is_some()
        );
        for tag in [
            "ytm-rs-personal-v9.0.0",
            "desktop-feed-v0.4.0-preview",
            "desktop-feed-v0.04.0",
            "desktop-feed-v+1.2.3",
        ] {
            assert!(
                sample(tag, false, ASSET, Some(&digest)).release().is_none(),
                "{tag}"
            );
        }
        assert!(
            sample("desktop-feed-v0.4.0", true, ASSET, Some(&digest))
                .release()
                .is_none()
        );
        assert!(
            sample("desktop-feed-v0.4.0", false, "payload.exe", Some(&digest))
                .release()
                .is_none()
        );
        assert!(
            sample("desktop-feed-v0.4.0", false, ASSET, None)
                .release()
                .is_none()
        );
        assert!(Version::parse("1.10.0") > Version::parse("1.9.999"));
    }

    #[test]
    fn validates_asset_origin_length_and_hash_before_install() {
        assert!(allowed_asset_url(
            &Url::parse("https://release-assets.githubusercontent.com/file?q=123").unwrap()
        ));
        for url in [
            "http://github.com/file",
            "https://github.com.attacker.test/file",
            "https://github.com@attacker.test/file",
            "https://127.0.0.1/file",
        ] {
            assert!(!allowed_asset_url(&Url::parse(url).unwrap()), "{url}");
        }
        let bytes = b"MZvalid";
        let mut ctx = Context::new(&SHA256);
        ctx.update(bytes);
        let release = Release {
            tag: "desktop-feed-v0.4.0".into(),
            version: Version([0, 4, 0]),
            size: bytes.len() as u64,
            digest: ctx.finish().as_ref().try_into().unwrap(),
        };
        let mut out = Vec::new();
        read_verified(&bytes[..], &mut out, &release).unwrap();
        assert_eq!(&out, bytes);
        for invalid in [
            &b"MZother"[..],
            &b"MZvalidx"[..],
            &b"MZval"[..],
            &b"ZZvalid"[..],
        ] {
            assert!(read_verified(invalid, io::sink(), &release).is_err());
        }
    }
}
