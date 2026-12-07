use super::{BLUE, CANVAS, INK, LINE, MUTED, Page, WHITE, text};
use crate::App;
use eframe::egui::{
    self, Color32, CursorIcon, Response, Sense, Stroke, Ui, ViewportCommand, pos2, vec2,
    viewport::ResizeDirection,
};

#[derive(Clone, Copy)]
pub(super) enum Icon {
    Back,
    Pin,
    Menu,
}

fn button(ui: &mut Ui, icon: Icon, label: &str, selected: bool) -> Response {
    let (rect, response) = ui.allocate_exact_size(vec2(29., 25.), Sense::click());
    let painter = ui.painter();
    let color = if selected { BLUE } else { INK };
    if selected || response.hovered() || response.has_focus() {
        painter.rect_filled(
            rect,
            8.,
            if selected {
                Color32::from_rgb(221, 226, 249)
            } else {
                LINE
            },
        );
    }
    if response.has_focus() {
        painter.rect_stroke(rect, 8., Stroke::new(1_f32, BLUE), egui::StrokeKind::Inside);
    }
    let base = rect.center();
    let point = |x, y| base + vec2(x, y);
    let stroke = Stroke::new(1.45_f32, color);
    let line = |a: (f32, f32), b: (f32, f32)| {
        painter.line_segment([point(a.0, a.1), point(b.0, b.1)], stroke);
    };
    match icon {
        Icon::Back => {
            line((5., 0.), (-5., 0.));
            line((-5., 0.), (-1., -4.));
            line((-5., 0.), (-1., 4.));
        }
        Icon::Pin => {
            painter.add(egui::Shape::closed_line(
                [
                    (-3., -6.),
                    (3., -6.),
                    (2., -1.),
                    (4., 2.),
                    (-4., 2.),
                    (-2., -1.),
                ]
                .map(|(x, y)| point(x, y))
                .to_vec(),
                stroke,
            ));
            line((0., 2.), (0., 6.));
        }
        Icon::Menu => {
            for x in [-5., 0., 5.] {
                painter.circle_filled(point(x, 0.), 1.25, color);
            }
        }
    }
    response.widget_info(|| {
        if matches!(icon, Icon::Pin) {
            egui::WidgetInfo::selected(egui::WidgetType::Button, true, selected, label)
        } else {
            egui::WidgetInfo::labeled(egui::WidgetType::Button, true, label)
        }
    });
    response
        .on_hover_cursor(CursorIcon::PointingHand)
        .on_hover_text(label)
}

pub(super) fn toolbar(app: &mut App, ctx: &egui::Context, sidebar: bool) {
    egui::TopBottomPanel::top("toolbar")
        .exact_height(33.)
        .show_separator_line(false)
        .frame(egui::Frame::new().fill(CANVAS).inner_margin(egui::Margin {
            left: 11,
            right: 11,
            top: 4,
            bottom: 3,
        }))
        .show(ctx, |ui| {
            ui.spacing_mut().item_spacing.x = 3.;
            ui.horizontal_centered(|ui| {
                if app.page != Page::Home && button(ui, Icon::Back, "返回", false).clicked() {
                    app.page = match app.page {
                        Page::EditTask => app.task.return_to.unwrap_or(Page::Tasks),
                        Page::EditRule => Page::Quote,
                        _ => Page::Home,
                    };
                }
                let reserve = 2. * 32.;
                let (area, response) = ui.allocate_exact_size(
                    vec2((ui.available_width() - reserve).max(38.), 25.),
                    Sense::click_and_drag(),
                );
                let painter = ui.painter().with_clip_rect(area);
                let center = pos2(area.left() + 9., area.center().y);
                painter.rect_filled(
                    egui::Rect::from_center_size(center, vec2(20., 22.)),
                    7.,
                    WHITE,
                );
                for y in [-4., 0., 4.] {
                    for x in [-2.5, 2.5] {
                        painter.circle_filled(center + vec2(x, y), 1.2, BLUE);
                    }
                }
                let caption = if app.cfg.floating {
                    "自由窗口"
                } else {
                    match app.cfg.edge {
                        crate::model::Edge::Right => "右侧贴边",
                        crate::model::Edge::Left => "左侧贴边",
                    }
                };
                painter.text(
                    center + vec2(14., 0.),
                    egui::Align2::LEFT_CENTER,
                    caption,
                    egui::FontId::proportional(12.5),
                    INK,
                );
                if sidebar {
                    let state = if app.preview {
                        "演示模式"
                    } else if !app.errors.is_empty() || app.weather_issue.is_some() {
                        "数据异常"
                    } else if !app.pending.is_empty() || app.weather_busy {
                        "刷新中"
                    } else {
                        ""
                    };
                    painter.text(
                        area.right_center() - vec2(9., 0.),
                        egui::Align2::RIGHT_CENTER,
                        state,
                        egui::FontId::proportional(11.),
                        MUTED,
                    );
                }
                response.widget_info(|| {
                    egui::WidgetInfo::labeled(egui::WidgetType::Button, true, "切换窗口贴边")
                });
                let response = response
                    .on_hover_cursor(CursorIcon::Grab)
                    .on_hover_text("拖动移动窗口 · 双击贴边或还原");
                if response.double_clicked_by(egui::PointerButton::Primary)
                    || response.clicked() && !response.clicked_by(egui::PointerButton::Primary)
                {
                    app.toggle_dock();
                } else if response.drag_started_by(egui::PointerButton::Primary) {
                    app.drag_window(ctx, ViewportCommand::StartDrag);
                }

                if button(
                    ui,
                    Icon::Pin,
                    if app.cfg.top {
                        "已置顶 · 点击取消"
                    } else {
                        "窗口置顶"
                    },
                    app.cfg.top,
                )
                .clicked()
                {
                    app.cfg.top = !app.cfg.top;
                    app.save();
                }
                let menu = button(ui, Icon::Menu, "菜单", false);
                egui::Popup::menu(&menu).show(|ui| {
                    ui.set_min_width(142.);
                    if sidebar {
                        let (status, color) = super::feed_status(app);
                        ui.label(text(status, 11., color));
                        ui.separator();
                    }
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
                    ui.separator();
                    if ui
                        .button(if app.cfg.floating {
                            "贴边停靠"
                        } else {
                            "还原为自由窗口"
                        })
                        .clicked()
                    {
                        app.toggle_dock();
                        ui.close();
                    }
                    if ui.button("刷新数据").clicked() {
                        super::request_refresh(app);
                        ui.close();
                    }
                    if ui
                        .button(if app.tray.is_some() {
                            "收起到托盘"
                        } else {
                            "最小化"
                        })
                        .clicked()
                    {
                        if app.tray.is_some() {
                            app.set_hidden(ctx, true);
                        } else {
                            ctx.send_viewport_cmd(ViewportCommand::Minimized(true));
                        }
                        ui.close();
                    }
                    if ui.button("完全退出").clicked() {
                        ctx.send_viewport_cmd(ViewportCommand::Close);
                        ui.close();
                    }
                });
            });
        });
}

pub(super) fn resize_handles(app: &mut App, ctx: &egui::Context) {
    use ResizeDirection::*;
    let rect = ctx.content_rect();
    let corner = 15.;
    let edge = 5.;
    let [l, t, r, b] = [rect.left(), rect.top(), rect.right(), rect.bottom()];
    let regions = [
        (NorthWest, l, t, corner, corner, CursorIcon::ResizeNwSe),
        (
            NorthEast,
            r - corner,
            t,
            corner,
            corner,
            CursorIcon::ResizeNeSw,
        ),
        (
            SouthWest,
            l,
            b - corner,
            corner,
            corner,
            CursorIcon::ResizeNeSw,
        ),
        (
            SouthEast,
            r - corner,
            b - corner,
            corner,
            corner,
            CursorIcon::ResizeNwSe,
        ),
        (
            North,
            l + corner,
            t,
            rect.width() - 2. * corner,
            edge,
            CursorIcon::ResizeVertical,
        ),
        (
            South,
            l + corner,
            b - edge,
            rect.width() - 2. * corner,
            edge,
            CursorIcon::ResizeVertical,
        ),
        (
            West,
            l,
            t + corner,
            edge,
            rect.height() - 2. * corner,
            CursorIcon::ResizeHorizontal,
        ),
        (
            East,
            r - edge,
            t + corner,
            edge,
            rect.height() - 2. * corner,
            CursorIcon::ResizeHorizontal,
        ),
    ];
    for (direction, x, y, width, height, cursor) in regions {
        egui::Area::new(egui::Id::new(("resize-window", direction as u8)))
            .order(egui::Order::Middle)
            .fixed_pos(pos2(x, y))
            .constrain(false)
            .sense(Sense::hover())
            .fade_in(false)
            .show(ctx, |ui| {
                let (rect, response) = ui.allocate_exact_size(vec2(width, height), Sense::drag());
                let response = response.on_hover_cursor(cursor);
                if matches!(direction, SouthEast) {
                    let mark = rect.right_bottom() - vec2(3., 3.);
                    let color = if response.hovered() { BLUE } else { MUTED };
                    for length in [8., 4.] {
                        ui.painter().line_segment(
                            [mark - vec2(length, 0.), mark - vec2(0., length)],
                            Stroke::new(1_f32, color),
                        );
                    }
                }
                if response.is_pointer_button_down_on()
                    && ctx.input(|i| i.pointer.primary_pressed())
                {
                    app.drag_window(ctx, ViewportCommand::BeginResize(direction));
                }
            });
    }
}

pub(super) fn placement_button(app: &mut App, ui: &mut Ui) {
    use crate::model::Edge;
    let caption = if app.cfg.floating {
        "自由窗口"
    } else {
        match app.cfg.edge {
            Edge::Left => "左侧贴边",
            Edge::Right => "右侧贴边",
        }
    };
    if ui
        .add(
            egui::Button::new(text(caption, 11., BLUE))
                .fill(Color32::from_rgb(231, 239, 255))
                .corner_radius(5.),
        )
        .on_hover_text("切换贴边与自由窗口")
        .clicked()
    {
        app.toggle_dock();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bottom_corner_starts_native_resize_on_press() {
        let ctx = egui::Context::default();
        let mut app = App::new(&ctx, true);
        let pos = pos2(344., 736.);
        let mut render = |events| {
            ctx.run(
                egui::RawInput {
                    screen_rect: Some(egui::Rect::from_min_size(pos2(0., 0.), vec2(348., 740.))),
                    events,
                    ..Default::default()
                },
                |ctx| super::super::render(&mut app, ctx),
            )
        };
        // The areas need one sizing pass and one input pass before they receive clicks.
        render(vec![]);
        render(vec![egui::Event::PointerMoved(pos)]);
        let result = render(vec![egui::Event::PointerButton {
            pos,
            button: egui::PointerButton::Primary,
            pressed: true,
            modifiers: egui::Modifiers::NONE,
        }]);
        let commands = &result.viewport_output[&egui::ViewportId::ROOT].commands;
        assert!(commands.iter().any(|cmd| matches!(
            cmd,
            ViewportCommand::BeginResize(ResizeDirection::SouthEast)
        )));
        assert!(app.cfg.floating);
    }
}
