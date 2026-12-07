use crate::{
    App,
    model::{
        Direction, Edge, Provider, Quote, Reminder, Repeat, Rule, clean_symbol, market_close,
        regular_session,
    },
    net, platform,
};
use chrono::{DateTime, Local, NaiveDate, NaiveTime, TimeDelta, Utc};
use eframe::egui::{self, Align, Color32, FontFamily, FontId, Layout, RichText, Stroke};
use std::{path::PathBuf, time::Instant};

#[path = "widgets.rs"]
mod widgets;
pub use widgets::{WeatherEditor, month_start};

const CANVAS: Color32 = Color32::from_rgb(245, 247, 251);
const WHITE: Color32 = Color32::WHITE;
const INK: Color32 = Color32::from_rgb(32, 37, 45);
const MUTED: Color32 = Color32::from_rgb(88, 101, 115);
const LINE: Color32 = Color32::from_rgb(226, 231, 239);
const BLUE: Color32 = Color32::from_rgb(53, 87, 184);
const GREEN: Color32 = Color32::from_rgb(34, 118, 78);
const RED: Color32 = Color32::from_rgb(185, 35, 53);
const AMBER: Color32 = Color32::from_rgb(138, 85, 0);

#[derive(Clone, Copy, Default, PartialEq)]
pub enum Page {
    #[default]
    Home,
    Settings,
    Sources,
    Tasks,
    EditTask,
    Quote,
    EditRule,
    Calendar,
    WeatherSettings,
    Updates,
}

#[derive(Default)]
pub struct TaskEditor {
    id: Option<u64>,
    title: String,
    day: String,
    time: String,
    repeat: Repeat,
    error: String,
    return_to: Option<Page>,
}
impl TaskEditor {
    fn new(existing: Option<&Reminder>) -> Self {
        if let Some(r) = existing {
            Self {
                id: Some(r.id),
                title: r.title.clone(),
                day: r.day.to_string(),
                time: r.time.format("%H:%M").to_string(),
                repeat: r.repeat,
                error: String::new(),
                return_to: None,
            }
        } else {
            let now = Local::now() + TimeDelta::minutes(15);
            Self {
                day: now.date_naive().to_string(),
                time: now.format("%H:%M").to_string(),
                ..Default::default()
            }
        }
    }
}
#[derive(Default)]
pub struct RuleEditor {
    id: Option<u64>,
    target: String,
    direction: Direction,
    repeat: bool,
    delayed: bool,
    error: String,
}
impl RuleEditor {
    fn new(existing: Option<&Rule>) -> Self {
        existing
            .map(|r| Self {
                id: Some(r.id),
                target: r.target.to_string(),
                direction: r.direction,
                repeat: r.repeat,
                delayed: r.allow_delayed,
                error: String::new(),
            })
            .unwrap_or_default()
    }
}
pub fn install_theme(ctx: &egui::Context) {
    let mut style = (*ctx.style()).clone();
    style.visuals = egui::Visuals::light();
    style.visuals.override_text_color = Some(INK);
    style.visuals.panel_fill = WHITE;
    style.visuals.window_fill = WHITE;
    style.visuals.selection.bg_fill = Color32::from_rgb(230, 237, 253);
    style.visuals.selection.stroke = Stroke::new(1_f32, BLUE);
    style.visuals.hyperlink_color = BLUE;
    style.visuals.widgets.inactive.bg_fill = CANVAS;
    style.visuals.widgets.inactive.weak_bg_fill = CANVAS;
    style.visuals.widgets.hovered.weak_bg_fill = Color32::from_rgb(234, 240, 251);
    style.visuals.widgets.active.weak_bg_fill = Color32::from_rgb(224, 233, 252);
    style.spacing.item_spacing = egui::vec2(7., 5.);
    style.spacing.button_padding = egui::vec2(7., 3.);
    style
        .text_styles
        .insert(egui::TextStyle::Body, FontId::proportional(13.5));
    style
        .text_styles
        .insert(egui::TextStyle::Button, FontId::proportional(13.));
    style
        .text_styles
        .insert(egui::TextStyle::Small, FontId::proportional(11.));
    ctx.set_style(style);
    let candidates: Vec<(PathBuf, u32)> = if cfg!(windows) {
        let root = std::env::var_os("WINDIR")
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from(r"C:\Windows"))
            .join("Fonts");
        ["msyh.ttc", "simsun.ttc", "msjh.ttc"]
            .iter()
            .map(|p| (root.join(p), 0))
            .collect()
    } else {
        vec![(
            PathBuf::from("/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"),
            2,
        )]
    };
    if let Some((data, index)) = candidates
        .into_iter()
        .find_map(|(p, index)| std::fs::read(p).ok().map(|data| (data, index)))
    {
        let mut defs = egui::FontDefinitions::default();
        let mut font = egui::FontData::from_owned(data);
        font.index = index;
        defs.font_data.insert("local-cjk".into(), font.into());
        for family in [FontFamily::Proportional, FontFamily::Monospace] {
            defs.families
                .entry(family)
                .or_default()
                .push("local-cjk".into());
        }
        ctx.set_fonts(defs);
    }
}
fn text(s: impl Into<String>, size: f32, color: Color32) -> RichText {
    RichText::new(s).size(size).color(color)
}
fn section(ui: &mut egui::Ui, title: &str, right: impl FnOnce(&mut egui::Ui)) {
    ui.horizontal(|ui| {
        ui.label(text(title, 15., INK).strong());
        ui.with_layout(Layout::right_to_left(Align::Center), right);
    });
}
fn line(ui: &mut egui::Ui) {
    let (r, _) = ui.allocate_exact_size(egui::vec2(ui.available_width(), 1.), egui::Sense::hover());
    ui.painter()
        .hline(r.x_range(), r.top(), Stroke::new(1_f32, LINE));
}
fn action(ui: &mut egui::Ui, caption: &str) -> egui::Response {
    ui.add(egui::Button::new(text(caption, 12., BLUE)).frame(false))
}
fn open_link(app: &mut App, link: &str) {
    if let Some(url) = net::public_url(link) {
        if webbrowser::open(url.as_str()).is_err() {
            app.notice = Some("无法打开默认浏览器".into());
        }
    } else {
        app.notice = Some("链接无法安全打开".into());
    }
}

pub fn render(app: &mut App, ctx: &egui::Context) {
    egui::TopBottomPanel::top("toolbar")
        .exact_height(42.)
        .frame(
            egui::Frame::new()
                .fill(CANVAS)
                .inner_margin(egui::Margin::symmetric(11, 6)),
        )
        .show(ctx, |ui| {
            ui.horizontal_centered(|ui| {
                if app.page != Page::Home {
                    if action(ui, "返回").clicked() {
                        app.page = match app.page {
                            Page::EditTask => app.task.return_to.unwrap_or(Page::Tasks),
                            Page::EditRule => Page::Quote,
                            _ => Page::Home,
                        };
                    }
                } else {
                    let title = ui.add(
                        egui::Label::new(text("信息流", 17., INK).strong())
                            .sense(egui::Sense::drag()),
                    );
                    if title.drag_started() {
                        app.free_position = true;
                        ctx.send_viewport_cmd(egui::ViewportCommand::StartDrag);
                    }
                    if app.preview {
                        ui.label(text("演示数据", 11., AMBER));
                    }
                }
                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    if ui.small_button("×").on_hover_text("完全退出").clicked() {
                        ctx.send_viewport_cmd(egui::ViewportCommand::Close);
                    }
                    if app.tray.is_some()
                        && ui.small_button("−").on_hover_text("收起到托盘").clicked()
                    {
                        app.set_hidden(ctx, true);
                    }
                    ui.menu_button("菜单", |ui| {
                        for (name, page) in [
                            ("窗口与数据设置", Page::Settings),
                            ("数据来源与记录", Page::Sources),
                            ("全部提醒", Page::Tasks),
                            ("本地日历", Page::Calendar),
                            ("天气设置", Page::WeatherSettings),
                            ("检查更新", Page::Updates),
                        ] {
                            if ui.button(name).clicked() {
                                app.page = page;
                                ui.close();
                            }
                        }
                        if ui.button("重新贴边").clicked() {
                            app.free_position = false;
                            app.dock_state = None;
                            ui.close();
                        }
                        if ui.button("完全退出").clicked() {
                            ctx.send_viewport_cmd(egui::ViewportCommand::Close);
                            ui.close();
                        }
                    });
                    if action(ui, "刷新")
                        .on_hover_text("启动符合刷新间隔的请求")
                        .clicked()
                    {
                        app.refresh_weather();
                        if app.cfg.provider == Provider::Desk
                            && app.pending.is_empty()
                            && app.errors.values().all(|e| *e != net::Failure::Limited)
                            && app
                                .cache
                                .quotes
                                .values()
                                .filter(|q| q.provider == Provider::Desk)
                                .map(|q| q.received)
                                .max()
                                .is_none_or(|t| Utc::now() - t >= TimeDelta::minutes(2))
                        {
                            app.quote_at = Instant::now();
                        }
                    }
                });
            });
        });
    egui::TopBottomPanel::bottom("status")
        .exact_height(25.)
        .frame(
            egui::Frame::new()
                .fill(CANVAS)
                .inner_margin(egui::Margin::symmetric(11, 2)),
        )
        .show(ctx, |ui| {
            ui.horizontal(|ui| {
                let err = app.errors.len() + usize::from(app.weather_issue.is_some());
                let busy = !app.pending.is_empty() || app.weather_busy;
                let latest = app
                    .cache
                    .quotes
                    .values()
                    .map(|q| q.received)
                    .chain(app.weather_snapshot().map(|w| w.updated))
                    .max();
                let label = if app.preview {
                    "演示模式".into()
                } else if err > 0 {
                    format!("{err} 项异常 · 已保留可用快照")
                } else if busy {
                    "正在读取数据".into()
                } else if let Some(time) = latest {
                    format!("最近读取 {}", local_stamp(Some(time)))
                } else {
                    "等待数据".into()
                };
                let color = if err > 0 || app.preview { AMBER } else { MUTED };
                ui.label(text(label, 11., color));
                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                    if action(ui, "状态").clicked() {
                        app.page = Page::Sources;
                    }
                });
            });
        });
    egui::CentralPanel::default()
        .frame(
            egui::Frame::new()
                .fill(WHITE)
                .inner_margin(egui::Margin::symmetric(12, 7)),
        )
        .show(ctx, |ui| {
            if let Some(notice) = app.notice.clone() {
                ui.horizontal_wrapped(|ui| {
                    ui.label(text(notice, 11., AMBER));
                    if action(ui, "关闭").clicked() {
                        app.notice = None;
                    }
                });
            }
            if app.page == Page::Home {
                home(app, ui);
            } else {
                egui::ScrollArea::vertical()
                    .id_salt("detail")
                    .auto_shrink([false, false])
                    .show(ui, |ui| match app.page {
                        Page::Settings => settings(app, ui),
                        Page::Sources => sources(app, ui),
                        Page::Tasks => tasks(app, ui, false, usize::MAX),
                        Page::EditTask => task_editor(app, ui),
                        Page::Quote => quote_details(app, ui),
                        Page::EditRule => rule_editor(app, ui),
                        Page::Calendar => widgets::calendar(app, ui, true),
                        Page::WeatherSettings => widgets::weather_settings(app, ui),
                        Page::Updates => update_page(app, ui),
                        Page::Home => {}
                    });
            }
        });
}
fn update_page(app: &mut App, ui: &mut egui::Ui) {
    use crate::updater::{REPOSITORY_RELEASES, State, VERSION};
    ui.heading("客户端更新");
    ui.label(text(format!("当前版本 v{VERSION}"), 13., INK));
    ui.label(text(
        "更新来自 PT Universe Releases。下载完成后会校验并重启。",
        12.,
        MUTED,
    ));
    ui.add_space(6.);
    let mut selected = None;
    let busy = match &app.updater.state {
        State::Idle => false,
        State::Checking => {
            ui.spinner();
            ui.label("正在检查版本…");
            true
        }
        State::NoRelease => {
            ui.label("PT Universe 尚无可用的正式发布。");
            false
        }
        State::Current => {
            ui.label("已是最新正式版本。");
            false
        }
        State::Available(release) => {
            ui.label(text(format!("发现新版 {}", release.tag), 14., BLUE).strong());
            if ui
                .add_enabled(
                    cfg!(windows) && !app.preview,
                    egui::Button::new("更新并重启"),
                )
                .clicked()
            {
                selected = Some(release.clone());
            }
            false
        }
        State::Downloading => {
            ui.spinner();
            ui.label("正在下载并校验，请保持应用开启…");
            true
        }
        State::Restarting => {
            ui.spinner();
            ui.label("校验通过，正在重启…");
            true
        }
        State::Failed(message) => {
            ui.label(text(*message, 12., AMBER));
            false
        }
    };
    if let Some(release) = selected {
        app.updater.install(ui.ctx(), release);
    } else if ui
        .add_enabled(!busy && !app.preview, egui::Button::new("检查更新"))
        .clicked()
    {
        app.updater.check(ui.ctx());
    }
    if action(ui, "查看 PT Universe Releases").clicked() {
        open_link(app, REPOSITORY_RELEASES);
    }
}

fn home(app: &mut App, ui: &mut egui::Ui) {
    let available = ui.available_height();
    let short = available < 610.;
    let compact = app.cfg.compact;
    let contents = |app: &mut App, ui: &mut egui::Ui| {
        egui::Frame::new()
            .fill(Color32::from_rgb(241, 246, 255))
            .stroke(Stroke::new(1_f32, Color32::from_rgb(218, 229, 251)))
            .corner_radius(8)
            .inner_margin(egui::Margin::symmetric(8, 5))
            .show(ui, |ui| {
                ui.set_min_width(ui.available_width());
                tasks(app, ui, true, if short { 2 } else { 3 });
            });
        ui.add_space(5.);
        stocks(app, ui);
        if compact {
            return;
        }
        line(ui);
        widgets::weather(app, ui);
        line(ui);
        widgets::calendar(app, ui, false);
    };
    if (!compact && available < 710.) || available < 385. {
        egui::ScrollArea::vertical()
            .id_salt("dashboards")
            .auto_shrink([false, false])
            .show(ui, |ui| contents(app, ui));
    } else {
        contents(app, ui);
    }
}
fn stocks(app: &mut App, ui: &mut egui::Ui) {
    let now = Utc::now();
    let eastern = now.with_timezone(&chrono_tz::America::New_York);
    let open = regular_session(now);
    let label = if app.preview {
        "行情样例"
    } else if open {
        "常规盘"
    } else {
        "常规盘外"
    };
    section(ui, "自选行情", |ui| {
        if action(ui, "编辑").clicked() {
            app.page = Page::Settings;
        }
        ui.label(text(label, 11., MUTED));
    });
    let label = if !app.cfg.stock_on {
        "已暂停行情"
    } else if app.cfg.provider == Provider::Twelve && app.key.is_empty() {
        "Twelve Data · 等待密钥"
    } else {
        app.cfg.provider.label()
    };
    ui.horizontal(|ui| {
        ui.label(text(label, 11., MUTED));
        if open
            && !app.preview
            && app.cfg.stock_on
            && let Some((young, old)) = quote_range(app, now)
        {
            let age = if young == old {
                format!("样本 {old} 分钟前")
            } else {
                format!("样本 {young}–{old} 分钟前")
            };
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                ui.label(text(age, 10., if old >= 15 { AMBER } else { MUTED }))
                    .on_hover_text("当前自选报价时间距现在的范围");
            });
        }
    });
    if app.cfg.stocks.is_empty() {
        ui.label(text("在设置中添加自选代码", 12., MUTED));
        return;
    }
    ui.scope(|ui| {
        ui.spacing_mut().item_spacing.y = 0.;
        let width = ui.available_width();
        let (header, header_response) =
            ui.allocate_exact_size(egui::vec2(width, 23.), egui::Sense::hover());
        header_response.on_hover_text("美股常规盘开盘价 / 最新报价 / 相对上一交易日收盘的涨跌幅");
        let header_painter = ui.painter();
        header_painter.rect_filled(header, 3., Color32::from_rgb(229, 236, 248));
        for (col, title) in ["代码", "开盘价", "现价", "涨跌幅"].into_iter().enumerate() {
            let cell = quote_column(header, col);
            paint_quote_cell(
                header_painter,
                cell,
                col == 0,
                title,
                FontId::proportional(11.),
                MUTED,
            );
        }

        for (index, symbol) in app.cfg.stocks.iter().enumerate() {
            let quote = app.cache.quotes.get(symbol);
            let (row, response) =
                ui.allocate_exact_size(egui::vec2(width, 23.), egui::Sense::click());
            let dated = quote.and_then(|q| q.stamp);
            let stale = quote.is_some_and(|q| {
                !app.preview
                    && (q.provider != app.cfg.provider
                        || app.errors.contains_key(symbol)
                        || q.stamp.is_none()
                        || (open && q.stamp.is_some_and(|t| (now - t).num_minutes() > 22))
                        || (!open
                            && market_close(eastern.date_naive())
                                .is_some_and(|end| eastern.time() > end)
                            && q.stamp.is_some_and(|t| {
                                t.with_timezone(&chrono_tz::America::New_York).date_naive()
                                    != eastern.date_naive()
                            })))
            });
            let opening = quote_money(quote.and_then(|q| q.session_open));
            let price = quote_money(quote.map(|q| q.price));
            let change = quote.and_then(Quote::change);
            let change_text = change
                .map(|v| format!("{v:+.2}%"))
                .unwrap_or_else(|| "—".into());
            let color = match change {
                Some(v) if !stale && v > 0. => {
                    if app.cfg.red_up {
                        RED
                    } else {
                        GREEN
                    }
                }
                Some(v) if !stale && v < 0. => {
                    if app.cfg.red_up {
                        GREEN
                    } else {
                        RED
                    }
                }
                _ => MUTED,
            };
            let fill = if response.hovered() {
                Color32::from_rgb(234, 241, 253)
            } else if index % 2 == 0 {
                WHITE
            } else {
                Color32::from_rgb(246, 248, 252)
            };
            let painter = ui.painter();
            painter.rect_filled(row, 0., fill);
            painter.hline(row.x_range(), row.bottom(), Stroke::new(1_f32, LINE));
            if response.has_focus() {
                painter.rect_stroke(row, 3., Stroke::new(1_f32, BLUE), egui::StrokeKind::Inside);
            }
            for col in 1..4 {
                let x = quote_column(row, col).left();
                painter.vline(x, row.y_range(), Stroke::new(1_f32, LINE));
            }
            let symbol_label = if stale {
                format!("{symbol} · 旧")
            } else {
                symbol.clone()
            };
            paint_quote_cell(
                painter,
                quote_column(row, 0),
                true,
                &symbol_label,
                FontId::proportional(12.5),
                INK,
            );
            paint_quote_cell(
                painter,
                quote_column(row, 1),
                false,
                &opening,
                FontId::monospace(12.),
                MUTED,
            );
            paint_quote_cell(
                painter,
                quote_column(row, 2),
                false,
                &price,
                FontId::monospace(13.),
                if stale { AMBER } else { INK },
            );
            paint_quote_cell(
                painter,
                quote_column(row, 3),
                false,
                &change_text,
                FontId::monospace(12.5),
                color,
            );

            let status = app
                .errors
                .get(symbol)
                .map(|e| e.label())
                .unwrap_or(if stale { "旧报价" } else { "报价时间" });
            let information =
                format!("{symbol} · 开盘 {opening} · 现价 {price} · 涨跌幅 {change_text}");
            response.widget_info(|| {
                egui::WidgetInfo::labeled(egui::WidgetType::Button, true, &information)
            });
            if response
                .on_hover_text(format!("{information}\n{status} {}", local_stamp(dated)))
                .clicked()
            {
                app.quote_selected = Some(symbol.clone());
                app.page = Page::Quote;
            }
        }
    });
}

fn quote_column(row: egui::Rect, col: usize) -> egui::Rect {
    let stops = [0., 0.22, 0.48, 0.75, 1.];
    let x = |part| row.left() + row.width() * part;
    egui::Rect::from_x_y_ranges(x(stops[col])..=x(stops[col + 1]), row.y_range())
}

fn paint_quote_cell(
    painter: &egui::Painter,
    cell: egui::Rect,
    left: bool,
    value: &str,
    mut font: FontId,
    color: Color32,
) {
    let clip = cell.shrink2(egui::vec2(6., 0.));
    let painter = painter.with_clip_rect(clip);
    let mut galley = painter.layout_no_wrap(value.to_owned(), font.clone(), color);
    let text_width = (clip.width() - 4.).max(1.);
    if galley.size().x > text_width {
        font.size = (font.size * text_width / galley.size().x).max(9.);
        galley = painter.layout_no_wrap(value.to_owned(), font, color);
    }
    let x = if left {
        clip.left() + 2.
    } else {
        clip.right() - galley.size().x - 2.
    };
    let top = clip.center().y - galley.size().y / 2.;
    painter.galley(egui::pos2(x, top), galley, color);
}

fn quote_money(amount: Option<f64>) -> String {
    amount
        .map(|price| format!("${price:.2}"))
        .unwrap_or_else(|| "—".into())
}

fn tasks(app: &mut App, ui: &mut egui::Ui, compact: bool, count: usize) {
    let now = Local::now();
    let due_count = app
        .cfg
        .reminders
        .iter()
        .filter(|r| r.due(now).is_some_and(|(_, due)| due <= now.to_utc()))
        .count();
    section(
        ui,
        if compact {
            "今日提醒"
        } else {
            "全部提醒"
        },
        |ui| {
            if action(ui, "＋ 添加").clicked() {
                app.task = TaskEditor::new(None);
                app.page = Page::EditTask;
            }
            if compact && action(ui, "全部").clicked() {
                app.page = Page::Tasks;
            }
            if compact && due_count > 0 {
                ui.label(text(format!("{due_count} 项到时"), 11., AMBER).strong());
            }
        },
    );
    let mut entries: Vec<_> = app
        .cfg
        .reminders
        .iter()
        .filter_map(|r| r.due(now).map(|(day, due)| (r, day, due)))
        .collect();
    entries.retain(|(_, _, due)| {
        !compact || due.with_timezone(&Local).date_naive() <= now.date_naive()
    });
    entries.sort_by_key(|(_, _, due)| *due);
    let shown: Vec<_> = entries
        .iter()
        .take(count)
        .map(|(r, day, t)| ((*r).clone(), *day, *t))
        .collect();
    if shown.is_empty() {
        ui.label(text(
            if compact {
                "今天没有待办"
            } else {
                "没有待处理提醒"
            },
            12.,
            MUTED,
        ));
    }
    for (reminder, day, due) in shown {
        let local = due.with_timezone(&Local);
        ui.horizontal(|ui| {
            if ui.small_button("✓").on_hover_text("完成").clicked() {
                if let Some(r) = app.cfg.reminders.iter_mut().find(|r| r.id == reminder.id) {
                    r.complete(day);
                }
                app.save();
            }
            ui.label(text(
                if compact {
                    local.format("%H:%M").to_string()
                } else {
                    local.format("%m-%d %H:%M").to_string()
                },
                11.,
                if due < now.to_utc() && !app.preview {
                    AMBER
                } else {
                    MUTED
                },
            ));
            let space = (ui.available_width() - 43.).max(45.);
            if ui
                .add_sized(
                    [space, 19.],
                    egui::Label::new(text(reminder.title.clone(), 13., INK))
                        .sense(egui::Sense::click())
                        .halign(Align::Min)
                        .truncate(),
                )
                .on_hover_text(&reminder.title)
                .clicked()
            {
                app.task = TaskEditor::new(Some(&reminder));
                app.page = Page::EditTask;
            }
            if action(ui, "延后").on_hover_text("延后 10 分钟").clicked() {
                if let Some(r) = app.cfg.reminders.iter_mut().find(|r| r.id == reminder.id) {
                    r.snooze = Some(now.to_utc() + TimeDelta::minutes(10));
                    r.snoozed_day = Some(day);
                }
                app.save();
            }
        });
    }
    if !compact {
        let completed: Vec<_> = app
            .cfg
            .reminders
            .iter()
            .filter(|r| r.repeat == Repeat::Once && r.done_until.is_some())
            .cloned()
            .collect();
        if !completed.is_empty() {
            ui.collapsing("已完成", |ui| {
                for r in completed {
                    if action(ui, &r.title).clicked() {
                        app.task = TaskEditor::new(Some(&r));
                        app.page = Page::EditTask;
                    }
                }
            });
        }
    }
}
fn quote_range(app: &App, now: DateTime<Utc>) -> Option<(i64, i64)> {
    let mut minutes = app
        .cfg
        .stocks
        .iter()
        .filter_map(|symbol| app.cache.quotes.get(symbol))
        .filter(|quote| quote.provider == app.cfg.provider)
        .filter_map(|quote| quote.stamp)
        .map(|stamp| (now - stamp).num_minutes().max(0));
    let first = minutes.next()?;
    Some(minutes.fold((first, first), |(lo, hi), n| (lo.min(n), hi.max(n))))
}
fn quote_age(timestamp: DateTime<Utc>) -> String {
    let seconds = (Utc::now() - timestamp).num_seconds().max(0);
    match seconds {
        0..=59 => format!("{seconds} 秒前"),
        60..=3599 => format!("{} 分钟前", seconds / 60),
        3600..=86_399 => format!("{} 小时 {} 分钟前", seconds / 3600, (seconds % 3600) / 60),
        _ => format!("{} 天前", seconds / 86_400),
    }
}
fn local_stamp(stamp: Option<DateTime<Utc>>) -> String {
    stamp
        .map(|t| t.with_timezone(&Local).format("%m-%d %H:%M").to_string())
        .unwrap_or("—".into())
}
fn settings(app: &mut App, ui: &mut egui::Ui) {
    ui.heading("窗口与数据");
    ui.add_space(5.);
    let mut changed = false;
    ui.horizontal(|ui| {
        ui.label("贴边");
        for (edge, label) in [(Edge::Left, "左侧"), (Edge::Right, "右侧")] {
            if ui
                .selectable_value(&mut app.cfg.edge, edge, label)
                .changed()
            {
                app.free_position = false;
                changed = true;
            }
        }
    });
    if !app.monitors.is_empty() {
        let before = app.cfg.monitor.clone();
        let mut value = before.clone();
        let current = app
            .monitors
            .iter()
            .position(|m| m.id == value)
            .map(|i| format!("显示器 {}", i + 1))
            .unwrap_or_else(|| {
                if value.is_empty() {
                    "自动选择最右侧".into()
                } else {
                    "已保存屏幕未连接".into()
                }
            });
        egui::ComboBox::from_label("显示器")
            .selected_text(current)
            .show_ui(ui, |ui| {
                ui.selectable_value(&mut value, String::new(), "自动选择最右侧");
                for (i, m) in app.monitors.iter().enumerate() {
                    ui.selectable_value(
                        &mut value,
                        m.id.clone(),
                        format!("显示器 {}{}", i + 1, if m.primary { " · 主屏" } else { "" }),
                    );
                }
            });
        if value != before {
            app.cfg.monitor = value;
            app.free_position = false;
            changed = true;
        }
    }
    let width = ui.add(
        egui::Slider::new(&mut app.cfg.width, 300.0..=440.0)
            .step_by(1.)
            .text("宽度"),
    );
    if width.changed() || width.drag_stopped() {
        app.free_position = false;
        app.dock_state = None;
        changed |= !width.dragged() || width.drag_stopped();
    }
    changed |= ui.checkbox(&mut app.cfg.top, "窗口置顶").changed();
    changed |= ui
        .checkbox(&mut app.cfg.compact, "核心视图（提醒与行情）")
        .changed();
    changed |= ui
        .checkbox(&mut app.cfg.quiet, "静音（记录仍保存）")
        .changed();
    changed |= ui.checkbox(&mut app.cfg.red_up, "红涨绿跌").changed();
    if cfg!(windows) && !app.preview {
        let mut on = app.cfg.auto_start;
        if ui.checkbox(&mut on, "登录 Windows 后自动启动").changed() {
            match platform::set_autostart(on) {
                Ok(()) => {
                    app.cfg.auto_start = on;
                    changed = true;
                }
                Err(_) => app.notice = Some("无法修改当前用户的启动设置".into()),
            }
        }
    }
    ui.add_space(7.);
    line(ui);
    ui.heading("行情");
    if ui.checkbox(&mut app.cfg.stock_on, "启用行情").changed() {
        changed = true;
        app.quote_at = Instant::now();
        app.baselines.clear();
    }
    let previous = app.cfg.provider;
    egui::ComboBox::from_label("来源")
        .selected_text(app.cfg.provider.label())
        .show_ui(ui, |ui| {
            ui.selectable_value(&mut app.cfg.provider, Provider::Desk, "投资工作台 · 延迟");
            ui.selectable_value(&mut app.cfg.provider, Provider::Twelve, "Twelve Data");
        });
    if previous != app.cfg.provider {
        app.baselines.clear();
        app.errors.clear();
        app.quote_at = Instant::now();
        app.next_batch = 0;
        changed = true;
    }
    let interval =
        ui.add(egui::Slider::new(&mut app.cfg.quote_minutes, 6..=30).text("盘中间隔（分钟）"));
    changed |= interval.drag_stopped() || (interval.changed() && !interval.dragged());
    if app.cfg.provider == Provider::Twelve {
        ui.label(text(
            if app.key.is_empty() {
                "在这里保存独立的 Twelve Data 密钥"
            } else {
                "此 Windows 用户已保存密钥"
            },
            11.,
            MUTED,
        ));
        ui.add(
            egui::TextEdit::singleline(&mut app.key_input)
                .password(true)
                .char_limit(160)
                .hint_text("行情 API 密钥"),
        );
        ui.horizontal(|ui| {
            if ui.button("保存密钥").clicked() && !app.key_input.trim().is_empty() {
                let key = app.key_input.trim().to_owned();
                if app
                    .storage
                    .as_ref()
                    .is_some_and(|s| s.save_key(&key).is_ok())
                {
                    app.key = key;
                    app.key_input.clear();
                    app.quote_at = Instant::now();
                } else {
                    app.notice = Some("无法保存密钥，需要 Windows DPAPI".into());
                }
            }
            if !app.key.is_empty()
                && action(ui, "删除密钥").clicked()
                && app.storage.as_ref().is_some_and(|s| s.save_key("").is_ok())
            {
                app.key.clear();
                app.baselines.clear();
            }
        });
    }
    let mut move_symbol = None;
    let mut remove_symbol = None;
    for (index, symbol) in app.cfg.stocks.iter().enumerate() {
        ui.horizontal(|ui| {
            ui.label(text(symbol, 13., INK).monospace());
            ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                if action(ui, "移除").clicked() {
                    remove_symbol = Some(index);
                }
                if index + 1 < app.cfg.stocks.len() && action(ui, "下移").clicked() {
                    move_symbol = Some((index, index + 1));
                }
                if index > 0 && action(ui, "上移").clicked() {
                    move_symbol = Some((index, index - 1));
                }
            });
        });
    }
    if let Some(index) = remove_symbol {
        let symbol = app.cfg.stocks.remove(index);
        app.cache.quotes.remove(&symbol);
        app.errors.remove(&symbol);
        for rule in app.cfg.rules.iter_mut().filter(|r| r.symbol == symbol) {
            rule.on = false;
            app.baselines.remove(&rule.id);
        }
        app.dirty = true;
        app.persist_cache();
        changed = true;
    }
    if let Some((from, to)) = move_symbol {
        app.cfg.stocks.swap(from, to);
        changed = true;
    }
    if app.cfg.stocks.len() < 10 {
        ui.horizontal(|ui| {
            let response = ui.add(
                egui::TextEdit::singleline(&mut app.stock_input)
                    .desired_width(140.)
                    .char_limit(12)
                    .hint_text("代码，例如 AAPL"),
            );
            if ui.button("加入自选").clicked()
                || (response.lost_focus() && ui.input(|i| i.key_pressed(egui::Key::Enter)))
            {
                if let Some(symbol) = clean_symbol(&app.stock_input) {
                    if app.cfg.stocks.contains(&symbol) {
                        app.notice = Some("该代码已在自选".into());
                    } else {
                        app.cfg.stocks.push(symbol);
                        app.stock_input.clear();
                        app.quote_at = Instant::now();
                        changed = true;
                    }
                } else {
                    app.notice = Some("请输入有效股票代码".into());
                }
            }
        });
    }
    ui.add_space(7.);
    line(ui);
    if action(ui, "天气设置").clicked() {
        app.page = Page::WeatherSettings;
    }
    if changed {
        app.save();
    }
}
fn task_editor(app: &mut App, ui: &mut egui::Ui) {
    ui.heading(if app.task.id.is_some() {
        "编辑提醒"
    } else {
        "添加提醒"
    });
    ui.label("事项");
    ui.add(
        egui::TextEdit::singleline(&mut app.task.title)
            .char_limit(90)
            .hint_text("例如：看持仓简报"),
    );
    ui.label("本地日期与时间");
    ui.horizontal(|ui| {
        ui.add(
            egui::TextEdit::singleline(&mut app.task.day)
                .desired_width(112.)
                .char_limit(10)
                .hint_text("YYYY-MM-DD"),
        );
        ui.add(
            egui::TextEdit::singleline(&mut app.task.time)
                .desired_width(78.)
                .char_limit(5)
                .hint_text("HH:MM"),
        );
    });
    egui::ComboBox::from_label("重复")
        .selected_text(app.task.repeat.label())
        .show_ui(ui, |ui| {
            for repeat in Repeat::ALL {
                ui.selectable_value(&mut app.task.repeat, repeat, repeat.label());
            }
        });
    ui.horizontal(|ui| {
        if ui.button("保存提醒").clicked() {
            let title = app.task.title.trim().to_owned();
            let day = NaiveDate::parse_from_str(app.task.day.trim(), "%Y-%m-%d").ok();
            let time = NaiveTime::parse_from_str(app.task.time.trim(), "%H:%M").ok();
            match (day, time) {
                (Some(day), Some(time)) if !title.is_empty() => {
                    if app.task.id.is_none() && app.cfg.reminders.len() >= 200 {
                        app.task.error = "已达 200 条，请清理已完成项目".into();
                        return;
                    }
                    let id = app.task.id.unwrap_or_else(|| app.next_id());
                    let entry = Reminder {
                        id,
                        title,
                        day,
                        time,
                        repeat: app.task.repeat,
                        done_until: None,
                        notified: None,
                        snooze: None,
                        snoozed_day: None,
                    };
                    if let Some(item) = app.cfg.reminders.iter_mut().find(|r| r.id == id) {
                        let unchanged = item.day == entry.day
                            && item.time == entry.time
                            && item.repeat == entry.repeat;
                        if unchanged {
                            item.title = entry.title;
                        } else {
                            *item = entry;
                        }
                    } else {
                        app.cfg.reminders.push(entry);
                    }
                    if app.save() {
                        app.page = app.task.return_to.unwrap_or(Page::Tasks);
                        app.reminders();
                    }
                }
                _ => app.task.error = "请填写事项及有效日期、时间".into(),
            }
        }
        if let Some(id) = app.task.id
            && action(ui, "删除").clicked()
        {
            app.cfg.reminders.retain(|r| r.id != id);
            app.save();
            app.page = app.task.return_to.unwrap_or(Page::Tasks);
        }
    });
    if !app.task.error.is_empty() {
        ui.label(text(&app.task.error, 12., AMBER));
    }
}
fn quote_details(app: &mut App, ui: &mut egui::Ui) {
    let Some(symbol) = app.quote_selected.clone() else {
        app.page = Page::Home;
        return;
    };
    ui.heading(&symbol);
    if let Some(q) = app.cache.quotes.get(&symbol) {
        ui.label(
            text(format!("${:.2}", q.price), 25., INK)
                .monospace()
                .strong(),
        );
        ui.label(text(q.provider.label(), 12., MUTED));
        ui.label(text(
            format!("报价时间  {}", local_stamp(q.stamp)),
            12.,
            MUTED,
        ));
        if let Some(stamp) = q.stamp {
            ui.label(text(format!("报价距今  {}", quote_age(stamp)), 12., INK));
        }
        if let Some(checked) = q.source_checked {
            ui.label(text(
                format!("中转取数  {}", local_stamp(Some(checked))),
                12.,
                MUTED,
            ));
        }
        ui.label(text(
            format!("桌面读取  {}", local_stamp(Some(q.received))),
            12.,
            MUTED,
        ));
        ui.label(text(
            format!("开盘价  {}（报价所属交易日）", quote_money(q.session_open)),
            12.,
            MUTED,
        ));
        ui.label(text(
            format!("昨收  {}", quote_money(q.previous)),
            12.,
            MUTED,
        ));
        let change = q
            .change()
            .map(|v| format!("{v:+.2}%"))
            .unwrap_or_else(|| "—".into());
        ui.label(text(format!("涨跌幅  {change}（相对昨收）"), 12., MUTED));
    } else {
        ui.label(text("尚无可用报价", 12., MUTED));
    }
    if let Some(error) = app.errors.get(&symbol) {
        ui.label(text(error.label(), 12., AMBER));
    }
    if action(ui, "打开投资工作台").clicked() {
        open_link(
            app,
            "https://ximinhu66.github.io/PT-Universe/apps/investment-desk/",
        );
    }
    ui.add_space(6.);
    line(ui);
    section(ui, "到价提醒", |ui| {
        if action(ui, "＋ 添加").clicked() {
            app.rule = RuleEditor::new(None);
            app.page = Page::EditRule;
        }
    });
    let mut edit = None;
    let mut changed = false;
    for rule in app.cfg.rules.iter_mut().filter(|r| r.symbol == symbol) {
        ui.horizontal(|ui| {
            if ui
                .checkbox(
                    &mut rule.on,
                    format!("{} ${:.2}", rule.direction.label(), rule.target),
                )
                .changed()
            {
                app.baselines.remove(&rule.id);
                changed = true;
            }
            if rule.repeat {
                ui.label(text("重复", 11., MUTED));
            }
            if action(ui, "编辑").clicked() {
                edit = Some(rule.clone());
            }
        });
    }
    if let Some(rule) = edit {
        app.rule = RuleEditor::new(Some(&rule));
        app.page = Page::EditRule;
    }
    if changed {
        app.save();
    }
    ui.label(text(
        format!(
            "当前每 {} 分钟采样，短暂触价可能漏掉。",
            app.cfg.quote_minutes
        ),
        11.,
        MUTED,
    ));
}
fn rule_editor(app: &mut App, ui: &mut egui::Ui) {
    let Some(symbol) = app.quote_selected.clone() else {
        app.page = Page::Home;
        return;
    };
    ui.heading(format!("{symbol} 到价提醒"));
    ui.horizontal(|ui| {
        for d in [Direction::Above, Direction::Below] {
            ui.selectable_value(&mut app.rule.direction, d, d.label());
        }
    });
    ui.add(
        egui::TextEdit::singleline(&mut app.rule.target)
            .char_limit(18)
            .hint_text("目标价（USD）"),
    );
    ui.checkbox(&mut app.rule.repeat, "回到阈值另一侧后可再次提醒");
    ui.checkbox(&mut app.rule.delayed, "允许延迟行情触发（最多 22 分钟）");
    if app.cfg.provider == Provider::Desk && !app.rule.delayed {
        ui.label(text(
            "当前来源标注延迟。启用上项才会用它触发提醒。",
            12.,
            AMBER,
        ));
    }
    ui.horizontal(|ui| {
        if ui.button("保存规则").clicked() {
            if let Ok(target) = app.rule.target.trim().parse::<f64>()
                && target.is_finite()
                && target > 0.
                && target < 100_000_000.
            {
                if app.rule.id.is_none() && app.cfg.rules.len() >= 80 {
                    app.rule.error = "已达 80 条，请清理旧规则".into();
                    return;
                }
                let id = app.rule.id.unwrap_or_else(|| app.next_id());
                let entry = Rule {
                    id,
                    symbol: symbol.clone(),
                    target,
                    direction: app.rule.direction,
                    repeat: app.rule.repeat,
                    on: true,
                    allow_delayed: app.rule.delayed,
                };
                if let Some(rule) = app.cfg.rules.iter_mut().find(|r| r.id == id) {
                    *rule = entry;
                } else {
                    app.cfg.rules.push(entry);
                }
                app.baselines.remove(&id);
                if app.save() {
                    app.page = Page::Quote;
                }
            } else {
                app.rule.error = "请输入有效的正数价格".into();
            }
        }
        if let Some(id) = app.rule.id
            && action(ui, "删除").clicked()
        {
            app.cfg.rules.retain(|r| r.id != id);
            app.baselines.remove(&id);
            app.save();
            app.page = Page::Quote;
        }
    });
    if !app.rule.error.is_empty() {
        ui.label(text(&app.rule.error, 12., AMBER));
    }
}
fn sources(app: &mut App, ui: &mut egui::Ui) {
    ui.heading("数据状态");
    ui.label(text(app.cfg.provider.label(), 12., MUTED));
    for symbol in &app.cfg.stocks {
        let stamp = app.cache.quotes.get(symbol).and_then(|q| q.stamp);
        let status = app
            .errors
            .get(symbol)
            .map(|e| e.label())
            .unwrap_or(if stamp.is_some() { "报价" } else { "等待" });
        ui.label(text(
            format!("{symbol}   {status}  {}", local_stamp(stamp)),
            12.,
            if app.errors.contains_key(symbol) {
                AMBER
            } else {
                MUTED
            },
        ));
    }
    ui.add_space(8.);
    line(ui);
    ui.heading("天气状态");
    if let Some(location) = &app.cfg.weather_location {
        ui.label(text(format!("{} · Open-Meteo", location.name), 12., INK));
        ui.label(text(
            format!(
                "最近读取 {}",
                local_stamp(app.weather_snapshot().map(|w| w.updated))
            ),
            11.,
            MUTED,
        ));
        if let Some(issue) = app.weather_issue {
            ui.label(text(issue.label(), 11., AMBER));
        }
    } else {
        ui.label(text("天气未启用", 11., MUTED));
    }
    ui.add_space(7.);
    line(ui);
    ui.heading("提醒记录");
    if app.cfg.history.is_empty() {
        ui.label(text("暂无触发记录", 12., MUTED));
    }
    for event in &app.cfg.history {
        ui.label(text(event, 12., INK));
    }
}

pub fn populate_preview(app: &mut App) {
    let local = Local::now();
    let now = local.to_utc();
    for (i, symbol) in app.cfg.stocks.iter().enumerate() {
        let prices = [
            186.34, 98.60, 86.73, 168.21, 317.58, 181.42, 619.36, 525.45, 254.37, 603.87,
        ];
        let change = [
            1.82, -0.65, 3.26, 0.57, -1.14, 0.71, -0.32, 0.85, 1.27, 0.42,
        ][i];
        let price = prices[i];
        app.cache.quotes.insert(
            symbol.clone(),
            Quote {
                price,
                session_open: Some(price * (0.992 + ((i % 5) as f64) * 0.0041)),
                previous: Some(price / (1. + change / 100.)),
                stamp: Some(now - TimeDelta::minutes(3)),
                source_checked: Some(now - TimeDelta::minutes(2)),
                received: now,
                provider: Provider::Desk,
            },
        );
    }
    for (index, (hour, minute, title)) in [
        (9, 0, "查看持仓简报"),
        (12, 30, "复查半导体到价设置"),
        (16, 0, "规划明日待办"),
    ]
    .into_iter()
    .enumerate()
    {
        app.cfg.reminders.push(Reminder {
            id: index as u64 + 1,
            title: title.into(),
            day: local.date_naive(),
            time: NaiveTime::from_hms_opt(hour, minute, 0).unwrap(),
            repeat: Repeat::Once,
            done_until: None,
            notified: None,
            snooze: None,
            snoozed_day: None,
        });
    }
    widgets::preview_weather(app, now, local.date_naive());
    app.id = 4;
}

#[cfg(test)]
mod tests {
    use super::*;
    use eframe::egui::epaint::Shape;

    fn layout(width: f32, height: f32) -> Vec<(String, egui::Rect, egui::Rect)> {
        fn visit(
            shape: &Shape,
            clip: egui::Rect,
            rows: &mut Vec<(String, egui::Rect, egui::Rect)>,
        ) {
            match shape {
                Shape::Text(value) => rows.push((
                    value.galley.text().into(),
                    value.visual_bounding_rect(),
                    clip,
                )),
                Shape::Vec(children) => children.iter().for_each(|s| visit(s, clip, rows)),
                _ => (),
            }
        }
        let ctx = egui::Context::default();
        let mut app = App::new(&ctx, true);
        let output = ctx.run(
            egui::RawInput {
                screen_rect: Some(egui::Rect::from_min_size(
                    egui::Pos2::ZERO,
                    egui::vec2(width, height),
                )),
                ..Default::default()
            },
            |ctx| render(&mut app, ctx),
        );
        let mut rows = vec![];
        for shape in output.shapes {
            visit(&shape.shape, shape.clip_rect, &mut rows);
        }
        rows
    }
    #[test]
    fn standard_layout_prioritizes_reminders_and_shows_all_modules() {
        let rows = layout(348., 740.);
        let visible = |part: &str| {
            rows.iter()
                .find(|(label, rect, clip)| {
                    label.contains(part) && clip.expand(1.).contains_rect(*rect)
                })
                .map(|(_, rect, _)| rect.top())
        };
        for symbol in crate::model::WATCH {
            assert!(visible(symbol).is_some(), "{symbol}");
        }
        let reminder_y = visible("今日提醒").unwrap();
        let quote_y = visible("自选行情").unwrap();
        let weather_y = visible("天气").unwrap();
        let calendar_y = visible("日历").unwrap();
        assert!(reminder_y < quote_y && quote_y < weather_y && weather_y < calendar_y);
        for part in [
            "查看持仓简报",
            "复查半导体到价设置",
            "规划明日待办",
            "Open-Meteo",
        ] {
            assert!(visible(part).is_some(), "{part}; {rows:?}");
        }
        assert!(rows.iter().all(|(s, _, _)| !s.contains("全球要闻")));
    }
    #[test]
    fn narrow_quotes_have_separate_aligned_numeric_columns() {
        let rows = layout(300., 500.);
        let locations: Vec<_> = ["代码", "开盘价", "现价", "涨跌幅"]
            .iter()
            .map(|label| {
                let (_, rect, clip) = rows.iter().find(|(value, _, _)| value == label).unwrap();
                assert!(clip.expand(1.).contains_rect(*rect), "{label}");
                rect.right()
            })
            .collect();
        assert!(locations.windows(2).all(|pair| pair[0] + 28. < pair[1]));
        for symbol in crate::model::WATCH {
            let top = rows
                .iter()
                .find(|(label, _, _)| label == symbol)
                .unwrap()
                .1
                .center()
                .y;
            let mut values: Vec<_> = rows
                .iter()
                .filter(|(label, rect, _)| {
                    (label.starts_with('$') || label.ends_with('%'))
                        && (rect.center().y - top).abs() < 7.
                })
                .map(|(label, rect, clip)| {
                    assert!(
                        clip.expand(1.).contains_rect(*rect),
                        "{symbol}: {label} rect={rect:?} clip={clip:?}"
                    );
                    *rect
                })
                .collect();
            values.sort_by(|a, b| a.left().total_cmp(&b.left()));
            assert_eq!(values.len(), 3, "{symbol}");
            assert!(
                values
                    .windows(2)
                    .all(|pair| pair[0].right() + 10. < pair[1].left()),
                "{symbol}"
            );
        }
    }
    #[test]
    fn small_layout_keeps_reminders_and_all_ten_stock_rows() {
        let rows = layout(300., 500.);
        assert!(rows.iter().any(|(s, _, _)| s == "今日提醒"));
        for symbol in crate::model::WATCH {
            assert!(
                rows.iter()
                    .any(|(s, r, clip)| s == symbol && clip.expand(1.).contains_rect(*r)),
                "{symbol}"
            );
        }
    }
}
