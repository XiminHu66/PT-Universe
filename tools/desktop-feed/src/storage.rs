use crate::{
    model::{Cache, Config},
    platform,
};
use serde::{Serialize, de::DeserializeOwned};
use std::{
    fs::{self, File},
    io::{self, Read, Write},
    path::{Path, PathBuf},
};

const MAX_SIZE: u64 = 3_000_000;

pub struct Storage(PathBuf);
impl Storage {
    pub fn new() -> io::Result<Self> {
        let root = if cfg!(windows) {
            std::env::var_os("LOCALAPPDATA").map(PathBuf::from)
        } else {
            std::env::var_os("XDG_DATA_HOME")
                .map(PathBuf::from)
                .or_else(|| std::env::var_os("HOME").map(|p| PathBuf::from(p).join(".local/share")))
        }
        .ok_or_else(|| io::Error::other("user data directory unavailable"))?;
        let path = root.join("DesktopFeed");
        fs::create_dir_all(&path)?;
        Ok(Self(path))
    }
    pub fn load(&self) -> (Config, Cache, bool) {
        let (config, config_warning) = load(&self.0, "settings-v1.json");
        let (cache, cache_warning) = load(&self.0, "snapshot-v1.json");
        (config, cache, config_warning || cache_warning)
    }
    pub fn config(&self, config: &Config) -> io::Result<()> {
        save(&self.0, "settings-v1.json", config)
    }
    pub fn cache(&self, cache: &Cache) -> io::Result<()> {
        save(&self.0, "snapshot-v1.json", cache)
    }
    pub fn load_key(&self) -> io::Result<String> {
        let path = self.0.join("quote-key.dpapi");
        if !path.exists() {
            return Ok(String::new());
        }
        let raw = read(&path)?;
        let decoded = platform::protect(&raw, false)?;
        String::from_utf8(decoded).map_err(io::Error::other)
    }
    pub fn save_key(&self, key: &str) -> io::Result<()> {
        let path = self.0.join("quote-key.dpapi");
        if key.is_empty() {
            return match fs::remove_file(path) {
                Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(()),
                r => r,
            };
        }
        let protected = platform::protect(key.as_bytes(), true)?;
        replace(&path, &protected)
    }
}
fn read(path: &Path) -> io::Result<Vec<u8>> {
    let mut bytes = Vec::new();
    File::open(path)?
        .take(MAX_SIZE + 1)
        .read_to_end(&mut bytes)?;
    if bytes.len() as u64 > MAX_SIZE {
        return Err(io::Error::other("file too large"));
    }
    Ok(bytes)
}
fn load<T: DeserializeOwned + Default>(root: &Path, name: &str) -> (T, bool) {
    let path = root.join(name);
    let get = |path: &Path| {
        read(path)
            .ok()
            .and_then(|b| serde_json::from_slice::<T>(&b).ok())
    };
    if let Some(value) = get(&path) {
        return (value, false);
    }
    let backup = path.with_extension("bak");
    (
        get(&backup).unwrap_or_default(),
        path.exists() || backup.exists(),
    )
}
fn save<T: Serialize>(root: &Path, name: &str, value: &T) -> io::Result<()> {
    let path = root.join(name);
    let current = serde_json::to_vec(value)?;
    if current.len() as u64 > MAX_SIZE {
        return Err(io::Error::other("snapshot too large"));
    }
    if let Ok(old) = read(&path)
        && serde_json::from_slice::<serde_json::Value>(&old).is_ok()
    {
        replace(&path.with_extension("bak"), &old)?;
    }
    replace(&path, &current)
}
fn replace(path: &Path, data: &[u8]) -> io::Result<()> {
    let tmp = path.with_extension(format!(
        "{}.tmp",
        path.extension().unwrap_or_default().to_string_lossy()
    ));
    let mut file = File::create(&tmp)?;
    file.write_all(data)?;
    file.sync_all()?;
    drop(file);
    fs::rename(tmp, path)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn uses_last_good_backup_when_current_is_damaged() {
        let root = std::env::temp_dir().join(format!("desktop-feed-test-{}", std::process::id()));
        fs::create_dir_all(&root).unwrap();
        save(&root, "test.json", &vec![1u8]).unwrap();
        save(&root, "test.json", &vec![2u8]).unwrap();
        fs::write(root.join("test.json"), b"interrupted").unwrap();
        assert_eq!(load::<Vec<u8>>(&root, "test.json"), (vec![1], true));
        save(&root, "test.json", &vec![3u8]).unwrap();
        assert_eq!(load::<Vec<u8>>(&root, "test.json"), (vec![3], false));
        assert_eq!(read(&root.join("test.bak")).unwrap(), b"[1]");
        fs::remove_dir_all(root).unwrap();
    }
}

#[cfg(test)]
mod upgrade_tests {
    use super::*;
    #[test]
    fn previous_version_keeps_watchlist_reminders_and_market_cache() {
        let config: Config = serde_json::from_str(r#"{
            "stocks":["MU","SNDK"],"quote_minutes":8,"news_on":true,
            "feeds":[{"name":"legacy","url":"https://example.com/feed","category":"Finance","important":false}],
            "reminders":[{"id":17,"title":"检查报告","day":"2026-12-07","time":"09:00:00",
                "repeat":"Weekdays","done_until":null,"notified":null,"snooze":null,"snoozed_day":null}]
        }"#).unwrap();
        assert_eq!(config.stocks, ["MU", "SNDK"]);
        assert_eq!(config.quote_minutes, 8);
        assert_eq!(config.reminders[0].id, 17);
        assert!(config.weather_location.is_none());
        let snapshot: Cache = serde_json::from_str(r#"{
            "quotes":{"MU":{"price":100.0,"previous":99.0,"stamp":"2026-12-07T19:00:00Z","received":"2026-12-07T19:00:06Z","provider":"Desk"}},
            "feeds":{"legacy":{"items":[]}}
        }"#).unwrap();
        assert_eq!(snapshot.quotes["MU"].price, 100.);
        assert!(snapshot.quotes["MU"].session_open.is_none());
        assert!(snapshot.quotes["MU"].source_checked.is_none());
        assert!(snapshot.weather.is_none());
    }
}
