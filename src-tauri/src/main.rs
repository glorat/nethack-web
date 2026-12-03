// The downloadable app: the site's offline build in a window of its own.
fn main() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("the app's window couldn't start");
}
