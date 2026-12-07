use super::{
    AMBER, BLUE, INK, MUTED, Page, TaskEditor, action, local_stamp, open_link, section, text,
};
use crate::{
    App,
    weather::{self, Day, Location, Snapshot},
};
use chrono::{DateTime, Datelike, Local, Months, NaiveDate, TimeDelta, Utc};
use eframe::egui::{self, Align, Color32, Layout};
use std::time::Instant;

pub struct WeatherEditor {
    name: String,
    latitude: String,
    longitude: String,
    error: Option<&'static str>,
}
impl WeatherEditor {
    pub fn new(location: Option<&Location>) -> Self {
        if let Some(location) = location {
            let (lat, lon) = location.coordinates();
            Self {
                name: location.name.clone(),
                latitude: format!("{lat:.1}"),
                longitude: format!("{lon:.1}"),
                error: None,
            }
        } else {
            Self {
                name: String::new(),
                latitude: String::new(),
                longitude: String::new(),
                error: None,
            }
        }
    }
}
pub(super) fn weather_settings(app: &mut App, ui: &mut egui::Ui) {
    ui.heading("天气");
    ui.label(text(
        "确认后仅向 Open-Meteo 发送市区级坐标（约 0.1°），应用不会读取设备定位。",
        11.,
        MUTED,
    ));
    let editor = &mut app.weather_editor;
    egui::ComboBox::from_label("城市预设")
        .selected_text(if editor.name.is_empty() {
            "选择城市"
        } else {
            editor.name.as_str()
        })
        .show_ui(ui, |ui| {
            for (name, latitude, longitude) in [
                ("Kirkland", 47.7, -122.2),
                ("Seattle", 47.6, -122.3),
                ("Bellevue", 47.6, -122.2),
                ("Redmond", 47.7, -122.1),
                ("自定义", 0., 0.),
            ] {
                if ui.button(name).clicked() {
                    *editor = WeatherEditor::new(
                        Location::new(name.into(), latitude, longitude)
                            .filter(|_| name != "自定义")
                            .as_ref(),
                    );
                }
            }
        });
    ui.add(
        egui::TextEdit::singleline(&mut editor.name)
            .desired_width(195.)
            .char_limit(36)
            .hint_text("城市名称"),
    );
    ui.horizontal(|ui| {
        ui.add(
            egui::TextEdit::singleline(&mut editor.latitude)
                .desired_width(91.)
                .char_limit(16)
                .hint_text("纬度"),
        );
        ui.add(
            egui::TextEdit::singleline(&mut editor.longitude)
                .desired_width(91.)
                .char_limit(16)
                .hint_text("经度"),
        );
    });
    if let Some(error) = editor.error {
        ui.label(text(error, 11., AMBER));
    }
    let mut requested = false;
    let mut disabled = false;
    ui.horizontal(|ui| {
        requested = ui
            .button(if app.cfg.weather_location.is_some() {
                "确认更换城市"
            } else {
                "确认启用天气"
            })
            .clicked();
        if app.cfg.weather_location.is_some() {
            disabled = action(ui, "停用").clicked();
        }
    });
    if requested {
        let location = editor
            .latitude
            .trim()
            .parse::<f64>()
            .ok()
            .zip(editor.longitude.trim().parse::<f64>().ok())
            .and_then(|(lat, lon)| Location::new(editor.name.clone(), lat, lon));
        if let Some(location) = location {
            let old = app.cfg.weather_location.replace(location.clone());
            if app.save() {
                app.weather_editor = WeatherEditor::new(Some(&location));
                app.weather_issue = None;
                app.weather_failures = 0;
                app.weather_at = Instant::now();
                app.page = Page::Home;
            } else {
                app.cfg.weather_location = old;
            }
        } else {
            editor.error = Some("输入城市名、纬度（−90 至 90）和经度（−180 至 180）。");
        }
    }
    if disabled {
        let old = app.cfg.weather_location.take();
        if app.save() {
            app.cache.weather = None;
            app.weather_issue = None;
            app.dirty = true;
            app.persist_cache();
        } else {
            app.cfg.weather_location = old;
        }
    }
    ui.horizontal(|ui| {
        ui.label("温度");
        let changed = ui
            .selectable_value(&mut app.cfg.weather_celsius, false, "°F")
            .changed()
            | ui.selectable_value(&mut app.cfg.weather_celsius, true, "°C")
                .changed();
        if changed {
            app.save();
        }
    });
}

fn temp(value: f32, celsius: bool) -> String {
    let display = if celsius { value } else { value * 1.8 + 32. };
    format!("{display:.0}")
}
pub(super) fn weather(app: &mut App, ui: &mut egui::Ui) {
    section(ui, "天气", |ui| {
        if action(ui, "设置").clicked() {
            app.page = Page::WeatherSettings;
        }
        if action(ui, "Open-Meteo").clicked() {
            open_link(app, "https://open-meteo.com/");
        }
    });
    let Some(location) = &app.cfg.weather_location else {
        ui.horizontal(|ui| {
            ui.label(text("尚未设置城市", 12., MUTED));
            if action(ui, "选择城市").clicked() {
                app.page = Page::WeatherSettings;
            }
        });
        return;
    };
    let Some(snapshot) = app.weather_snapshot() else {
        let status = app
            .weather_issue
            .map(|issue| issue.label())
            .unwrap_or("等待读取");
        ui.label(text(
            format!("{} · {status}", location.name),
            12.,
            if app.weather_issue.is_some() {
                AMBER
            } else {
                MUTED
            },
        ));
        return;
    };
    let units = if app.cfg.weather_celsius {
        "°C"
    } else {
        "°F"
    };
    let current = format!(
        "{}{}",
        temp(snapshot.temperature, app.cfg.weather_celsius),
        units
    );
    let location_label = format!(
        "{} · {}",
        location.name,
        weather::description(snapshot.code)
    );
    let low = snapshot
        .days
        .iter()
        .map(|d| d.min)
        .fold(f32::INFINITY, f32::min);
    let high = snapshot
        .days
        .iter()
        .map(|d| d.max)
        .fold(f32::NEG_INFINITY, f32::max);
    ui.horizontal(|ui| {
        let gap = 5.;
        ui.spacing_mut().item_spacing.x = gap;
        let total = ui.available_width();
        let current_width = (total * 0.28).floor();
        let day_width = (total - current_width - 3. * gap) / 3.;
        ui.allocate_ui_with_layout(
            egui::vec2(current_width, 55.),
            Layout::top_down(Align::Min),
            |ui| {
                ui.set_width(current_width);
                ui.spacing_mut().item_spacing.y = 0.;
                ui.label(text(current, 24., INK).strong());
                ui.add(egui::Label::new(text(&location_label, 11., INK)).truncate())
                    .on_hover_text(&location_label);
                ui.label(text(
                    format!(
                        "体感 {}{units}",
                        temp(snapshot.apparent, app.cfg.weather_celsius)
                    ),
                    10.,
                    MUTED,
                ));
            },
        );
        for (i, day) in snapshot.days.iter().take(3).enumerate() {
            egui::Frame::new()
                .fill(Color32::WHITE)
                .corner_radius(7.)
                .inner_margin(egui::Margin::symmetric(4, 3))
                .show(ui, |ui| {
                    ui.vertical(|ui| {
                        ui.set_width((day_width - 8.).max(1.));
                        ui.spacing_mut().item_spacing.y = 1.;
                        let caption = if i == 0 {
                            "今天"
                        } else if i == 1 {
                            "明天"
                        } else {
                            "后天"
                        };
                        ui.label(text(caption, 10.5, MUTED)).on_hover_text(format!(
                            "{} · {}",
                            day.date,
                            weather::description(day.code)
                        ));
                        ui.label(text(
                            format!(
                                "{}°/{}°",
                                temp(day.max, app.cfg.weather_celsius),
                                temp(day.min, app.cfg.weather_celsius)
                            ),
                            12.,
                            INK,
                        ));
                        let (track, _) = ui.allocate_exact_size(
                            egui::vec2(ui.available_width(), 3.),
                            egui::Sense::hover(),
                        );
                        ui.painter()
                            .rect_filled(track, 2., Color32::from_rgb(232, 239, 247));
                        let x = |value: f32| {
                            track.left()
                                + (track.width() - 3.).max(0.)
                                    * ((value - low) / (high - low).max(0.01)).clamp(0., 1.)
                        };
                        let span = egui::Rect::from_x_y_ranges(
                            x(day.min)..=(x(day.max) + 3.).min(track.right()),
                            track.y_range(),
                        );
                        ui.painter()
                            .rect_filled(span, 2., Color32::from_rgb(144, 173, 213));
                        ui.label(text(
                            day.rain
                                .map(|p| format!("降水 {p}%"))
                                .unwrap_or_else(|| "降水 —".into()),
                            10.,
                            MUTED,
                        ));
                    });
                });
        }
    });
    if app.weather_issue.is_some() || Utc::now() - snapshot.updated > TimeDelta::minutes(90) {
        ui.label(text(
            format!("天气快照 · {}", local_stamp(Some(snapshot.updated))),
            10.,
            AMBER,
        ));
    }
}

pub fn month_start(day: NaiveDate) -> NaiveDate {
    day.with_day(1).unwrap_or(day)
}
fn days_for_month(day: NaiveDate) -> Vec<Option<NaiveDate>> {
    let first = month_start(day);
    let mut cells = vec![None; first.weekday().num_days_from_monday() as usize];
    let mut cursor = Some(first);
    while let Some(date) = cursor.filter(|date| date.month() == first.month()) {
        cells.push(Some(date));
        cursor = date.succ_opt();
    }
    cells.resize(cells.len().div_ceil(7) * 7, None);
    cells
}
pub(super) fn calendar(app: &mut App, ui: &mut egui::Ui, full: bool) {
    let today = Local::now().date_naive();
    section(ui, "日历", |ui| {
        if !full && action(ui, "日程").clicked() {
            app.page = Page::Calendar;
        }
        if action(ui, "今天").clicked() {
            app.calendar_month = month_start(today);
            app.calendar_day = today;
        }
        // Section actions flow right-to-left. Keep both arrows beside the month.
        if action(ui, "›").on_hover_text("下个月").clicked()
            && let Some(next) = app.calendar_month.checked_add_months(Months::new(1))
        {
            app.calendar_month = next;
            app.calendar_day = next;
        }
        ui.label(text(app.calendar_month.format("%Y.%m").to_string(), 13., INK).strong());
        if action(ui, "‹").on_hover_text("上个月").clicked()
            && let Some(previous) = app.calendar_month.checked_sub_months(Months::new(1))
        {
            app.calendar_month = previous;
            app.calendar_day = previous;
        }
    });
    let width = ((ui.available_width() - 18.) / 7.).floor();
    let cell_height = (17. + (ui.ctx().content_rect().height() - 800.).max(0.) / 20.).min(32.);
    ui.scope(|ui| {
        ui.spacing_mut().item_spacing.y = 1.;
        egui::Grid::new(if full {
            "calendar-page-grid"
        } else {
            "calendar-home-grid"
        })
        .min_col_width(width)
        .spacing(egui::vec2(3., 1.))
        .show(ui, |ui| {
            for (i, name) in ["一", "二", "三", "四", "五", "六", "日"]
                .into_iter()
                .enumerate()
            {
                ui.add_sized(
                    [width, 14.],
                    egui::Label::new(text(name, 11., if i >= 5 { BLUE } else { MUTED })),
                );
            }
            ui.end_row();
            let cells = days_for_month(app.calendar_month);
            for (i, cell) in cells.into_iter().enumerate() {
                if let Some(date) = cell {
                    let events = app
                        .cfg
                        .reminders
                        .iter()
                        .filter(|r| r.shown_on(date))
                        .count();
                    let selected = app.calendar_day == date;
                    let label = date.day().to_string();
                    let button = egui::Button::new(text(
                        label,
                        12.,
                        if selected || date == today || events != 0 {
                            BLUE
                        } else {
                            INK
                        },
                    ))
                    .frame(selected || date == today)
                    .fill(if selected {
                        Color32::from_rgb(224, 228, 251)
                    } else {
                        Color32::from_rgb(237, 239, 251)
                    });
                    let cell = ui.add_sized([width, cell_height], button);
                    if events > 0 {
                        ui.painter().circle_filled(
                            cell.rect.center() + egui::vec2(10., 0.),
                            1.5,
                            BLUE,
                        );
                    }
                    if cell
                        .on_hover_ui(|ui| {
                            ui.label(format!("{date} · {events} 项提醒"));
                        })
                        .clicked()
                    {
                        app.calendar_day = date;
                    }
                } else {
                    ui.allocate_space(egui::vec2(width, cell_height));
                }
                if i % 7 == 6 {
                    ui.end_row();
                }
            }
        });
    });
    let selected = app.calendar_day;
    let count = app
        .cfg
        .reminders
        .iter()
        .filter(|r| r.shown_on(selected))
        .count();
    ui.horizontal(|ui| {
        ui.label(text(
            format!("{} · {count} 项提醒", selected.format("%m-%d")),
            11.,
            MUTED,
        ));
        if action(ui, "＋ 添加")
            .on_hover_text("给选中日期添加提醒")
            .clicked()
        {
            app.task = TaskEditor::new(None);
            app.task.day = selected.to_string();
            app.task.return_to = Some(if full { Page::Calendar } else { Page::Home });
            app.page = Page::EditTask;
        }
    });
    if full {
        let mut agenda: Vec<_> = app
            .cfg
            .reminders
            .iter()
            .filter(|r| r.shown_on(selected))
            .collect();
        agenda.sort_by_key(|item| item.time_on(selected));
        for item in agenda {
            ui.horizontal(|ui| {
                ui.label(text(
                    item.time_on(selected).format("%H:%M").to_string(),
                    11.,
                    MUTED,
                ));
                if action(ui, &item.title).clicked() {
                    app.task = TaskEditor::new(Some(item));
                    app.task.return_to = Some(Page::Calendar);
                    app.page = Page::EditTask;
                }
            });
        }
    }
}

pub(super) fn preview_weather(app: &mut App, now: DateTime<Utc>, today: NaiveDate) {
    let location = Location::new("Kirkland".into(), 47.7, -122.2).unwrap();
    app.cfg.weather_location = Some(location.clone());
    app.weather_editor = WeatherEditor::new(Some(&location));
    app.cache.weather = Some(Snapshot {
        location,
        updated: now,
        model_time: now,
        temperature: 8.6,
        apparent: 7.2,
        code: 3,
        days: [(10.5, 5.5, 28, 3), (8.5, 4.5, 75, 61), (9.5, 5.0, 45, 2)]
            .into_iter()
            .enumerate()
            .map(|(i, (max, min, rain, code))| Day {
                date: today + TimeDelta::days(i as i64),
                max,
                min,
                rain: Some(rain),
                code,
            })
            .collect(),
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn dates_align_monday_and_fill_six_week_months() {
        let feb = days_for_month("2027-02-19".parse().unwrap());
        assert_eq!(feb.len(), 28);
        assert_eq!(feb[0].unwrap().day(), 1);
        let may = days_for_month("2027-05-01".parse().unwrap());
        assert_eq!(may.len(), 42);
        assert!(may[4].is_none());
        assert_eq!(may[5].unwrap().day(), 1);
        assert_eq!(may.iter().flatten().count(), 31);
    }
}
