// The downloadable app: the site's offline build in a window of its own.
use std::sync::atomic::{AtomicUsize, Ordering};
use tauri::webview::NewWindowResponse;
use tauri::{WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;

static WINDOWS: AtomicUsize = AtomicUsize::new(0);

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let handle = app.handle().clone();
            WebviewWindowBuilder::new(app, "main", WebviewUrl::default())
                .title("nethack.app")
                .inner_size(1400.0, 900.0)
                // a link to the app's own files, such as its licences, opens in a window of the app's; any other, the browser
                .on_new_window(move |url, _| {
                    if url.scheme() == "tauri" {
                        let handle = handle.clone();
                        let path = url.path().trim_start_matches('/').to_owned();
                        tauri::async_runtime::spawn(async move {
                            let label = format!("page-{}", WINDOWS.fetch_add(1, Ordering::Relaxed));
                            let _ = WebviewWindowBuilder::new(&handle, label, WebviewUrl::App(path.into()))
                                .title("nethack.app")
                                .inner_size(900.0, 700.0)
                                .build();
                        });
                    } else {
                        let _ = handle.opener().open_url(url.as_str(), None::<&str>);
                    }
                    NewWindowResponse::Deny
                })
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("the app's window couldn't start");
}
