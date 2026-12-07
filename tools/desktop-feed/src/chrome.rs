use super::{BLUE, CANVAS, INK, LINE, MUTED, Page, WHITE, text};
use crate::App;
use eframe::egui::{
    self, Align2, Color32, CursorIcon, FontId, Response, Sense, Stroke, Ui, Vec2, ViewportCommand,
    pos2, vec2, viewport::ResizeDirection,
};

#[derive(Clone, Copy)]
pub(super) enum Icon {
    Back,
    Refresh,
    Pin,
    Menu,
    Minimize,
    Close,
}

fn button(ui: &mut Ui, icon: Icon, label: &str, selected: bool) -> Response {
    let width = if matches!(icon, Icon::Pin) { 55. } else { 27. };
    let (rect, response) = ui.allocate_exact_size(vec2(width, 29.), Sense::click());
    let painter = ui.painter();
    let color = if selected {
        BLUE
    } else if response.hovered() {
        INK
    } else {
        MUTED
    };
    if response.hovered() || selected || response.has_focus() {
        let fill = if matches!(icon, Icon::Close) {
            Color32::from_rgb(254, 232, 234)
        } else {
            Color32::from_rgb(228, 238, 255)
        };
        painter.rect_filled(rect, 7., fill);
    }
    if response.has_focus() {
        painter.rect_stroke(rect, 7., Stroke::new(1_f32, BLUE), egui::StrokeKind::Inside);
    }
    let base = rect.center()
        - if matches!(icon, Icon::Pin) {
            vec2(15., 0.)
        } else {
            Vec2::ZERO
        };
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
        Icon::Refresh => {
            painter.add(egui::Shape::line(
                (0..=16)
                    .map(|step| {
                        let angle = -0.15 + step as f32 * 5.25 / 16.;
                        point(5. * angle.cos(), 5. * angle.sin())
                    })
                    .collect(),
                stroke,
            ));
            line((5., -0.7), (5., -5.));
            line((5., -0.7), (1., -0.7));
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
            painter.text(
                point(8., 0.),
                Align2::LEFT_CENTER,
                "置顶",
                FontId::proportional(11.5),
                color,
            );
        }
        Icon::Menu => {
            for x in [-5., 0., 5.] {
                painter.circle_filled(point(x, 0.), 1.25, color);
            }
        }
        Icon::Minimize => line((-5., 1.), (5., 1.)),
        Icon::Close => {
            line((-4., -4.), (4., 4.));
            line((-4., 4.), (4., -4.));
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

pub(super) fn toolbar(app: &mut App, ctx: &egui::Context) {
    egui::TopBottomPanel::top("toolbar")
        .exact_height(49.)
        .show_separator_line(false)
        .frame(
            egui::Frame::new()
                .fill(WHITE)
                .stroke(Stroke::new(1_f32, LINE))
                .inner_margin(egui::Margin {
                    left: 11,
                    right: 11,
                    top: 5,
                    bottom: 3,
                }),
        )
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
                let reserve = 4. * 30. + 58.;
                let (area, response) = ui.allocate_exact_size(
                    vec2((ui.available_width() - reserve).max(38.), 35.),
                    Sense::click_and_drag(),
                );
                let painter = ui.painter().with_clip_rect(area);
                if response.hovered() || response.dragged() {
                    painter.rect_filled(area, 8., CANVAS);
                }
                let grip = pos2(area.left() + 9., area.center().y);
                for x in [-2.1, 2.1] {
                    for y in [-5., 0., 5.] {
                        painter.circle_filled(grip + vec2(x, y), 1.15, BLUE);
                    }
                }
                let origin = pos2(area.left() + 21., area.center().y);
                let title = if area.width() < 78. {
                    "拖动"
                } else if app.page == Page::Home && area.width() >= 132. {
                    "桌面信息流"
                } else {
                    "信息流"
                };
                let end = painter.text(
                    origin,
                    Align2::LEFT_CENTER,
                    title,
                    FontId::proportional(14.5),
                    INK,
                );
                if title != "拖动" && area.right() - end.right() >= 28. {
                    painter.text(
                        end.right_center() + vec2(6., 0.),
                        Align2::LEFT_CENTER,
                        "拖动",
                        FontId::proportional(10.5),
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

                if button(ui, Icon::Refresh, "刷新数据", false).clicked() {
                    super::request_refresh(app);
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
                    if ui.button("完全退出").clicked() {
                        ctx.send_viewport_cmd(ViewportCommand::Close);
                        ui.close();
                    }
                });
                let minimize = if app.tray.is_some() {
                    "收起到托盘"
                } else {
                    "最小化"
                };
                if button(ui, Icon::Minimize, minimize, false).clicked() {
                    if app.tray.is_some() {
                        app.set_hidden(ctx, true);
                    } else {
                        ctx.send_viewport_cmd(ViewportCommand::Minimized(true));
                    }
                }
                if button(ui, Icon::Close, "完全退出", false).clicked() {
                    ctx.send_viewport_cmd(ViewportCommand::Close);
                }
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
