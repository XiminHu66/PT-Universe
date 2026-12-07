#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]

mod model;
mod net;
mod platform;
mod storage;
mod ui;
mod updater;
mod weather;
mod window;
mod work;

use chrono::{Local, NaiveDate, TimeDelta, Timelike, Utc};
use eframe::egui;
use model::{Baseline, Cache, Config, Provider, regular_session};
use net::Failure;
use platform::{Monitor, Tray, TrayAction};
use std::{
    collections::{BTreeMap, HashSet},
    time::{Duration, Instant},
};
use storage::Storage;
use work::{Quotes, Update, Workers};

const FIVE: usize = 5;

struct App {
    cfg: Config,
    cache: Cache,
    storage: Option<Storage>,
    workers: Workers,
    key: String,
    notice: Option<String>,
    page: ui::Page,
    updater: updater::Updater,
    calendar_month: NaiveDate,
    calendar_day: NaiveDate,
    last_today: NaiveDate,
    memo_save_at: Option<Instant>,
    weather_editor: ui::WeatherEditor,
    weather_issue: Option<Failure>,
    weather_failures: u32,
    weather_at: Instant,
    weather_busy: bool,
    quote_selected: Option<String>,
    rule: ui::RuleEditor,
    task: ui::TaskEditor,
    stock_input: String,
    key_input: String,
    errors: BTreeMap<String, Failure>,
    baselines: BTreeMap<u64, Baseline>,
    pending: Vec<String>,
    quote_at: Instant,
    next_batch: usize,
    last_periodic: Instant,
    last_reminder_check: Option<i64>,
    dirty: bool,
    id: u64,
    tray: Option<Tray>,
    tray_attempted: bool,
    hidden: bool,
    monitors: Vec<Monitor>,
    window: window::WindowState,
    preview: bool,
    last_regular_session: bool,
}
impl App {
    fn new(ctx: &egui::Context, preview: bool) -> Self {
        let storage = if preview { None } else { Storage::new().ok() };
        let (mut cfg, cache, broken) = storage.as_ref().map(Storage::load).unwrap_or_default();
        let key_result = storage.as_ref().map(Storage::load_key).transpose();
        let mut notice = None;
        if broken {
            notice = Some("本地文件异常，已尝试恢复上一版本".into());
        }
        if storage.is_none() && !preview {
            notice = Some("用户目录不可写，本次设置无法保存".into());
        }
        if key_result.is_err() {
            notice = Some("无法解锁行情密钥，请重新保存".into());
        }
        let key = key_result.ok().flatten().unwrap_or_default();
        cfg.width = if cfg.width.is_finite() {
            cfg.width.clamp(window::MIN_WIDTH, window::DOCK_MAX)
        } else {
            348.
        };
        cfg.quote_minutes = cfg.quote_minutes.clamp(6, 30);
        cfg.stocks
            .retain(|s| model::clean_symbol(s).as_ref() == Some(s));
        let mut dedup = HashSet::new();
        cfg.stocks.retain(|s| dedup.insert(s.clone()));
        cfg.stocks.truncate(10);
        cfg.history.truncate(80);
        let id = cfg
            .rules
            .iter()
            .map(|v| v.id)
            .chain(cfg.reminders.iter().map(|v| v.id))
            .max()
            .unwrap_or(0)
            .saturating_add(1);
        cfg.weather_location = cfg.weather_location.and_then(|location| {
            let (latitude, longitude) = location.coordinates();
            weather::Location::new(location.name, latitude, longitude)
        });
        let weather_editor = ui::WeatherEditor::new(cfg.weather_location.as_ref());
        let today = Local::now().date_naive();
        let last_now = Instant::now();
        let last_periodic = last_now
            .checked_sub(Duration::from_secs(60))
            .unwrap_or(last_now);
        ui::install_theme(ctx);
        let window = window::WindowState::new(cfg.floating);
        let mut app = Self {
            cfg,
            cache,
            storage,
            workers: Workers::new(ctx.clone()),
            key,
            notice,
            page: ui::Page::Home,
            updater: updater::Updater::default(),
            calendar_month: ui::month_start(today),
            calendar_day: today,
            last_today: today,
            memo_save_at: None,
            weather_editor,
            weather_issue: None,
            weather_failures: 0,
            weather_at: last_now,
            weather_busy: false,
            quote_selected: None,
            rule: Default::default(),
            task: Default::default(),
            stock_input: String::new(),
            key_input: String::new(),
            errors: BTreeMap::new(),
            baselines: BTreeMap::new(),
            pending: vec![],
            quote_at: last_now,
            next_batch: 0,
            last_periodic,
            last_reminder_check: None,
            dirty: false,
            id,
            tray: None,
            tray_attempted: false,
            hidden: false,
            monitors: vec![],
            window,
            preview,
            last_regular_session: regular_session(Utc::now()),
        };
        if preview {
            ui::populate_preview(&mut app);
        }
        app
    }
    fn save(&mut self) -> bool {
        if self.preview {
            self.memo_save_at = None;
            return true;
        }
        if self
            .storage
            .as_ref()
            .is_some_and(|store| store.config(&self.cfg).is_ok())
        {
            self.memo_save_at = None;
            true
        } else {
            self.notice = Some("本地设置保存失败".into());
            false
        }
    }
    fn persist_cache(&mut self) {
        if !self.preview && self.dirty {
            if self
                .storage
                .as_ref()
                .is_some_and(|s| s.cache(&self.cache).is_ok())
            {
                self.dirty = false;
            } else {
                self.notice = Some("快照写入失败，已有数据仍显示".into());
            }
        }
    }
    fn next_id(&mut self) -> u64 {
        let prior = self.id;
        self.id = self.id.saturating_add(1);
        prior
    }
    fn weather_snapshot(&self) -> Option<&weather::Snapshot> {
        self.cache
            .weather
            .as_ref()
            .filter(|weather| self.cfg.weather_location.as_ref() == Some(&weather.location))
    }
    fn refresh_weather(&mut self) {
        if self.weather_issue.is_none()
            && self
                .weather_snapshot()
                .is_none_or(|weather| Utc::now() - weather.updated >= TimeDelta::minutes(2))
        {
            self.weather_at = Instant::now();
        }
    }
    fn schedule(&mut self) {
        if self.preview {
            return;
        }
        let instant = Instant::now();
        let now = Utc::now();
        let session = regular_session(now);
        if session != self.last_regular_session {
            self.last_regular_session = session;
            self.baselines.clear();
            if self.errors.values().all(|error| *error != Failure::Limited) {
                self.quote_at = instant;
            }
        }
        if self.cfg.stock_on
            && !self.cfg.stocks.is_empty()
            && self.pending.is_empty()
            && instant >= self.quote_at
        {
            let desk = self.cfg.provider == Provider::Desk;
            if desk || !self.key.is_empty() {
                let symbols = if desk {
                    self.cfg.stocks.clone()
                } else {
                    let groups = self.cfg.stocks.len().div_ceil(FIVE);
                    let selected = self
                        .cfg
                        .stocks
                        .chunks(FIVE)
                        .nth(self.next_batch % groups)
                        .unwrap()
                        .to_vec();
                    let utc_day = now.date_naive();
                    if self.cache.credits_day != Some(utc_day) {
                        self.cache.credits_day = Some(utc_day);
                        self.cache.credits_used = 0;
                    }
                    let too_soon = self.cache.last_credit_spent.is_some_and(|t| {
                        (now - t).num_seconds() < 65 && (now - t).num_seconds() >= 0
                    });
                    if self.cache.credits_used + selected.len() > 720 || too_soon {
                        self.quote_at =
                            instant + Duration::from_secs(if too_soon { 65 } else { 600 });
                        vec![]
                    } else {
                        self.next_batch = (self.next_batch + 1) % groups;
                        self.cache.credits_used += selected.len();
                        self.cache.last_credit_spent = Some(now);
                        self.dirty = true;
                        self.persist_cache();
                        selected
                    }
                };
                if !symbols.is_empty() {
                    let two = !desk && self.cfg.stocks.len() > FIVE;
                    let seconds = if session {
                        if two && self.next_batch != 0 {
                            65
                        } else {
                            self.cfg.quote_minutes * 60 - if two { 65 } else { 0 }
                        }
                    } else if two && self.next_batch != 0 {
                        65
                    } else {
                        60 * 60
                    };
                    self.quote_at = instant + Duration::from_secs(seconds);
                    if self
                        .workers
                        .stock
                        .try_send(Quotes {
                            provider: self.cfg.provider,
                            symbols: symbols.clone(),
                            key: if desk {
                                String::new()
                            } else {
                                self.key.clone()
                            },
                        })
                        .is_ok()
                    {
                        self.pending = symbols;
                    }
                }
            } else {
                self.quote_at = instant + Duration::from_secs(60);
            }
        }
        if !self.weather_busy
            && instant >= self.weather_at
            && let Some(location) = self.cfg.weather_location.clone()
            && self.workers.weather.try_send(location).is_ok()
        {
            self.weather_busy = true;
        }
    }
    fn drain(&mut self) {
        while let Ok(msg) = self.workers.updates.try_recv() {
            match msg {
                Update::Quotes { provider, items } => {
                    self.pending.clear();
                    if self.cfg.provider != provider || !self.cfg.stock_on {
                        continue;
                    }
                    let now = Utc::now();
                    let mut notifications = vec![];
                    for (symbol, result) in items {
                        if !self.cfg.stocks.contains(&symbol) {
                            continue;
                        }
                        match result {
                            Ok(value) => {
                                self.errors.remove(&symbol);
                                if self.cache.quotes.get(&symbol).is_some_and(|old| {
                                    old.provider == value.provider && old.stamp > value.stamp
                                }) {
                                    continue;
                                }
                                for rule in self
                                    .cfg
                                    .rules
                                    .iter_mut()
                                    .filter(|r| r.on && r.symbol == symbol)
                                {
                                    if (provider == Provider::Desk && !rule.allow_delayed)
                                        || !self.baselines.entry(rule.id).or_default().observe(
                                            rule,
                                            &value,
                                            now,
                                            self.cfg.quote_minutes,
                                        )
                                    {
                                        continue;
                                    }
                                    notifications.push(format!(
                                        "{symbol} {} ${:.2}，报价 ${:.2}",
                                        rule.direction.label(),
                                        rule.target,
                                        value.price
                                    ));
                                    if !rule.repeat {
                                        rule.on = false;
                                    }
                                }
                                self.cache.quotes.insert(symbol, value);
                                self.dirty = true;
                            }
                            Err(error) => {
                                if error == Failure::Limited {
                                    self.quote_at = Instant::now() + Duration::from_secs(600);
                                }
                                for rule in self.cfg.rules.iter().filter(|r| r.symbol == symbol) {
                                    self.baselines.remove(&rule.id);
                                }
                                self.errors.insert(symbol, error);
                            }
                        }
                    }
                    for message in &notifications {
                        self.cfg.event(message.clone());
                    }
                    if !notifications.is_empty() && self.save() {
                        self.notify("股价到价", &notifications);
                    }
                    self.persist_cache();
                }
                Update::Weather(location, result) => {
                    self.weather_busy = false;
                    if self.cfg.weather_location.as_ref() != Some(&location) {
                        continue;
                    }
                    let now = Instant::now();
                    match result {
                        Ok(weather) => {
                            self.cache.weather = Some(weather);
                            self.weather_at = now + Duration::from_secs(30 * 60);
                            self.weather_issue = None;
                            self.weather_failures = 0;
                            self.dirty = true;
                            self.persist_cache();
                        }
                        Err(error) => {
                            self.weather_issue = Some(error);
                            self.weather_failures = (self.weather_failures + 1).min(6);
                            let seconds = if error == Failure::Limited {
                                30 * 60
                            } else {
                                (60u64 << (self.weather_failures - 1)).min(30 * 60)
                            };
                            self.weather_at = now + Duration::from_secs(seconds);
                        }
                    }
                }
            }
        }
    }
    fn notify(&self, title: &str, items: &[String]) {
        if items.is_empty() || self.cfg.quiet {
            return;
        }
        if let Some(tray) = &self.tray {
            let text = if items.len() == 1 {
                items[0].clone()
            } else {
                format!("有 {} 条更新。打开看板查看记录。", items.len())
            };
            tray.notify(title, &text);
        }
    }
    fn reminders(&mut self) {
        if self.preview {
            return;
        }
        let now = Local::now();
        let mut items = vec![];
        for reminder in &mut self.cfg.reminders {
            if let Some((day, due)) = reminder.due(now)
                && due <= now.to_utc()
                && (reminder.notified.is_none_or(|previous| previous < day)
                    || reminder.snooze.is_some())
            {
                reminder.notified = Some(day);
                reminder.snooze = None;
                reminder.snoozed_day = None;
                items.push(format!("提醒：{}", reminder.title));
            }
        }
        for message in &items {
            self.cfg.event(message.clone());
        }
        if !items.is_empty() && self.save() {
            self.notify("今日提醒", &items);
        }
    }
    fn idle_repaint_delay(&self, now: chrono::DateTime<Utc>, instant: Instant) -> Duration {
        // While pinned, keep the existing fullscreen-app check responsive.
        let ceiling = Duration::from_secs(if self.cfg.top { 5 } else { 20 });
        // New reminders and market-session boundaries use whole local minutes.
        let mut delay = ceiling.min(Duration::from_secs(60 - u64::from(now.second())));
        // A snooze retains its seconds and can fall between minute boundaries.
        if !self.preview {
            for snooze in self.cfg.reminders.iter().filter_map(|r| r.snooze) {
                delay = delay.min((snooze - now).to_std().unwrap_or_default());
            }

            if self.cfg.stock_on && !self.cfg.stocks.is_empty() && self.pending.is_empty() {
                delay = delay.min(self.quote_at.saturating_duration_since(instant));
            }
            if self.cfg.weather_location.is_some() && !self.weather_busy {
                delay = delay.min(self.weather_at.saturating_duration_since(instant));
            }
        }
        delay.max(Duration::from_secs(1))
    }
    fn set_hidden(&mut self, ctx: &egui::Context, hidden: bool) {
        if self.tray.is_none() {
            return;
        }
        self.hidden = hidden;
        ctx.send_viewport_cmd(egui::ViewportCommand::Visible(!hidden));
        if !hidden {
            self.window.on_show();
        }
    }
    fn drag_window(&mut self, ctx: &egui::Context, command: egui::ViewportCommand) {
        if self.window.drag(&mut self.cfg) {
            self.save();
        }
        ctx.send_viewport_cmd(command);
    }
    fn toggle_dock(&mut self) {
        self.window.toggle_dock(&mut self.cfg, &self.monitors);
        self.save();
    }
}
impl eframe::App for App {
    fn clear_color(&self, visuals: &egui::Visuals) -> [f32; 4] {
        visuals.panel_fill.to_normalized_gamma_f32()
    }
    fn update(&mut self, ctx: &egui::Context, frame: &mut eframe::Frame) {
        if !self.tray_attempted {
            self.tray_attempted = true;
            if !self.preview {
                self.tray = Tray::new(frame, ctx);
            }
        }
        if let Some(tray) = &self.tray {
            match tray.take() {
                Some(TrayAction::Toggle) => self.set_hidden(ctx, !self.hidden),
                Some(TrayAction::Exit) => ctx.send_viewport_cmd(egui::ViewportCommand::Close),
                None => (),
            }
        }
        if self.last_periodic.elapsed() >= Duration::from_secs(5) {
            self.last_periodic = Instant::now();
            let monitors = platform::monitor_list(ctx);
            if monitors != self.monitors {
                if self.cfg.floating {
                    self.window.recover_display(&monitors);
                }
                self.monitors = monitors;
            }
        }
        let second = Utc::now().timestamp();
        if self.last_reminder_check != Some(second) {
            self.last_reminder_check = Some(second);
            self.reminders();
        }
        let today = Local::now().date_naive();
        if today != self.last_today {
            if self.calendar_day == self.last_today {
                self.calendar_day = today;
                self.calendar_month = ui::month_start(today);
            }
            self.last_today = today;
        }
        self.drain();
        if self.updater.poll() {
            ctx.send_viewport_cmd(egui::ViewportCommand::Close);
        }
        self.schedule();
        if !self.hidden {
            ui::render(self, ctx);
            if self.window.sync(&mut self.cfg, &self.monitors, ctx, frame) {
                self.save();
            }
        }
        if let Some(deadline) = self.memo_save_at {
            if Instant::now() >= deadline && !self.save() {
                self.memo_save_at = Some(Instant::now() + Duration::from_secs(10));
            }
            if let Some(next) = self.memo_save_at {
                ctx.request_repaint_after(next.saturating_duration_since(Instant::now()));
            }
        }
        ctx.request_repaint_after(self.idle_repaint_delay(Utc::now(), Instant::now()));
    }
    fn on_exit(&mut self, _: Option<&eframe::glow::Context>) {
        if self.window.has_unsaved_bounds() || self.memo_save_at.is_some() {
            self.save();
        }
    }
}

fn main() -> eframe::Result {
    if updater::handle_worker() {
        return Ok(());
    }
    let preview = std::env::args().any(|arg| arg == "--preview");
    if !preview && !platform::single_instance() {
        return Ok(());
    }
    let update_notice = (!preview).then(updater::startup_notice).flatten();
    // Ring is the cross-build TLS provider. The system certificate verifier remains enabled.
    #[allow(deprecated)]
    let _ = rustls::crypto::ring::default_provider().install_default();
    let options = eframe::NativeOptions {
        viewport: egui::ViewportBuilder::default()
            .with_title("桌面信息流")
            .with_inner_size([348., 790.])
            .with_min_inner_size([window::MIN_WIDTH, window::MIN_HEIGHT])
            .with_decorations(false)
            .with_resizable(true)
            .with_active(preview),
        vsync: false,
        multisampling: 0,
        renderer: eframe::Renderer::Glow,
        persist_window: false,
        ..Default::default()
    };
    eframe::run_native(
        "桌面信息流",
        options,
        Box::new(move |cc| {
            let mut app = App::new(&cc.egui_ctx, preview);
            if let Some(notice) = update_notice {
                app.notice = Some(notice.into());
            }
            Ok(Box::new(app))
        }),
    )
}

#[cfg(test)]
mod timing_tests {
    use super::*;
    #[test]
    fn idle_timer_honors_pin_minute_snooze_and_data_deadlines() {
        let mut app = App::new(&egui::Context::default(), true);
        app.preview = false;
        app.cfg.top = false;
        app.cfg.stock_on = false;
        app.cfg.weather_location = None;
        let now = "2026-12-07T12:00:10Z".parse().unwrap();
        let instant = Instant::now();
        assert_eq!(app.idle_repaint_delay(now, instant).as_secs(), 20);
        app.cfg.top = true;
        assert_eq!(app.idle_repaint_delay(now, instant).as_secs(), 5);
        app.cfg.top = false;
        assert_eq!(
            app.idle_repaint_delay(now + TimeDelta::seconds(49), instant)
                .as_secs(),
            1
        );
        app.cfg.reminders[0].snooze = Some(now + TimeDelta::seconds(3));
        assert_eq!(app.idle_repaint_delay(now, instant).as_secs(), 3);
        app.cfg.stock_on = true;
        app.quote_at = instant + Duration::from_secs(2);
        assert_eq!(app.idle_repaint_delay(now, instant).as_secs(), 2);
    }
}
