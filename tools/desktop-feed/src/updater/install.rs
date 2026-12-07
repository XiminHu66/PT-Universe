use super::{ASSET, MAX_BINARY, Release, Version, checksum, download, read_verified};
use std::{
    ffi::OsStr,
    fs::{self, File, OpenOptions},
    io,
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::{self, Command},
};
use windows_sys::Win32::{
    Foundation::{CloseHandle, ERROR_INVALID_PARAMETER, WAIT_OBJECT_0},
    System::Threading::{CREATE_NO_WINDOW, OpenProcess, WaitForSingleObject},
};

const WORK_PREFIX: &str = ".desktopfeed-update-";
const HELPER: &str = "update-worker.exe";
const STAGED: &str = "new.exe";
const BACKUP: &str = "previous.exe";
const MARKER: &str = "completed";
const APPLY: &str = "--desktopfeed-apply-update";

fn installation() -> io::Result<(PathBuf, PathBuf)> {
    let exe = process_exe()?.canonicalize()?;
    let dir = exe
        .parent()
        .ok_or_else(|| io::Error::other("missing install folder"))?
        .to_owned();
    Ok((exe, dir))
}

fn process_exe() -> io::Result<PathBuf> {
    std::env::current_exe()
}

pub fn prepare(release: &Release) -> Result<(), &'static str> {
    let (current, directory) = installation().map_err(|_| "找不到程序所在目录。")?;
    let name = current.file_name().ok_or("找不到当前程序文件名。")?;
    let mut random = [0u8; 12];
    ring::rand::SecureRandom::fill(&ring::rand::SystemRandom::new(), &mut random)
        .map_err(|_| "无法准备安全的更新暂存目录。")?;
    let nonce: String = random.iter().map(|byte| format!("{byte:02x}")).collect();
    let working = directory.join(format!("{WORK_PREFIX}{nonce}"));
    fs::create_dir(&working).map_err(|_| "程序所在目录不可写。请先解压到自己可写的目录。")?;

    let result = (|| {
        let mut staged = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(working.join(STAGED))
            .map_err(|_| "无法保存临时更新文件。")?;
        download(release, &mut staged)?;
        staged.sync_all().map_err(|_| "更新文件写入失败。")?;
        drop(staged);
        let helper = working.join(HELPER);
        fs::copy(current.clone(), &helper).map_err(|_| "无法启动更新助手。")?;
        let digest: String = release.digest.iter().map(|b| format!("{b:02x}")).collect();
        Command::new(helper)
            .creation_flags(CREATE_NO_WINDOW)
            .current_dir(&directory)
            .arg(APPLY)
            .arg(process::id().to_string())
            .arg(name)
            .arg(release.size.to_string())
            .arg(digest)
            .spawn()
            .map_err(|_| "无法启动更新助手。")?;
        Ok(())
    })();
    if result.is_err() {
        let _ = fs::remove_file(working.join(STAGED));
        let _ = fs::remove_file(working.join(HELPER));
        let _ = fs::remove_dir(working);
    }
    result
}

fn wait_for_exit(pid: u32) -> io::Result<()> {
    // SYNCHRONIZE permits waiting without permission to read or modify the process.
    const SYNCHRONIZE: u32 = 0x0010_0000;
    let handle = unsafe { OpenProcess(SYNCHRONIZE, 0, pid) };
    if handle.is_null() {
        let error = io::Error::last_os_error();
        if error.raw_os_error() == Some(ERROR_INVALID_PARAMETER as i32) {
            return Ok(());
        }
        return Err(error);
    }
    let wait = unsafe { WaitForSingleObject(handle, 45_000) };
    unsafe { CloseHandle(handle) };
    if wait == WAIT_OBJECT_0 {
        Ok(())
    } else {
        Err(io::Error::other("application did not exit"))
    }
}

fn staged_paths(target_name: &OsStr) -> io::Result<(PathBuf, PathBuf)> {
    let exe = process_exe()?.canonicalize()?;
    let working = exe
        .parent()
        .ok_or_else(|| io::Error::other("invalid worker directory"))?;
    let valid_work = working
        .file_name()
        .and_then(OsStr::to_str)
        .and_then(|n| n.strip_prefix(WORK_PREFIX))
        .is_some_and(|suffix| suffix.len() == 24 && suffix.bytes().all(|b| b.is_ascii_hexdigit()));
    let name = Path::new(target_name);
    if exe.file_name() != Some(OsStr::new(HELPER))
        || !valid_work
        || name.file_name() != Some(target_name)
        || name
            .extension()
            .and_then(OsStr::to_str)
            .is_none_or(|x| !x.eq_ignore_ascii_case("exe"))
    {
        return Err(io::Error::other("invalid update destination"));
    }
    let directory = working
        .parent()
        .ok_or_else(|| io::Error::other("invalid install path"))?;
    Ok((working.to_owned(), directory.join(name)))
}

fn run_worker(pid: u32, target_name: &OsStr, size: u64, digest: [u8; 32]) -> io::Result<()> {
    let (working, target) = staged_paths(target_name)?;
    let staged = working.join(STAGED);
    let backup = working.join(BACKUP);
    let release = Release {
        tag: ASSET.into(),
        version: Version([0, 0, 0]),
        size,
        digest,
    };
    read_verified(File::open(&staged)?, io::sink(), &release)?;
    wait_for_exit(pid)?;
    let directory = target
        .parent()
        .ok_or_else(|| io::Error::other("invalid install folder"))?;
    let start = |status| {
        Command::new(&target)
            .current_dir(directory)
            .arg(status)
            .spawn()
    };
    if let Err(error) = fs::copy(&target, &backup).and_then(|_| fs::rename(&staged, &target)) {
        let _ = start("--desktopfeed-update-failed");
        return Err(error);
    }
    if let Err(error) = start("--desktopfeed-update-complete") {
        if fs::rename(&backup, &target).is_ok() {
            let _ = start("--desktopfeed-update-failed");
        }
        return Err(error);
    }
    fs::write(working.join(MARKER), b"complete\n")?;
    Ok(())
}

pub fn handle_worker() -> bool {
    let mut args = std::env::args_os().skip(1);
    if args.next().as_deref() != Some(OsStr::new(APPLY)) {
        return false;
    }
    let values = (|| {
        let pid = args.next()?.to_str()?.parse::<u32>().ok()?;
        let file = args.next()?;
        let size = args.next()?.to_str()?.parse::<u64>().ok()?;
        let digest = checksum(args.next()?.to_str()?)?;
        (pid != 0 && (1024..=MAX_BINARY).contains(&size) && args.next().is_none())
            .then_some((pid, file, size, digest))
    })();
    let result = values
        .is_some_and(|(pid, file, size, digest)| run_worker(pid, &file, size, digest).is_ok());
    process::exit(if result { 0 } else { 1 });
}

pub(super) fn cleanup() {
    let Ok((_, directory)) = installation() else {
        return;
    };
    let Ok(entries) = fs::read_dir(directory) else {
        return;
    };
    for entry in entries.flatten() {
        if !entry.file_type().is_ok_and(|t| t.is_dir()) {
            continue;
        }
        let base = entry.file_name();
        let Some(suffix) = base
            .to_str()
            .and_then(|name| name.strip_prefix(WORK_PREFIX))
        else {
            continue;
        };
        if suffix.len() != 24 || !suffix.bytes().all(|b| b.is_ascii_hexdigit()) {
            continue;
        }
        let work = entry.path();
        if !work.join(MARKER).is_file() {
            continue;
        }
        // Never recurse into a path or follow a directory link during cleanup.
        if fs::remove_file(work.join(HELPER)).is_ok() {
            let _ = fs::remove_file(work.join(BACKUP));
            let _ = fs::remove_file(work.join(MARKER));
            let _ = fs::remove_dir(work);
        }
    }
}
