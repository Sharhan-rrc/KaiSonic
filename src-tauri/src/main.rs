#![windows_subsystem = "windows"]
#[cfg(windows)]
mod backdrop;
mod library;
mod audio;
mod detect;
mod tags;
mod opus_source;
mod providers;
use serde_json::Value;
use std::{
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
};
use tauri::{
    AppHandle, Emitter, LogicalSize, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
    WindowEvent,
};

struct Session {
    root: PathBuf,
    state: Mutex<Value>,
    island: AtomicBool,
    minimized: AtomicBool,
}
#[tauri::command]
fn legacy_preferences(window: WebviewWindow, session: tauri::State<'_, Session>) -> Result<Option<std::collections::HashMap<String, String>>, String> {
    if window.label() != "main" { return Err("Main window only".into()); }
    let file = session.root.join("legacy-migration").join("preferences.json");
    if !file.exists() { return Ok(None); }
    let data = std::fs::read(file).map_err(|e| e.to_string())?;
    serde_json::from_slice(&data).map(Some).map_err(|e| e.to_string())
}
#[tauri::command]
fn snapshot(session: tauri::State<'_, Session>) -> Value {
    session.state.lock().unwrap().clone()
}
fn glass(value: &Value, kind: &str) -> bool {
    let surface = &value["surfaces"][kind];
    surface["glass"].as_bool().unwrap_or(true)
        && surface["transparency"].as_u64().unwrap_or(50) < 100
}
// A CSS border radius cannot clip the native Acrylic rectangle. Shape the actual HWND.
#[cfg(windows)]
fn round_window(w:&WebviewWindow){
    use std::ffi::c_void;
    #[link(name="gdi32")]
    extern "system" {
        fn CreateRoundRectRgn(left:i32,top:i32,right:i32,bottom:i32,ellipse_width:i32,ellipse_height:i32)->*mut c_void;
        fn DeleteObject(object:*mut c_void)->i32;
    }
    #[link(name="user32")]
    extern "system" {fn SetWindowRgn(hwnd:*mut c_void,region:*mut c_void,redraw:i32)->i32;}
    if let (Ok(hwnd),Ok(size),Ok(scale))=(w.hwnd(),w.outer_size(),w.scale_factor()){
        let diameter=(44.0*scale).round() as i32;
        unsafe {
            let region=CreateRoundRectRgn(0,0,size.width as i32+1,size.height as i32+1,diameter,diameter);
            if !region.is_null()&&SetWindowRgn(hwnd.0 as *mut c_void,region,1)==0{let _=DeleteObject(region);}
        }
    }
}
#[cfg(not(windows))]
fn round_window(_w:&WebviewWindow){}
#[cfg(windows)]
fn rounded_region_ok(w:&WebviewWindow)->bool{
    use std::ffi::c_void;
    #[link(name="gdi32")]
    extern "system" {fn CreateRectRgn(l:i32,t:i32,r:i32,b:i32)->*mut c_void;fn PtInRegion(region:*mut c_void,x:i32,y:i32)->i32;fn DeleteObject(object:*mut c_void)->i32;}
    #[link(name="user32")]
    extern "system" {fn GetWindowRgn(hwnd:*mut c_void,region:*mut c_void)->i32;}
    if let (Ok(hwnd),Ok(size))=(w.hwnd(),w.outer_size()){
        unsafe{let region=CreateRectRgn(0,0,0,0);if region.is_null(){return false}let ok=GetWindowRgn(hwnd.0 as *mut c_void,region)>0&&PtInRegion(region,0,0)==0&&PtInRegion(region,size.width as i32/2,size.height as i32/2)!=0;let _=DeleteObject(region);ok}
    }else{false}
}
#[cfg(not(windows))]
fn rounded_region_ok(_w:&WebviewWindow)->bool{true}
fn apply_finish(w: &WebviewWindow, enabled: bool) {
    // Whole-HWND Acrylic paints outside a CSS/HRGN clip. Use a clipped compositor
    // visual behind WebView2 instead; unsupported systems retain the CSS tint.
    let _ = w.set_effects(None);
    #[cfg(windows)]
    backdrop::apply(w, enabled);
    round_window(w);
}
fn test_trace(app: &AppHandle, text: &str) {
    if !test_mode() { return; }
    use std::io::Write;
    let path = app.state::<Session>().root.join("window-trace.log");
    if let Ok(mut file) = std::fs::OpenOptions::new().create(true).append(true).open(path) {
        let _=writeln!(file, "{text}");
    }
}
fn close(app: &AppHandle, label: &str) {
    test_trace(app, &format!("close {label}"));
    if let Some(w) = app.get_webview_window(label) {
        let _ = w.destroy();
    }
}
fn compact(app: &AppHandle, kind: &str) -> tauri::Result<()> {
    test_trace(app, &format!("open {kind}"));
    if let Some(w) = app.get_webview_window(kind) {
        return w.show();
    }
    let mini = kind == "mini";
    let (width, height) = if mini { (364., 352.) } else { (312., 120.) };
    let session = app.state::<Session>();
    let mut builder = WebviewWindowBuilder::new(
        app,
        kind,
        WebviewUrl::App(format!("index.html?view={kind}").into()),
    )
    .title(if mini {
        "KaiSonic Mini Player"
    } else {
        "KaiSonic Floating Island"
    })
    .on_navigation(local_page)
    .on_new_window(|_, _| tauri::webview::NewWindowResponse::Deny)
    .data_directory(session.root.join("webview"))
    .inner_size(width, height)
    .transparent(true)
    .background_color(tauri::window::Color(0, 0, 0, 0))
    .decorations(false)
    .shadow(false)
    .resizable(false)
    .always_on_top(true)
    .skip_taskbar(!mini)
    .focused(mini)
    .visible(false);
    if let Some(monitor) = app
        .get_webview_window("main")
        .and_then(|w| w.current_monitor().ok().flatten())
    {
        let area = monitor.work_area();
        let scale = monitor.scale_factor();
        let x = (area.position.x as f64 + area.size.width as f64) / scale - width - 20.;
        let y = (area.position.y as f64 + area.size.height as f64) / scale - height - 20.;
        builder = builder.position(x, y);
    }
    let w = builder.build().map_err(|e| {test_trace(app,&format!("build {kind}: {e}")); e})?;
    test_trace(app, &format!("built {kind}"));
    apply_finish(&w, glass(&session.state.lock().unwrap(), kind));
    let position_file=session.root.join(format!("{kind}-position.json"));
    if let Some([x,y])=std::fs::read(&position_file).ok().and_then(|b|serde_json::from_slice::<[i32;2]>(&b).ok()){
        if w.available_monitors().unwrap_or_default().iter().any(|m|{
            let a=m.work_area();
            x>=a.position.x && y>=a.position.y && (x as f64+width*m.scale_factor())<=a.position.x as f64+a.size.width as f64 && (y as f64+height*m.scale_factor())<=a.position.y as f64+a.size.height as f64
        }){let _=w.set_position(tauri::PhysicalPosition::new(x,y));}
    }
    let resized=w.clone();
    w.on_window_event(move|event|{
        if let WindowEvent::Moved(p)=event{
            if resized.is_visible().unwrap_or(false){let _=std::fs::write(&position_file,format!("[{},{}]",p.x,p.y));}
        }
        if matches!(event,WindowEvent::Resized(_)|WindowEvent::ScaleFactorChanged{..}){
            round_window(&resized);
            #[cfg(windows)] backdrop::resize(&resized);
        }
        #[cfg(windows)]
        if matches!(event,WindowEvent::Destroyed){backdrop::remove(resized.label());}
    });
    w.show()?;
    round_window(&w);
    Ok(())
}
#[tauri::command]
async fn player(
    app: AppHandle,
    window: WebviewWindow,
    action: String,
    value: Value,
) -> Result<Value, String> {
    let session = app.state::<Session>();
    let main = app
        .get_webview_window("main")
        .ok_or("Main window missing")?;
    let label = window.label();
    if action!="publish" {test_trace(&app,&format!("{label}: {action}"));}
    match (label, action.as_str()) {
        ("main", "publish") => {
            let (mini_changed, island_changed) = {
                let mut last = session.state.lock().map_err(|e| e.to_string())?;
                let changed = (
                    glass(&last, "mini") != glass(&value, "mini"),
                    glass(&last, "island") != glass(&value, "island"),
                );
                *last = value.clone();
                changed
            };
            for (kind, changed) in [("mini", mini_changed), ("island", island_changed)] {
                if let Some(w) = app.get_webview_window(kind) {
                    if changed {
                        apply_finish(&w, glass(&value, kind))
                    }
                    let _ = w.emit_to(kind, "snapshot", &value);
                }
            }
        }
        ("main","reset_positions")=>{for kind in ["mini","island"]{let _=std::fs::remove_file(session.root.join(format!("{kind}-position.json")));}},
        ("main", "enabled") => session
            .island
            .store(value.as_bool().unwrap_or(true), Ordering::Relaxed),
        // Co-display is retained only for isolated automated theme tests.
        ("main", "mini") if test_mode() => compact(&app, "mini").map_err(|e| e.to_string())?,
        ("main", "minimize_test") if test_mode() => main.minimize().map_err(|e|e.to_string())?,
        ("mini" | "island", "bounds_test") if test_mode() => {
            let pos=window.outer_position().map_err(|e|e.to_string())?;
            let size=window.outer_size().map_err(|e|e.to_string())?;
            return Ok(serde_json::json!({"x":pos.x,"y":pos.y,"width":size.width,"height":size.height}));
        }
        ("mini" | "island", "visibility_test") if test_mode() => {
            if value.as_bool()==Some(true){window.show()}else{window.hide()}.map_err(|e|e.to_string())?;
        }
        ("mini" | "island", "region_test") if test_mode() => {
            if !rounded_region_ok(&window){return Err("Native window region is not rounded".into())}
        }
        ("island", "mini") => {
            compact(&app,"mini").map_err(|e|e.to_string())?;
            close(&app,"island");
        }
        ("mini", "island") => {
            // Create the destination while the existing compact window still owns its IPC call.
            compact(&app, "island").map_err(|e| e.to_string())?;
            close(&app, "mini");
            session.minimized.store(true, Ordering::Relaxed);
            main.minimize().map_err(|e| e.to_string())?;
        }
        ("island", "expand") => {
            let expanded = value.as_bool() == Some(true);
            let (w, h) = if expanded { (344., 285.) } else { (312., 120.) };
            if let (Ok(pos), Ok(size), Ok(scale)) = (
                window.outer_position(),
                window.outer_size(),
                window.scale_factor(),
            ) {
                let x = (pos.x as f64 + size.width as f64) / scale - w;
                let y = (pos.y as f64 + size.height as f64) / scale - h;
                let _ = window.set_position(tauri::LogicalPosition::new(x, y));
            }
            window
                .set_size(LogicalSize::new(w, h))
                .map_err(|e| e.to_string())?;
        }
        ("mini" | "island", "restore") => {
            let _ = main.unminimize();
            let _ = main.show();
            let _ = main.set_focus();
            session.minimized.store(false,Ordering::Relaxed);
            close(&app, "mini");
            close(&app, "island");
        }
        ("mini" | "island", "close") => close(&app, label),
        ("mini" | "island", "command") => {
            let kind = value["type"].as_str().ok_or("Invalid player command")?;
            let command = match kind {
                "toggle" | "next" | "previous" | "mute" | "shuffle" | "repeat" => serde_json::json!({"type":kind}),
                "seek" | "volume" => {
                    let max = if kind == "volume" { 1.0 } else { 1e9 };
                    let amount = value["value"].as_f64().ok_or("Invalid player value")?;
                    serde_json::json!({"type":kind,"value":amount.clamp(0.0,max)})
                },
                _ => return Err("Invalid player command".into()),
            };
            app.emit_to("main", "command", command).map_err(|e| e.to_string())?;
        },
        _ => return Err("Invalid player action".into()),
    }
    Ok(Value::Null)
}
fn test_mode() -> bool {
    cfg!(debug_assertions) && std::env::var_os("KAISONIC_RUST_TEST").is_some()
}

fn local_page(url: &tauri::Url) -> bool {
    matches!((url.scheme(), url.host_str()), ("tauri", Some("localhost")) | ("http" | "https", Some("tauri.localhost")))
        && url.port().is_none() && url.username().is_empty() && url.password().is_none()
        && matches!(url.path(), "/" | "/index.html")
}

fn profile_root() -> std::io::Result<PathBuf> {
    #[cfg(not(debug_assertions))]
    {
        let exe = std::env::current_exe()?;
        Ok(exe.parent().ok_or_else(|| std::io::Error::other("Missing executable folder"))?.join("KaiSonic Data"))
    }
    #[cfg(debug_assertions)]
    {
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .unwrap()
        .join(".runtime");
    let root = if test_mode() {
        { let base=root.join("rust-smoke"); match std::env::var("KAISONIC_RUST_TEST_PROFILE") { Ok(name) if name.starts_with("session-") && name.chars().all(|c|c.is_ascii_alphanumeric()||c=='-') => base.join(name), _=>base } }
    } else {
        root
    };
    Ok(root)
    }
}

fn main() {
    let root = match profile_root() {
        Ok(root) => root,
        Err(error) => {
            rfd::MessageDialog::new().set_level(rfd::MessageLevel::Error).set_title("Cannot locate KaiSonic data folder")
                .set_description(error.to_string()).show();
            return;
        }
    };
    let db=match library::Database::open(&root){
        Ok(db)=>db,
        Err(error)=>{
            rfd::MessageDialog::new().set_level(rfd::MessageLevel::Error).set_title("KaiSonic database could not open")
                .set_description(format!("Your existing library files have not been deleted. Reconnect the drive or check the database before retrying.\n\n{error}")).show();
            return;
        }
    };
    tauri::Builder::default()
        .manage(db)
        .manage(Session {
            root: root.clone(),
            state: Mutex::new(Value::Null),
            island: AtomicBool::new(true),
            minimized: AtomicBool::new(false),
        })
        .invoke_handler(tauri::generate_handler![detect::identify,detect::cancel_identify,library::locate_recording,providers::check_source,providers::song_suggestions,providers::open_catalog,library::edit_details,audio::outputs,library::cancel_scan,library::recovery::backups,tags::cover,library::library, library::music_state, player, snapshot, legacy_preferences, audio::audio_control, audio::audio_status, providers::provider_search, providers::provider_register, providers::provider_resolve, library::wishlist])
        .setup(move |app| {
            app.manage(audio::AudioEngine::spawn(app.handle().clone()));
            let window =
                WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                    .title("KaiSonic")
                    .on_navigation(local_page)
                    .on_new_window(|_, _| tauri::webview::NewWindowResponse::Deny)
                    .data_directory(root.join("webview"))
                    .inner_size(1220., 800.)
                    .min_inner_size(720., 560.)
                    .build()?;
            let handle = app.handle().clone();
            window.on_window_event(move |event| {
                let state = handle.state::<Session>();
                match event {
                    WindowEvent::Destroyed => handle.exit(0),
                    WindowEvent::Resized(_) | WindowEvent::Focused(true) => {
                        if let Some(main) = handle.get_webview_window("main") {
                            let minimized = main.is_minimized().unwrap_or(false);
                            if minimized { detect::cancel(); }
                            test_trace(&handle,&format!("main event minimized={minimized}"));
                            if minimized != state.minimized.swap(minimized, Ordering::Relaxed) {
                                let app = handle.clone();
                                tauri::async_runtime::spawn(async move {
                                    let session=app.state::<Session>();
                                    if minimized && session.minimized.load(Ordering::Relaxed)
                                        && session.island.load(Ordering::Relaxed)
                                        && app.get_webview_window("mini").is_none()
                                        && app.get_webview_window("island").is_none()
                                    {
                                        let _ = compact(&app, "mini");
                                    } else if !minimized && !session.minimized.load(Ordering::Relaxed) {
                                        close(&app, "mini");
                                        close(&app, "island");
                                    }
                                });
                            }
                        }
                    }
                    _ => {}
                }
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Start KaiSonic");
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn navigation_is_limited_to_bundled_player_pages() {
        for address in ["http://tauri.localhost/", "tauri://localhost/index.html?view=mini", "https://tauri.localhost/index.html?view=island"] {
            assert!(local_page(&tauri::Url::parse(address).unwrap()));
        }
        for address in ["https://example.org/", "file:///music.wav", "http://tauri.localhost/other.html", "http://tauri.localhost:4000/"] {
            assert!(!local_page(&tauri::Url::parse(address).unwrap()));
        }
    }
    #[test]
    fn clear_and_glass_are_independent() {
        let mut state = serde_json::json!({"surfaces":{"mini":{"glass":true,"transparency":42},"island":{"glass":false,"transparency":60}}});
        assert!(glass(&state, "mini"));
        assert!(!glass(&state, "island"));
        state["surfaces"]["mini"]["transparency"] = serde_json::json!(100);
        assert!(!glass(&state, "mini"));
    }
}
