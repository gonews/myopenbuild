//! The setup's window: one task dialog whose pages follow each other, as Windows' own setups
//! look. Install (with "Create a desktop shortcut"), a folder choice with the shell's picker,
//! "is running" when a copy runs from the install, Installing with a marquee while a thread
//! installs, then Installed (with "Launch") or what went wrong.
// Task dialogs are Win32; each block says what it relies on.
#![allow(unsafe_code)]

use std::ffi::c_void;
use std::os::windows::ffi::OsStringExt;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use windows_sys::Win32::Foundation::{HWND, LPARAM, RPC_E_CHANGED_MODE, S_FALSE, S_OK, WPARAM};
use windows_sys::Win32::System::Com::{CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED, CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize};
use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
use windows_sys::Win32::UI::Controls::{
    TASKDIALOG_BUTTON, TASKDIALOGCONFIG, TDCBF_CANCEL_BUTTON, TDCBF_CLOSE_BUTTON, TDE_CONTENT, TDE_FOOTER, TDF_ALLOW_DIALOG_CANCELLATION,
    TDF_CALLBACK_TIMER, TDF_SHOW_MARQUEE_PROGRESS_BAR, TDF_VERIFICATION_FLAG_CHECKED, TDM_ENABLE_BUTTON, TDM_NAVIGATE_PAGE,
    TDM_SET_ELEMENT_TEXT, TDM_SET_PROGRESS_BAR_MARQUEE, TDN_BUTTON_CLICKED, TDN_CREATED, TDN_NAVIGATED, TDN_TIMER, TDN_VERIFICATION_CLICKED,
    TD_ERROR_ICON, TaskDialogIndirect,
};
use windows_sys::Win32::UI::Shell::{FOS_FORCEFILESYSTEM, FOS_PATHMUSTEXIST, FOS_PICKFOLDERS, FileOpenDialog, SIGDN_FILESYSPATH};
use windows_sys::Win32::UI::WindowsAndMessaging::{IDCANCEL, SendMessageW};
use windows_sys::core::{BOOL, GUID, HRESULT, IUnknown_Vtbl, PCWSTR, PWSTR};

use win_install::{InstallLocation, Product};

use crate::install::{self, Args};

const INSTALL: i32 = 100;
const CLOSE_AND_INSTALL: i32 = 101;
const FINISH: i32 = 102;
const BROWSE: i32 = 103;
const INSTALL_DIR: i32 = 104;

#[derive(Clone, Copy, PartialEq, Eq)]
enum Stage {
    Welcome,
    Directory,
    Running,
    Installing,
    Done,
    Failed,
}

/// One page: its config, and the strings and buttons it points at.
struct Page {
    config: TASKDIALOGCONFIG,
    _strings: Vec<Vec<u16>>,
    _buttons: Vec<TASKDIALOG_BUTTON>,
}

struct Text<'a> {
    instruction: &'a str,
    content: &'a str,
    footer: &'a str,
    verification: &'a str,
}

fn page(p: &Product, text: Text, buttons: &[(i32, &str)], common: i32, flags: i32, error: bool) -> Page {
    // The title, the four texts and one label per button.
    let mut strings = Vec::with_capacity(5 + buttons.len());
    let mut keep = |s: &str| -> PCWSTR {
        if s.is_empty() {
            return std::ptr::null();
        }
        let wide = wide(s);
        let ptr = wide.as_ptr();
        strings.push(wide);
        ptr
    };
    let title = keep(&format!("{} Setup", p.name()));
    let (instruction, content, footer, verification) = (keep(text.instruction), keep(text.content), keep(text.footer), keep(text.verification));
    let buttons: Vec<TASKDIALOG_BUTTON> = buttons.iter().map(|&(id, label)| TASKDIALOG_BUTTON { nButtonID: id, pszButtonText: keep(label) }).collect();
    // SAFETY: a zeroed config is the documented default for every field not set below.
    let mut config: TASKDIALOGCONFIG = unsafe { std::mem::zeroed() };
    config.cbSize = std::mem::size_of::<TASKDIALOGCONFIG>() as u32;
    // SAFETY: this executable's module, whose icon resource 1 is the app's icon.
    config.hInstance = unsafe { GetModuleHandleW(std::ptr::null()) };
    config.dwFlags = flags;
    config.dwCommonButtons = common;
    config.pszWindowTitle = title;
    // MAKEINTRESOURCE(1): the exe's icon.
    config.Anonymous1.pszMainIcon = if error { TD_ERROR_ICON } else { std::ptr::without_provenance(1) };
    config.pszMainInstruction = instruction;
    config.pszContent = content;
    config.pszFooter = footer;
    config.pszVerificationText = verification;
    config.cButtons = buttons.len() as u32;
    config.pButtons = buttons.as_ptr();
    config.nDefaultButton = buttons.first().map_or(0, |b| b.nButtonID);
    config.pfCallback = Some(callback);
    Page { config, _strings: strings, _buttons: buttons }
}

/// One NUL-terminated UTF-16 copy of `s`. One allocation: UTF-16 never takes more units than
/// UTF-8 takes bytes, plus the NUL.
fn wide(s: &str) -> Vec<u16> {
    let mut wide = Vec::with_capacity(s.len() + 1);
    wide.extend(s.encode_utf16());
    wide.push(0);
    wide
}

struct Wizard<'a> {
    p: &'a Product,
    location: InstallLocation,
    args: &'a Args,
    stage: Stage,
    desktop: bool,
    launch: bool,
    result: Arc<Mutex<Option<Result<(), String>>>>,
    pages: Vec<(Stage, Page)>,
}

impl Wizard<'_> {
    fn go(&mut self, hwnd: HWND, stage: Stage) {
        self.stage = stage;
        let me = self as *mut Wizard as isize;
        let Some((_, page)) = self.pages.iter_mut().find(|(s, _)| *s == stage) else { return };
        page.config.lpCallbackData = me;
        // SAFETY: the page's config, and everything it points at, lives in `self.pages` for the
        // rest of the dialog.
        unsafe { SendMessageW(hwnd, TDM_NAVIGATE_PAGE as u32, 0, &page.config as *const TASKDIALOGCONFIG as LPARAM) };
    }

    /// Installs on a thread of its own; the page's timer picks up the result.
    fn start(&self) {
        let (p, location, desktop, result) = (self.p.clone(), self.location.clone(), self.desktop, self.result.clone());
        let log = self.args.log.clone();
        std::thread::spawn(move || {
            let args = Args { log, ..Args::default() };
            let done = install::install(&p, &location, desktop, false, &|line| args.log(line));
            if let Err(e) = &done {
                args.log(&format!("couldn't install: {e}"));
            }
            *result.lock().unwrap_or_else(|e| e.into_inner()) = Some(done);
        });
    }

    fn failed(&mut self, error: &str) {
        let text = Text { instruction: &format!("Couldn't install {}", self.p.name()), content: error, footer: "", verification: "" };
        let failed = page(self.p, text, &[], TDCBF_CLOSE_BUTTON, TDF_ALLOW_DIALOG_CANCELLATION, true);
        self.pages.retain(|(s, _)| *s != Stage::Failed);
        self.pages.push((Stage::Failed, failed));
    }

    /// Shows the chosen folder on the Directory page. The dialog copies both strings (MSDN's own
    /// example passes a temporary literal), so they only need to live through the calls.
    fn show_location(&self, hwnd: HWND) {
        let content = wide(&self.location.root().display().to_string());
        let footer = wide(&directory_footer(self.location.root()));
        // SAFETY: messages to the dialog that sent this notification; each NUL-terminated string
        // lives through its call.
        unsafe {
            SendMessageW(hwnd, TDM_SET_ELEMENT_TEXT as u32, TDE_CONTENT as WPARAM, content.as_ptr() as LPARAM);
            SendMessageW(hwnd, TDM_SET_ELEMENT_TEXT as u32, TDE_FOOTER as WPARAM, footer.as_ptr() as LPARAM);
        }
    }

    /// Shows why a browsed folder can't be used; the chosen folder stays as it was, still named
    /// by the footer.
    fn location_error(&self, hwnd: HWND, error: &str) {
        let content = wide(error);
        // SAFETY: as `show_location`.
        unsafe { SendMessageW(hwnd, TDM_SET_ELEMENT_TEXT as u32, TDE_CONTENT as WPARAM, content.as_ptr() as LPARAM) };
    }
}

/// The Directory page's footer: where it installs, and that it stays the user's own.
fn directory_footer(root: &Path) -> String {
    format!("Installs in {} for your Windows account only.", root.display())
}

unsafe extern "system" fn callback(hwnd: HWND, msg: u32, wparam: WPARAM, _: LPARAM, data: isize) -> HRESULT {
    if data == 0 {
        return S_OK;
    }
    // SAFETY: `data` is the `Wizard` `run` passed, alive while its modal dialog runs.
    let w = unsafe { &mut *(data as *mut Wizard) };
    match msg as i32 {
        TDN_CREATED => w.args.log(&format!("window created {} µs after the process started", since_start_us())),
        TDN_VERIFICATION_CLICKED => match w.stage {
            Stage::Welcome => w.desktop = wparam != 0,
            Stage::Done => w.launch = wparam != 0,
            _ => {}
        },
        TDN_BUTTON_CLICKED => match (w.stage, wparam as i32) {
            (Stage::Welcome, INSTALL) => {
                w.go(hwnd, Stage::Directory);
                return S_FALSE;
            }
            (Stage::Directory, BROWSE) => {
                if let Some(chosen) = browse_folder(hwnd) {
                    match InstallLocation::resolve(w.p, Some(&chosen), false) {
                        Ok(Some(location)) => {
                            w.location = location;
                            w.show_location(hwnd);
                        }
                        // A bad folder keeps the old one; the footer still names it.
                        Err(e) => w.location_error(hwnd, &e),
                        Ok(None) => {}
                    }
                }
                return S_FALSE;
            }
            (Stage::Directory, INSTALL_DIR) => {
                let next = if w.location.running() { Stage::Running } else { Stage::Installing };
                w.go(hwnd, next);
                return S_FALSE;
            }
            (Stage::Running, CLOSE_AND_INSTALL) => {
                w.go(hwnd, Stage::Installing);
                return S_FALSE;
            }
            // Nothing stops an install halfway.
            (Stage::Installing, _) => return S_FALSE,
            _ => {}
        },
        TDN_NAVIGATED if w.stage == Stage::Installing => {
            // SAFETY: messages to the dialog that sent this notification.
            unsafe {
                SendMessageW(hwnd, TDM_SET_PROGRESS_BAR_MARQUEE as u32, 1, 0);
                SendMessageW(hwnd, TDM_ENABLE_BUTTON as u32, IDCANCEL as WPARAM, 0);
            }
            w.start();
        }
        TDN_TIMER if w.stage == Stage::Installing => {
            let done = w.result.lock().unwrap_or_else(|e| e.into_inner()).take();
            match done {
                Some(Ok(())) => {
                    w.launch = true;
                    // Windows' check of the new exe, while the person reads the last page.
                    install::first_start(w.location.root(), &w.args.log);
                    w.go(hwnd, Stage::Done);
                }
                Some(Err(e)) => {
                    w.failed(&e);
                    w.go(hwnd, Stage::Failed);
                }
                None => {}
            }
        }
        _ => {}
    }
    S_OK
}

/// Runs the pages; the exit code is 0 once installed, 1 when it failed, 2 when cancelled.
pub fn run(p: &Product, location: InstallLocation, args: &Args) -> i32 {
    let name = p.name();
    let root = location.root().display().to_string();
    let footer = format!("Installs in {root}");
    let welcome = page(
        p,
        Text {
            instruction: &format!("Install {name}"),
            content: &format!("Version {}, for your Windows account only. No administrator rights needed.", p.version()),
            footer: &footer,
            verification: "Create a desktop shortcut",
        },
        &[(INSTALL, "Install")],
        TDCBF_CANCEL_BUTTON,
        TDF_ALLOW_DIALOG_CANCELLATION | TDF_VERIFICATION_FLAG_CHECKED,
        false,
    );
    let directory = page(
        p,
        Text {
            instruction: &format!("Choose where to install {name}"),
            content: &root,
            footer: &directory_footer(location.root()),
            verification: "",
        },
        &[(BROWSE, "Browse…"), (INSTALL_DIR, "Install")],
        TDCBF_CANCEL_BUTTON,
        TDF_ALLOW_DIALOG_CANCELLATION,
        false,
    );
    let running = page(
        p,
        Text {
            instruction: &format!("{name} is running"),
            content: "Setup closes it to install this version. Your windows open where they were the next time you start it.",
            footer: "",
            verification: "",
        },
        &[(CLOSE_AND_INSTALL, "Close and install")],
        TDCBF_CANCEL_BUTTON,
        TDF_ALLOW_DIALOG_CANCELLATION,
        false,
    );
    let installing = page(
        p,
        Text { instruction: &format!("Installing {name}…"), content: "This takes a few seconds.", footer: "", verification: "" },
        &[],
        TDCBF_CANCEL_BUTTON,
        TDF_SHOW_MARQUEE_PROGRESS_BAR | TDF_CALLBACK_TIMER,
        false,
    );
    let done = page(
        p,
        Text {
            instruction: &format!("{name} is installed"),
            content: "Find it in the Start menu.",
            footer: "",
            verification: &format!("Launch {name}"),
        },
        &[(FINISH, "Finish")],
        0,
        TDF_ALLOW_DIALOG_CANCELLATION | TDF_VERIFICATION_FLAG_CHECKED,
        false,
    );
    let mut wizard = Wizard {
        p,
        location,
        args,
        stage: Stage::Welcome,
        desktop: true,
        launch: false,
        result: Arc::default(),
        pages: vec![(Stage::Welcome, welcome), (Stage::Directory, directory), (Stage::Running, running), (Stage::Installing, installing), (Stage::Done, done)],
    };
    let me = &mut wizard as *mut Wizard as isize;
    let mut first = wizard.pages[0].1.config;
    first.lpCallbackData = me;
    let mut verified: BOOL = 0;
    // SAFETY: the config and the wizard it hands the callback outlive the modal call.
    unsafe { TaskDialogIndirect(&first, std::ptr::null_mut(), std::ptr::null_mut(), &mut verified) };
    match wizard.stage {
        Stage::Done if wizard.launch => install::launch(wizard.location.root(), args),
        Stage::Done => 0,
        Stage::Failed => 1,
        _ => 2,
    }
}

/// IFileOpenDialog's IID (`shobjidl.h`); windows-sys ships the class GUID but not this one.
const IID_FILE_OPEN_DIALOG: GUID = GUID::from_u128(0xd57c7288_d4ad_4768_be02_9d969532d960);

/// The IFileOpenDialog vtable slots this setup calls, in `shobjidl.h` order; the rest stay
/// opaque. The layout is the one Rune's own COM layer pins (rune-host `win_com/shell.rs`).
#[repr(C)]
struct FileDialogVtbl {
    base: IUnknown_Vtbl,
    show: unsafe extern "system" fn(*mut c_void, HWND) -> HRESULT,
    _before_options: [*const c_void; 5],
    set_options: unsafe extern "system" fn(*mut c_void, u32) -> HRESULT,
    get_options: unsafe extern "system" fn(*mut c_void, *mut u32) -> HRESULT,
    _before_title: [*const c_void; 6],
    set_title: unsafe extern "system" fn(*mut c_void, PCWSTR) -> HRESULT,
    _before_result: [*const c_void; 2],
    get_result: unsafe extern "system" fn(*mut c_void, *mut *mut c_void) -> HRESULT,
    _tail: [*const c_void; 8],
}

/// The IShellItem vtable slots this setup calls.
#[repr(C)]
struct ShellItemVtbl {
    base: IUnknown_Vtbl,
    _before_name: [*const c_void; 2],
    get_display_name: unsafe extern "system" fn(*mut c_void, i32, *mut PWSTR) -> HRESULT,
    _tail: [*const c_void; 2],
}

const _: () = {
    use std::mem::{offset_of, size_of};
    const P: usize = size_of::<usize>();
    assert!(size_of::<FileDialogVtbl>() == 29 * P);
    assert!(offset_of!(FileDialogVtbl, show) == 3 * P);
    assert!(offset_of!(FileDialogVtbl, set_options) == 9 * P);
    assert!(offset_of!(FileDialogVtbl, get_options) == 10 * P);
    assert!(offset_of!(FileDialogVtbl, set_title) == 17 * P);
    assert!(offset_of!(FileDialogVtbl, get_result) == 20 * P);
    assert!(size_of::<ShellItemVtbl>() == 8 * P);
    assert!(offset_of!(ShellItemVtbl, get_display_name) == 5 * P);
};

/// One owned COM reference; `IUnknown::Release` runs when it drops.
struct Com(*mut c_void);

impl Com {
    /// SAFETY: the pointer must be a live COM object whose vtable is `V`.
    unsafe fn vtbl<V>(&self) -> &V {
        // SAFETY: a COM object's first field is a pointer to its vtable.
        unsafe { &*(*(self.0 as *mut *const V)) }
    }
}

impl Drop for Com {
    fn drop(&mut self) {
        // SAFETY: every `Com` owns one reference taken by CoCreateInstance or GetResult; the
        // vtable's third slot is IUnknown::Release.
        unsafe {
            let vtbl = *(self.0 as *mut *const IUnknown_Vtbl);
            ((*vtbl).Release)(self.0);
        }
    }
}

/// The shell's folder picker over the dialog's window. `None` when the person cancels or the
/// picker fails; the wizard keeps its current folder either way.
fn browse_folder(hwnd: HWND) -> Option<PathBuf> {
    // SAFETY: an STA for the modal picker. A thread already in another apartment keeps it
    // (RPC_E_CHANGED_MODE) and the picker still runs; only an init we own is uninit'd below.
    let init = unsafe { CoInitializeEx(std::ptr::null(), COINIT_APARTMENTTHREADED as u32) };
    if init < 0 && init != RPC_E_CHANGED_MODE {
        return None;
    }
    let picked = browse_pick(hwnd);
    if init >= 0 {
        // SAFETY: balances the CoInitializeEx above that took this thread's COM reference
        // (S_OK or S_FALSE); RPC_E_CHANGED_MODE took none.
        unsafe { CoUninitialize() };
    }
    picked
}

/// The picker itself, between COM init and uninit. Every COM pointer drops before the uninit.
fn browse_pick(hwnd: HWND) -> Option<PathBuf> {
    let mut raw: *mut c_void = std::ptr::null_mut();
    // SAFETY: the out-pointer is ours; `FileOpenDialog` is the shell's picker class.
    let hr = unsafe { CoCreateInstance(&FileOpenDialog, std::ptr::null_mut(), CLSCTX_INPROC_SERVER, &IID_FILE_OPEN_DIALOG, &mut raw) };
    if hr != S_OK {
        return None;
    }
    let dialog = Com(raw);
    // SAFETY: `dialog` is the IFileOpenDialog CoCreateInstance just made.
    let vtbl = unsafe { dialog.vtbl::<FileDialogVtbl>() };
    let mut options = 0u32;
    // SAFETY: the out-pointer is ours.
    if unsafe { (vtbl.get_options)(dialog.0, &mut options) } != S_OK {
        return None;
    }
    // SAFETY: `options` came from GetOptions; the flags only narrow the picker to real folders.
    if unsafe { (vtbl.set_options)(dialog.0, options | FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM | FOS_PATHMUSTEXIST) } != S_OK {
        return None;
    }
    let title = wide("Choose install folder");
    // SAFETY: `title` is NUL-terminated and lives through the call.
    if unsafe { (vtbl.set_title)(dialog.0, title.as_ptr()) } != S_OK {
        return None;
    }
    // SAFETY: `hwnd` is the task dialog's window; Show runs its own modal loop.
    let shown = unsafe { (vtbl.show)(dialog.0, hwnd) };
    if shown != S_OK {
        // Cancel (HRESULT_FROM_WIN32(ERROR_CANCELLED)) and every failure leave the folder as it was.
        return None;
    }
    let mut item: *mut c_void = std::ptr::null_mut();
    // SAFETY: the out-pointer is ours.
    if unsafe { (vtbl.get_result)(dialog.0, &mut item) } != S_OK {
        return None;
    }
    let item = Com(item);
    // SAFETY: `item` is the IShellItem GetResult just made.
    let item_vtbl = unsafe { item.vtbl::<ShellItemVtbl>() };
    let mut name: PWSTR = std::ptr::null_mut();
    // SAFETY: the out-pointer is ours; SIGDN_FILESYSPATH asks for the filesystem path.
    if unsafe { (item_vtbl.get_display_name)(item.0, SIGDN_FILESYSPATH, &mut name) } != S_OK {
        return None;
    }
    // SAFETY: GetDisplayName returned a CoTaskMemAlloc'd NUL-terminated string; copy its units
    // into an owned path, then free it with the matching allocator. `item` and `dialog` drop
    // (Release) after this, before browse_folder's CoUninitialize.
    Some(unsafe {
        let mut len = 0;
        while *name.add(len) != 0 {
            len += 1;
        }
        let path = PathBuf::from(std::ffi::OsString::from_wide(std::slice::from_raw_parts(name, len)));
        CoTaskMemFree(name.cast());
        path
    })
}

/// Microseconds since this process was created (`GetProcessTimes`), for the log.
fn since_start_us() -> u64 {
    use windows_sys::Win32::Foundation::FILETIME;
    use windows_sys::Win32::System::SystemInformation::GetSystemTimePreciseAsFileTime;
    use windows_sys::Win32::System::Threading::{GetCurrentProcess, GetProcessTimes};
    let ticks = |f: FILETIME| (u64::from(f.dwHighDateTime) << 32) | u64::from(f.dwLowDateTime);
    let (mut created, mut exited, mut kernel, mut user, mut now) = (FILETIME::default(), FILETIME::default(), FILETIME::default(), FILETIME::default(), FILETIME::default());
    // SAFETY: the pseudo handle needs no closing; every out-pointer is ours.
    unsafe {
        GetProcessTimes(GetCurrentProcess(), &mut created, &mut exited, &mut kernel, &mut user);
        GetSystemTimePreciseAsFileTime(&mut now);
    }
    ticks(now).saturating_sub(ticks(created)) / 10
}
