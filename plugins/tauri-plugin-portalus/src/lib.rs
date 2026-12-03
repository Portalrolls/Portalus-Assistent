//! Bridges the Vue frontend to the Kotlin services. On desktop every call reports `unsupported`.
use serde_json::Value;
use tauri::{
    plugin::{Builder, TauriPlugin},
    Runtime,
};

#[cfg(target_os = "android")]
use tauri::Manager;

#[cfg(target_os = "android")]
pub struct Native<R: Runtime>(tauri::plugin::PluginHandle<R>);

#[tauri::command]
async fn native<R: Runtime>(
    _app: tauri::AppHandle<R>,
    method: String,
    args: Option<Value>,
) -> Result<Value, String> {
    #[cfg(target_os = "android")]
    {
        let handle = _app.state::<Native<R>>();
        return handle
            .0
            .run_mobile_plugin::<Value>(&method, args.unwrap_or(Value::Object(Default::default())))
            .map_err(|e| e.to_string());
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = (method, args);
        Err("unsupported".into())
    }
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("portalus")
        .invoke_handler(tauri::generate_handler![native])
        .setup(|_app, _api| {
            #[cfg(target_os = "android")]
            {
                let handle = _api.register_android_plugin("com.portalus.plugin", "PortalusPlugin")?;
                _app.manage(Native(handle));
            }
            Ok(())
        })
        .build()
}
