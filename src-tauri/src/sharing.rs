#[cfg(target_os = "android")]
struct Sharing(tauri::plugin::PluginHandle<tauri::Wry>);

pub fn init() -> tauri::plugin::TauriPlugin<tauri::Wry> {
    tauri::plugin::Builder::new("daybook-share")
        .setup(|app, api| {
            #[cfg(target_os = "android")]
            {
                use tauri::Manager;
                app.manage(Sharing(
                    api.register_android_plugin("com.daybook.desktop", "SharePlugin")?,
                ));
            }
            #[cfg(not(target_os = "android"))]
            let _ = (app, api);
            Ok(())
        })
        .build()
}

#[tauri::command]
pub async fn share_text(
    app: tauri::AppHandle,
    filename: String,
    content: String,
    mime: String,
) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        use tauri::Manager;
        if content.len() > 20_000_000 {
            return Err("Export is too large".into());
        }
        app.state::<Sharing>()
            .0
            .run_mobile_plugin_async::<serde_json::Value>(
                "share",
                serde_json::json!({"filename":filename,"content":content,"mime":mime}),
            )
            .await
            .map(|_| ())
            .map_err(|e| e.to_string())
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = (app, filename, content, mime);
        Err("Native sharing is available on Android".into())
    }
}

#[tauri::command]
pub async fn set_app_theme(app: tauri::AppHandle, dark: bool) -> Result<(), String> {
    use tauri::Manager;
    #[cfg(target_os = "android")]
    {
        app.state::<Sharing>()
            .0
            .run_mobile_plugin_async::<serde_json::Value>(
                "appearance",
                serde_json::json!({"dark":dark}),
            )
            .await
            .map(|_| ())
            .map_err(|e| e.to_string())
    }
    #[cfg(desktop)]
    {
        if let Some(window) = app.get_webview_window("main") {
            window
                .set_theme(Some(if dark {
                    tauri::Theme::Dark
                } else {
                    tauri::Theme::Light
                }))
                .map_err(|e| e.to_string())?;
            window
                .set_background_color(Some(if dark {
                    tauri::window::Color(29, 36, 30, 255)
                } else {
                    tauri::window::Color(250, 249, 245, 255)
                }))
                .map_err(|e| e.to_string())?;
        }
        Ok(())
    }
}
