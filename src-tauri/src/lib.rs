use std::sync::Mutex;

use serde::Serialize;
use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem, Submenu},
    AppHandle, Emitter, Manager, RunEvent, State,
};

#[derive(Default)]
struct PendingFiles(Mutex<Vec<String>>);

fn emit_files(app: &AppHandle, event_name: &str, files: &[String]) {
    if files.is_empty() {
        return;
    }

    let app_handle = app.clone();
    let event_name = event_name.to_string();
    let files = files.to_vec();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(500));
        let _ = app_handle.emit(&event_name, files);
    });
}

fn queue_files(app: &AppHandle, files: Vec<String>) {
    if files.is_empty() {
        return;
    }

    {
        let pending = app.state::<PendingFiles>();
        let mut queue = pending.0.lock().expect("pending files lock poisoned");
        for file in &files {
            if !queue.contains(file) {
                queue.push(file.clone());
            }
        }
    }

    emit_files(app, "cli-open", &files);
}

fn collect_cli_files() -> Vec<String> {
    std::env::args()
        .skip(1)
        .filter_map(|arg| {
            let path = std::path::PathBuf::from(&arg);
            if path.is_file() {
                Some(arg)
            } else {
                None
            }
        })
        .collect()
}

#[derive(Serialize)]
struct OpenedFile {
    file_path: String,
    file_name: String,
    content: String,
}

#[tauri::command]
fn read_markdown_file(path: String) -> Result<OpenedFile, String> {
    let file_path = std::path::PathBuf::from(&path);
    if !file_path.is_file() {
        return Err(format!("file does not exist: {path}"));
    }

    let content = std::fs::read_to_string(&file_path)
        .map_err(|err| format!("failed to read {path}: {err}"))?;
    let file_name = file_path
        .file_name()
        .and_then(|name| name.to_str())
        .ok_or_else(|| format!("failed to extract file name: {path}"))?
        .to_string();

    Ok(OpenedFile {
        file_path: path,
        file_name,
        content,
    })
}

#[tauri::command]
fn take_pending_files(pending: State<'_, PendingFiles>) -> Vec<String> {
    let mut queue = pending.0.lock().expect("pending files lock poisoned");
    std::mem::take(&mut *queue)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .manage(PendingFiles::default())
        .invoke_handler(tauri::generate_handler![take_pending_files, read_markdown_file])
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let handle = app.handle();
            let menu = Menu::new(handle)?;

            #[cfg(target_os = "macos")]
            {
                let app_submenu = Submenu::with_items(
                    handle,
                    "MD Reader",
                    true,
                    &[
                        &PredefinedMenuItem::about(handle, None, None)?,
                        &PredefinedMenuItem::separator(handle)?,
                        &PredefinedMenuItem::services(handle, None)?,
                        &PredefinedMenuItem::separator(handle)?,
                        &PredefinedMenuItem::hide(handle, None)?,
                        &PredefinedMenuItem::hide_others(handle, None)?,
                        &PredefinedMenuItem::show_all(handle, None)?,
                        &PredefinedMenuItem::separator(handle)?,
                        &PredefinedMenuItem::quit(handle, None)?,
                    ],
                )?;
                menu.append(&app_submenu)?;
            }

            let open = MenuItem::with_id(handle, "open", "開啟檔案...", true, Some("CmdOrCtrl+O"))?;
            let close = MenuItem::with_id(handle, "close", "關閉分頁", true, Some("CmdOrCtrl+W"))?;
            let reload = MenuItem::with_id(handle, "reload", "重新載入檔案", true, Some("CmdOrCtrl+R"))?;

            let file_submenu = Submenu::with_items(
                handle,
                "檔案",
                true,
                &[&open, &close, &PredefinedMenuItem::separator(handle)?, &reload],
            )?;

            let next = MenuItem::with_id(handle, "next", "下一個分頁", true, Some("CmdOrCtrl+Tab"))?;
            let prev = MenuItem::with_id(handle, "prev", "上一個分頁", true, Some("CmdOrCtrl+Shift+Tab"))?;
            let tab_submenu = Submenu::with_items(handle, "分頁", true, &[&next, &prev])?;

            menu.append(&file_submenu)?;
            menu.append(&tab_submenu)?;

            app.set_menu(menu)?;

            app.on_menu_event(move |app, event| {
                let id = event.id.as_ref();
                match id {
                    "open" => { let _ = app.emit("menu-open", ()); }
                    "close" => { let _ = app.emit("close-tab", ()); }
                    "reload" => { let _ = app.emit("reload-tab", ()); }
                    "next" => { let _ = app.emit("next-tab", ()); }
                    "prev" => { let _ = app.emit("prev-tab", ()); }
                    _ => {}
                }
            });

            queue_files(&app.handle().clone(), collect_cli_files());

            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|app, event| {
        #[cfg(target_os = "macos")]
        if let RunEvent::Opened { urls } = event {
            let files = urls
                .into_iter()
                .filter_map(|url| url.to_file_path().ok())
                .filter(|path| path.is_file())
                .map(|path| path.to_string_lossy().into_owned())
                .collect();

            queue_files(app, files);
        }
    });
}
