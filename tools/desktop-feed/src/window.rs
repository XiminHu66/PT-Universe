use crate::{
    model::{Config, Edge},
    platform::{self, Monitor},
};
use eframe::egui::{self, ViewportCommand, viewport::WindowLevel};
use std::time::{Duration, Instant};

pub const MIN_WIDTH: f32 = 300.;
pub const MIN_HEIGHT: f32 = 320.;
pub const DOCK_MAX: f32 = 640.;
pub type Bounds = [i32; 4];

pub struct WindowState {
    bounds: Option<Bounds>,
    dock_target: Option<Bounds>,
    restore: bool,
    top: Option<bool>,
    save_at: Option<Instant>,
}

impl WindowState {
    pub fn new(restore: bool) -> Self {
        Self {
            bounds: None,
            dock_target: None,
            restore,
            top: None,
            save_at: None,
        }
    }

    pub fn drag(&mut self, cfg: &mut Config) -> bool {
        let changed = !cfg.floating;
        cfg.floating = true;
        cfg.floating_bounds = self.bounds.or(cfg.floating_bounds);
        self.dock_target = None;
        self.restore = false;
        changed
    }

    pub fn redock(&mut self, cfg: &mut Config) {
        cfg.floating = false;
        self.dock_target = None;
        self.restore = false;
    }

    pub fn toggle_dock(&mut self, cfg: &mut Config, monitors: &[Monitor]) {
        if cfg.floating {
            if let Some(bounds) = self.bounds {
                cfg.floating_bounds = Some(bounds);
                if let Some(monitor) = monitor_for(bounds, monitors) {
                    cfg.monitor = monitor.id.clone();
                    cfg.edge = closest_edge(bounds, monitor.work);
                }
            }
            self.redock(cfg);
        } else {
            cfg.floating = true;
            self.dock_target = None;
            self.restore = true;
        }
    }

    pub fn on_show(&mut self) {
        self.dock_target = None;
        self.top = None;
    }

    pub fn sync(
        &mut self,
        cfg: &mut Config,
        monitors: &[Monitor],
        ctx: &egui::Context,
        frame: &eframe::Frame,
    ) -> bool {
        let bounds = platform::bounds(frame, ctx);
        let live = bounds.and_then(|bounds| monitor_for(bounds, monitors));
        let configured = monitors.iter().find(|m| m.id == cfg.monitor);
        let fallback = monitors
            .iter()
            .find(|m| m.primary)
            .or_else(|| monitors.last());
        let dock_monitor = if cfg.monitor.is_empty() {
            monitors.last()
        } else {
            configured.or(fallback)
        };
        let active = if cfg.floating {
            live.or(dock_monitor)
        } else {
            dock_monitor
        };
        let top = cfg.top && active.is_none_or(|m| !platform::full_screen(frame, m));
        if self.top != Some(top) {
            ctx.send_viewport_cmd(ViewportCommand::WindowLevel(if top {
                WindowLevel::AlwaysOnTop
            } else {
                WindowLevel::Normal
            }));
            self.top = Some(top);
        }

        if cfg.floating {
            if self.restore {
                if let Some(active) = active {
                    let saved = cfg.floating_bounds.filter(|b| valid(*b));
                    let screen = saved
                        .and_then(|b| monitor_for(b, monitors))
                        .unwrap_or(active);
                    let desired = saved
                        .filter(|b| monitor_for(*b, monitors).is_some())
                        .unwrap_or_else(|| default_floating(screen));
                    let desired = fit(desired, screen);
                    if platform::place(frame, ctx, desired) {
                        cfg.floating_bounds = Some(desired);
                        self.bounds = Some(desired);
                        self.restore = false;
                        self.save_at = Some(Instant::now() + Duration::from_millis(350));
                        ctx.request_repaint_after(Duration::from_millis(350));
                    }
                }
            } else if let Some(bounds) = bounds {
                self.bounds = Some(bounds);
                if cfg.floating_bounds != Some(bounds) {
                    cfg.floating_bounds = Some(bounds);
                    self.save_at = Some(Instant::now() + Duration::from_millis(350));
                }
            }
        } else if let Some(monitor) = dock_monitor {
            let desired = docked(monitor, cfg.edge, cfg.width);
            if self.dock_target != Some(desired) && platform::place(frame, ctx, desired) {
                self.dock_target = Some(desired);
            }
            self.bounds = bounds;
        }

        if let Some(deadline) = self.save_at {
            let delay = deadline.saturating_duration_since(Instant::now());
            if delay.is_zero() || ctx.input(|i| i.viewport().close_requested()) {
                self.save_at = None;
                return true;
            }
            ctx.request_repaint_after(delay);
        }
        false
    }

    pub fn recover_display(&mut self, monitors: &[Monitor]) {
        if !monitors.is_empty()
            && self
                .bounds
                .is_some_and(|b| monitor_for(b, monitors).is_none())
        {
            self.restore = true;
        }
    }

    pub fn has_unsaved_bounds(&self) -> bool {
        self.save_at.is_some()
    }
}

fn valid([l, t, r, b]: Bounds) -> bool {
    r.checked_sub(l).is_some_and(|w| w > 0) && b.checked_sub(t).is_some_and(|h| h > 0)
}

fn monitor_for(bounds: Bounds, monitors: &[Monitor]) -> Option<&Monitor> {
    let [left, top, right, bottom] = bounds;
    monitors
        .iter()
        .filter_map(|m| {
            let [l, t, r, b] = m.work;
            let width = i64::from(right.min(r)) - i64::from(left.max(l));
            let height = i64::from(bottom.min(b)) - i64::from(top.max(t));
            // A window with only a sliver visible should be recovered onto a usable screen.
            (width >= 32 && height >= 32).then(|| (width * height, m))
        })
        .max_by_key(|(area, _)| *area)
        .map(|(_, m)| m)
}

fn closest_edge([left, _, right, _]: Bounds, [l, _, r, _]: Bounds) -> Edge {
    if i64::from(left) + i64::from(right) < i64::from(l) + i64::from(r) {
        Edge::Left
    } else {
        Edge::Right
    }
}

fn pixels(monitor: &Monitor, points: f32) -> i32 {
    (points * monitor.dpi as f32 / 96.).round() as i32
}

fn docked(monitor: &Monitor, edge: Edge, width: f32) -> Bounds {
    let [left, top, right, bottom] = monitor.work;
    let pad = pixels(monitor, 8.);
    let width = pixels(monitor, width).min(right - left - pad * 2);
    let x = match edge {
        Edge::Left => left + pad,
        Edge::Right => right - pad - width,
    };
    [x, top + pad, x + width, bottom - pad]
}

fn default_floating(monitor: &Monitor) -> Bounds {
    let [left, top, right, bottom] = monitor.work;
    let width = pixels(monitor, 420.);
    let height = pixels(monitor, 740.);
    let x = left + (right - left - width) / 2;
    let y = top + (bottom - top - height) / 2;
    [x, y, x + width, y + height]
}

fn fit([left, top, right, bottom]: Bounds, monitor: &Monitor) -> Bounds {
    let [l, t, r, b] = monitor.work;
    let width = (right - left).max(pixels(monitor, MIN_WIDTH)).min(r - l);
    let height = (bottom - top).max(pixels(monitor, MIN_HEIGHT)).min(b - t);
    let x = left.clamp(l, r - width);
    let y = top.clamp(t, b - height);
    [x, y, x + width, y + height]
}

#[cfg(test)]
mod tests {
    use super::*;

    fn monitor(id: &str, work: Bounds, dpi: u32) -> Monitor {
        Monitor {
            id: id.into(),
            primary: id == "primary",
            work,
            dpi,
        }
    }

    #[test]
    fn snap_selects_the_current_screen_and_nearest_edge_and_keeps_free_bounds() {
        let screens = [
            monitor("left", [-1920, 0, 0, 1040], 120),
            monitor("primary", [0, 0, 1920, 1040], 96),
        ];
        let mut state = WindowState::new(false);
        let original = [-1900, 70, -1320, 670];
        state.bounds = Some(original);
        let mut cfg = Config {
            floating: true,
            ..Config::default()
        };
        state.toggle_dock(&mut cfg, &screens);
        assert_eq!(cfg.monitor, "left");
        assert_eq!(cfg.edge, Edge::Left);
        assert!(!cfg.floating);
        assert_eq!(
            docked(&screens[0], cfg.edge, cfg.width),
            [-1910, 10, -1475, 1030]
        );
        state.toggle_dock(&mut cfg, &screens);
        assert!(cfg.floating && state.restore);
        assert_eq!(cfg.floating_bounds, Some(original));
    }

    #[test]
    fn resized_window_can_be_restored_after_work_area_changes() {
        let screen = monitor("primary", [0, 0, 1080, 720], 144);
        assert_eq!(fit([750, 400, 1330, 1100], &screen), [500, 20, 1080, 720]);
        assert!(monitor_for([-500, 10, 15, 610], &[screen]).is_none());
        assert!(!valid([i32::MIN, 0, i32::MAX, 400]));
    }
}
