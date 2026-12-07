use crate::window::Bounds;
use eframe::egui;
use std::io;

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Monitor {
    pub id: String,
    pub primary: bool,
    pub work: [i32; 4],
    pub dpi: u32,
}
#[derive(Clone, Copy)]
#[cfg_attr(not(windows), allow(dead_code))]
pub enum TrayAction {
    Toggle,
    Exit,
}

#[cfg(not(windows))]
mod imp {
    use super::*;
    pub struct Tray;
    impl Tray {
        pub fn new(_: &eframe::Frame, _: &egui::Context) -> Option<Self> {
            None
        }
        pub fn take(&self) -> Option<TrayAction> {
            None
        }
        pub fn notify(&self, _: &str, _: &str) {}
    }
    pub fn monitor_list(ctx: &egui::Context) -> Vec<Monitor> {
        let Some(size) = ctx.input(|i| i.viewport().monitor_size) else {
            return vec![];
        };
        let scale = ctx.pixels_per_point();
        vec![Monitor {
            id: "primary".into(),
            primary: true,
            work: [
                0,
                0,
                (size.x * scale).round() as i32,
                (size.y * scale).round() as i32,
            ],
            dpi: (scale * 96.).round() as u32,
        }]
    }
    pub fn bounds(_: &eframe::Frame, ctx: &egui::Context) -> Option<Bounds> {
        let rect = ctx.input(|i| {
            let viewport = i.viewport();
            if viewport.minimized == Some(true) || viewport.maximized == Some(true) {
                None
            } else {
                viewport.outer_rect
            }
        })?;
        let scale = ctx.pixels_per_point();
        Some(
            [rect.left(), rect.top(), rect.right(), rect.bottom()]
                .map(|v| (v * scale).round() as i32),
        )
    }
    pub fn place(_: &eframe::Frame, ctx: &egui::Context, [l, t, r, b]: Bounds) -> bool {
        let scale = ctx.pixels_per_point();
        ctx.send_viewport_cmd(egui::ViewportCommand::Maximized(false));
        ctx.send_viewport_cmd(egui::ViewportCommand::InnerSize(egui::vec2(
            (r - l) as f32 / scale,
            (b - t) as f32 / scale,
        )));
        ctx.send_viewport_cmd(egui::ViewportCommand::OuterPosition(egui::pos2(
            l as f32 / scale,
            t as f32 / scale,
        )));
        true
    }
    pub fn full_screen(_: &eframe::Frame, _: &Monitor) -> bool {
        false
    }
    pub fn protect(_: &[u8], _: bool) -> io::Result<Vec<u8>> {
        Err(io::Error::other("DPAPI is available on Windows"))
    }
    pub fn set_autostart(_: bool) -> io::Result<()> {
        Err(io::Error::other("Windows only"))
    }
    pub fn single_instance() -> bool {
        true
    }
}
#[cfg(windows)]
mod imp {
    use super::*;
    use raw_window_handle::{HasWindowHandle, RawWindowHandle};
    use std::{
        ffi::OsStr,
        os::windows::ffi::OsStrExt,
        ptr::{null, null_mut},
        sync::atomic::{AtomicU8, Ordering},
    };
    use windows_sys::Win32::{
        Foundation::{
            CloseHandle, ERROR_ALREADY_EXISTS, GetLastError, HWND, LPARAM, LRESULT, LocalFree,
            POINT, RECT, WPARAM,
        },
        Graphics::Gdi::{EnumDisplayMonitors, GetMonitorInfoW, HDC, HMONITOR, MONITORINFOEXW},
        Security::Cryptography::{
            CRYPT_INTEGER_BLOB, CRYPTPROTECT_UI_FORBIDDEN, CryptProtectData, CryptUnprotectData,
        },
        System::{Registry::*, Threading::CreateMutexW},
        UI::{
            HiDpi::{GetDpiForMonitor, MDT_EFFECTIVE_DPI},
            Shell::*,
            WindowsAndMessaging::*,
        },
    };
    const TRAY: u32 = WM_APP + 41;
    const SUBCLASS: usize = 247;
    const SHOW: u32 = 1;
    const EXIT: u32 = 2;

    fn wide(s: &OsStr) -> Vec<u16> {
        s.encode_wide().chain([0]).collect()
    }
    fn fixed(dst: &mut [u16], src: &str) {
        let max = dst.len().saturating_sub(1);
        for (out, v) in dst.iter_mut().take(max).zip(src.encode_utf16()) {
            *out = v;
        }
    }
    fn hwnd(frame: &eframe::Frame) -> Option<HWND> {
        match frame.window_handle().ok()?.as_raw() {
            RawWindowHandle::Win32(h) => Some(h.hwnd.get() as HWND),
            _ => None,
        }
    }

    struct Events {
        ctx: egui::Context,
        action: AtomicU8,
        explorer: u32,
    }
    pub struct Tray {
        hwnd: HWND,
        events: Box<Events>,
    }
    impl Tray {
        pub fn new(frame: &eframe::Frame, ctx: &egui::Context) -> Option<Self> {
            let hwnd = hwnd(frame)?;
            let mut events = Box::new(Events {
                ctx: ctx.clone(),
                action: AtomicU8::new(0),
                explorer: unsafe {
                    RegisterWindowMessageW(wide(OsStr::new("TaskbarCreated")).as_ptr())
                },
            });
            let pointer = (&mut *events) as *mut Events as usize;
            // The subclass is attached and detached on the native UI thread. Its boxed context lives with Tray.
            if unsafe { SetWindowSubclass(hwnd, Some(tray_proc), SUBCLASS, pointer) } == 0 {
                return None;
            }
            let tray = Self { hwnd, events };
            (unsafe { add_icon(hwnd) } != 0).then_some(tray)
        }
        pub fn take(&self) -> Option<TrayAction> {
            match self.events.action.swap(0, Ordering::Relaxed) {
                1 => Some(TrayAction::Toggle),
                2 => Some(TrayAction::Exit),
                _ => None,
            }
        }
        pub fn notify(&self, title: &str, message: &str) {
            // Avoid notification UI during presentation, lock, or system quiet periods.
            unsafe {
                let mut state = 0;
                if SHQueryUserNotificationState(&mut state) != 0
                    || state != QUNS_ACCEPTS_NOTIFICATIONS
                {
                    return;
                }
                let mut data = icon(self.hwnd);
                data.uFlags = NIF_INFO;
                data.dwInfoFlags = NIIF_INFO | NIIF_NOSOUND | NIIF_RESPECT_QUIET_TIME;
                fixed(&mut data.szInfoTitle, title);
                fixed(&mut data.szInfo, message);
                Shell_NotifyIconW(NIM_MODIFY, &data);
            }
        }
    }
    impl Drop for Tray {
        fn drop(&mut self) {
            unsafe {
                if IsWindow(self.hwnd) != 0 {
                    Shell_NotifyIconW(NIM_DELETE, &icon(self.hwnd));
                    RemoveWindowSubclass(self.hwnd, Some(tray_proc), SUBCLASS);
                }
            }
        }
    }
    fn icon(hwnd: HWND) -> NOTIFYICONDATAW {
        NOTIFYICONDATAW {
            cbSize: std::mem::size_of::<NOTIFYICONDATAW>() as u32,
            hWnd: hwnd,
            uID: 1,
            ..Default::default()
        }
    }
    unsafe fn add_icon(hwnd: HWND) -> i32 {
        let mut data = icon(hwnd);
        data.uFlags = NIF_MESSAGE | NIF_ICON | NIF_TIP;
        data.uCallbackMessage = TRAY;
        data.hIcon = unsafe { LoadIconW(null_mut(), IDI_APPLICATION) };
        fixed(&mut data.szTip, "桌面信息流");
        unsafe { Shell_NotifyIconW(NIM_ADD, &data) }
    }
    unsafe extern "system" fn tray_proc(
        hwnd: HWND,
        msg: u32,
        w: WPARAM,
        l: LPARAM,
        _: usize,
        data: usize,
    ) -> LRESULT {
        let events = unsafe { &*(data as *const Events) };
        if msg == TRAY {
            let action = match l as u32 {
                WM_LBUTTONDBLCLK => SHOW,
                WM_RBUTTONUP | WM_CONTEXTMENU => unsafe { tray_menu(hwnd) },
                _ => 0,
            };
            if action != 0 {
                events.action.store(action as u8, Ordering::Relaxed);
                events.ctx.request_repaint();
            }
            return 0;
        }
        if msg == events.explorer && msg != 0 {
            unsafe {
                add_icon(hwnd);
            }
        }
        if msg == WM_NCDESTROY {
            unsafe {
                Shell_NotifyIconW(NIM_DELETE, &icon(hwnd));
                RemoveWindowSubclass(hwnd, Some(tray_proc), SUBCLASS);
            }
        }
        unsafe { DefSubclassProc(hwnd, msg, w, l) }
    }
    unsafe fn tray_menu(hwnd: HWND) -> u32 {
        unsafe {
            let menu = CreatePopupMenu();
            if menu.is_null() {
                return 0;
            }
            AppendMenuW(
                menu,
                MF_STRING,
                SHOW as usize,
                wide(OsStr::new("显示 / 收起")).as_ptr(),
            );
            AppendMenuW(
                menu,
                MF_STRING,
                EXIT as usize,
                wide(OsStr::new("完全退出")).as_ptr(),
            );
            let mut point = POINT::default();
            GetCursorPos(&mut point);
            SetForegroundWindow(hwnd);
            let clicked = TrackPopupMenu(
                menu,
                TPM_RETURNCMD | TPM_RIGHTBUTTON,
                point.x,
                point.y,
                0,
                hwnd,
                null(),
            ) as u32;
            PostMessageW(hwnd, WM_NULL, 0, 0);
            DestroyMenu(menu);
            clicked
        }
    }

    pub fn monitor_list(_: &egui::Context) -> Vec<Monitor> {
        let mut list = Vec::new();
        // EnumDisplayMonitors invokes the callback synchronously with the live stack vector.
        unsafe {
            EnumDisplayMonitors(
                null_mut(),
                null(),
                Some(collect),
                (&mut list) as *mut Vec<Monitor> as LPARAM,
            );
        }
        list.sort_by_key(|m: &Monitor| m.work[0]);
        list
    }
    unsafe extern "system" fn collect(h: HMONITOR, _: HDC, _: *mut RECT, data: LPARAM) -> i32 {
        let mut info = MONITORINFOEXW::default();
        info.monitorInfo.cbSize = std::mem::size_of::<MONITORINFOEXW>() as u32;
        if unsafe { GetMonitorInfoW(h, &mut info.monitorInfo) } == 0 {
            return 1;
        }
        let mut x = 96;
        let mut y = 96;
        unsafe {
            GetDpiForMonitor(h, MDT_EFFECTIVE_DPI, &mut x, &mut y);
        }
        let id = String::from_utf16_lossy(
            &info.szDevice[..info
                .szDevice
                .iter()
                .position(|s| *s == 0)
                .unwrap_or(info.szDevice.len())],
        );
        let rc = info.monitorInfo.rcWork;
        unsafe { &mut *(data as *mut Vec<Monitor>) }.push(Monitor {
            id,
            dpi: x.max(96),
            work: [rc.left, rc.top, rc.right, rc.bottom],
            primary: info.monitorInfo.dwFlags & 1 != 0,
        });
        1
    }
    pub fn bounds(frame: &eframe::Frame, _: &egui::Context) -> Option<Bounds> {
        let hwnd = hwnd(frame)?;
        let mut rect = RECT::default();
        // Never persist the minimized sentinel rectangle or a maximized work area.
        unsafe {
            if IsIconic(hwnd) != 0 || IsZoomed(hwnd) != 0 || GetWindowRect(hwnd, &mut rect) == 0 {
                return None;
            }
        }
        Some([rect.left, rect.top, rect.right, rect.bottom])
    }
    pub fn place(frame: &eframe::Frame, _: &egui::Context, [l, t, r, b]: Bounds) -> bool {
        let Some(hwnd) = hwnd(frame) else {
            return false;
        };
        unsafe {
            if IsZoomed(hwnd) != 0 {
                ShowWindow(hwnd, SW_SHOWNOACTIVATE);
            }
            SetWindowPos(
                hwnd,
                null_mut(),
                l,
                t,
                r - l,
                b - t,
                SWP_NOACTIVATE | SWP_NOOWNERZORDER | SWP_NOZORDER,
            ) != 0
        }
    }
    pub fn full_screen(frame: &eframe::Frame, m: &Monitor) -> bool {
        unsafe {
            let mut mode = 0;
            if SHQueryUserNotificationState(&mut mode) == 0
                && matches!(mode, QUNS_RUNNING_D3D_FULL_SCREEN | QUNS_PRESENTATION_MODE)
            {
                return true;
            }
            let active = GetForegroundWindow();
            if active.is_null() || Some(active) == hwnd(frame) {
                return false;
            }
            if IsZoomed(active) != 0 {
                return false;
            }
            let mut bounds = RECT::default();
            if GetWindowRect(active, &mut bounds) == 0 {
                return false;
            }
            let [left, top, right, bottom] = m.work;
            bounds.left <= left
                && bounds.top <= top
                && bounds.right >= right
                && bounds.bottom >= bottom
        }
    }
    pub fn protect(bytes: &[u8], encrypt: bool) -> io::Result<Vec<u8>> {
        let mut data = bytes.to_vec();
        let blob = CRYPT_INTEGER_BLOB {
            cbData: data.len() as u32,
            pbData: data.as_mut_ptr(),
        };
        let mut out = CRYPT_INTEGER_BLOB::default();
        let ok = unsafe {
            if encrypt {
                CryptProtectData(
                    &blob,
                    null(),
                    null(),
                    null(),
                    null_mut(),
                    CRYPTPROTECT_UI_FORBIDDEN,
                    &mut out,
                )
            } else {
                CryptUnprotectData(
                    &blob,
                    null_mut(),
                    null(),
                    null(),
                    null_mut(),
                    CRYPTPROTECT_UI_FORBIDDEN,
                    &mut out,
                )
            }
        };
        if ok == 0 || out.pbData.is_null() {
            return Err(io::Error::last_os_error());
        }
        let result = unsafe {
            let result = std::slice::from_raw_parts(out.pbData, out.cbData as usize).to_vec();
            LocalFree(out.pbData.cast());
            result
        };
        Ok(result)
    }
    pub fn set_autostart(on: bool) -> io::Result<()> {
        let path = wide(OsStr::new(
            "Software\\Microsoft\\Windows\\CurrentVersion\\Run",
        ));
        let label = wide(OsStr::new("DesktopFeed"));
        let value: Vec<u16> = if on {
            let exe = std::env::current_exe()?;
            [
                vec![b'"' as u16],
                exe.as_os_str().encode_wide().collect(),
                vec![b'"' as u16, 0],
            ]
            .concat()
        } else {
            vec![]
        };
        unsafe {
            let mut key = null_mut();
            let status =
                RegOpenKeyExW(HKEY_CURRENT_USER, path.as_ptr(), 0, KEY_SET_VALUE, &mut key);
            if status != 0 {
                return Err(io::Error::from_raw_os_error(status as i32));
            }
            let status = if on {
                RegSetValueExW(
                    key,
                    label.as_ptr(),
                    0,
                    REG_SZ,
                    value.as_ptr().cast(),
                    (value.len() * 2) as u32,
                )
            } else {
                RegDeleteValueW(key, label.as_ptr())
            };
            RegCloseKey(key);
            if status == 0 || (!on && status == 2) {
                Ok(())
            } else {
                Err(io::Error::from_raw_os_error(status as i32))
            }
        }
    }
    pub fn single_instance() -> bool {
        let label = wide(OsStr::new("Local\\DesktopFeed-1F4338EC"));
        unsafe {
            let handle = CreateMutexW(null(), 0, label.as_ptr());
            if handle.is_null() {
                return false;
            }
            if GetLastError() == ERROR_ALREADY_EXISTS {
                CloseHandle(handle);
                return false;
            }
            // The kernel closes the one process lifetime handle on exit.
            true
        }
    }
}
pub use imp::*;
