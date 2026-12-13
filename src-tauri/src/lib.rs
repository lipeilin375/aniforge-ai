use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::{fs, path::PathBuf, sync::Mutex};
use tauri::Manager;

#[derive(Debug, Serialize, Deserialize)]
struct Project {
    id: String,
    title: String,
    #[serde(default)] logline: String,
    #[serde(default)] idea: String,
    #[serde(default)] script: String,
    #[serde(default)] storyboard: serde_json::Value,
    #[serde(default)] assets: serde_json::Value,
    #[serde(default, rename = "generatedImages", alias = "generated_images")] generated_images: serde_json::Value,
    #[serde(default, rename = "videoJobs", alias = "video_jobs")] video_jobs: serde_json::Value,
    #[serde(default, rename = "generatedVideos", alias = "generated_videos")] generated_videos: serde_json::Value,
    #[serde(default, rename = "voiceProfiles", alias = "voice_profiles")] voice_profiles: serde_json::Value,
    #[serde(default)] timeline: serde_json::Value,
    #[serde(default)] updated_at: String,
}
struct AppDb(Mutex<Connection>);

fn db_path(app: &tauri::AppHandle) -> Result<PathBuf, Box<dyn std::error::Error>> {
    let dir = app.path().app_data_dir()?;
    fs::create_dir_all(&dir)?;
    Ok(dir.join("aniforge.db"))
}
#[tauri::command]
fn list_projects(db: tauri::State<'_, AppDb>) -> Result<Vec<Project>, String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn.prepare("SELECT id,title,logline,idea,script,storyboard,assets,generated_images,video_jobs,generated_videos,voice_profiles,timeline,updated_at FROM projects ORDER BY updated_at DESC").map_err(|e| e.to_string())?;
    let rows = stmt.query_map([], |r| {
        let storyboard: String = r.get(5)?;
        let assets: String = r.get(6)?;
        let generated_images: String = r.get(7)?;
        let video_jobs: String = r.get(8)?;
        let generated_videos: String = r.get(9)?;
        let voice_profiles: String = r.get(10)?;
        let timeline: String = r.get(11)?;
        Ok(Project {
            id:r.get(0)?, title:r.get(1)?, logline:r.get(2)?, idea:r.get(3)?, script:r.get(4)?,
            storyboard:serde_json::from_str(&storyboard).unwrap_or(serde_json::json!([])),
            assets:serde_json::from_str(&assets).unwrap_or(serde_json::json!([])), generated_images:serde_json::from_str(&generated_images).unwrap_or(serde_json::json!([])), video_jobs:serde_json::from_str(&video_jobs).unwrap_or(serde_json::json!([])), generated_videos:serde_json::from_str(&generated_videos).unwrap_or(serde_json::json!([])), voice_profiles:serde_json::from_str(&voice_profiles).unwrap_or(serde_json::json!({})), timeline:serde_json::from_str(&timeline).unwrap_or(serde_json::json!({"clips":[],"subtitles":[]})), updated_at:r.get(12)?
        })
    }).map_err(|e| e.to_string())?;
    rows.collect::<Result<Vec<_>,_>>().map_err(|e| e.to_string())
}
#[tauri::command]
fn save_project(db: tauri::State<'_, AppDb>, project: Project) -> Result<(), String> {
    let conn = db.0.lock().map_err(|e| e.to_string())?;
    conn.execute("INSERT INTO projects (id,title,logline,idea,script,storyboard,assets,generated_images,video_jobs,generated_videos,voice_profiles,timeline,updated_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13) ON CONFLICT(id) DO UPDATE SET title=excluded.title,logline=excluded.logline,idea=excluded.idea,script=excluded.script,storyboard=excluded.storyboard,assets=excluded.assets,generated_images=excluded.generated_images,video_jobs=excluded.video_jobs,generated_videos=excluded.generated_videos,voice_profiles=excluded.voice_profiles,timeline=excluded.timeline,updated_at=excluded.updated_at",
      params![project.id,project.title,project.logline,project.idea,project.script,project.storyboard.to_string(),project.assets.to_string(),project.generated_images.to_string(),project.video_jobs.to_string(),project.generated_videos.to_string(),project.voice_profiles.to_string(),project.timeline.to_string(),project.updated_at]).map_err(|e| e.to_string())?;
    Ok(())
}
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
      .setup(|app| {
        let path = db_path(&app.handle())?;
        let conn = Connection::open(path)?;
        conn.execute_batch("CREATE TABLE IF NOT EXISTS projects (id TEXT PRIMARY KEY,title TEXT NOT NULL,logline TEXT NOT NULL DEFAULT '',idea TEXT NOT NULL DEFAULT '',script TEXT NOT NULL DEFAULT '',storyboard TEXT NOT NULL DEFAULT '[]',assets TEXT NOT NULL DEFAULT '[]',generated_images TEXT NOT NULL DEFAULT '[]',video_jobs TEXT NOT NULL DEFAULT '[]',generated_videos TEXT NOT NULL DEFAULT '[]',voice_profiles TEXT NOT NULL DEFAULT '{}',timeline TEXT NOT NULL DEFAULT '{}',updated_at TEXT NOT NULL DEFAULT '');")?;
        let _ = conn.execute("ALTER TABLE projects ADD COLUMN generated_images TEXT NOT NULL DEFAULT '[]'", []);
        let _ = conn.execute("ALTER TABLE projects ADD COLUMN video_jobs TEXT NOT NULL DEFAULT '[]'", []);
        let _ = conn.execute("ALTER TABLE projects ADD COLUMN generated_videos TEXT NOT NULL DEFAULT '[]'", []);
        let _ = conn.execute("ALTER TABLE projects ADD COLUMN voice_profiles TEXT NOT NULL DEFAULT '{}'", []);
        let _ = conn.execute("ALTER TABLE projects ADD COLUMN timeline TEXT NOT NULL DEFAULT '{}'", []);
        app.manage(AppDb(Mutex::new(conn)));
        Ok(())
      })
      .invoke_handler(tauri::generate_handler![list_projects, save_project])
      .run(tauri::generate_context!())
      .expect("error while running AniForge AI");
}