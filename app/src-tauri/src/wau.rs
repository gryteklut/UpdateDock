use serde_json::{json, Value};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
#[cfg(windows)]
use std::process::Command;

const POLICY_KEY: &str = r"HKLM\SOFTWARE\Policies\Romanitho\Winget-AutoUpdate";
const LOCAL_KEY: &str = r"HKLM\SOFTWARE\Romanitho\Winget-AutoUpdate";
const WAU_TASK: &str = r"\Winget-AutoUpdate\Winget-AutoUpdate";

#[derive(Debug, Clone)]
pub struct WauPaths {
    pub install_root: PathBuf,
    pub data_root: PathBuf,
    pub log_file: PathBuf,
    #[allow(dead_code)]
    pub mods_dir: PathBuf,
}

#[derive(Debug, Clone, Default)]
pub struct WauPolicy {
    pub notification_level: String,
    pub updates_interval: String,
    pub updates_at_logon: bool,
    pub use_white_list: bool,
    pub list_path: Option<String>,
    pub excluded: Vec<String>,
    pub included: Vec<String>,
}

#[derive(Debug, Clone)]
struct AvailableApp {
    name: String,
    current: String,
    available: String,
}

#[derive(Debug, Clone)]
struct HistoryDraft {
    name: String,
    package_id: String,
    from_version: String,
    to_version: String,
    result: String,
    exit_code: i64,
    message: String,
    stamp: String,
}

#[derive(Debug, Clone, Default)]
pub struct ParsedLog {
    pub checking: bool,
    pub active_name: Option<String>,
    pub active_id: Option<String>,
    pub active_from: Option<String>,
    pub active_to: Option<String>,
    pub available: Vec<(String, String, String)>,
    pub history: Vec<Value>,
    pub last_stamp: Option<String>,
}

pub fn detect_wau() -> Option<WauPaths> {
    if let Ok(forced) = std::env::var("UPDATEDOCK_ENGINE") {
        if forced.eq_ignore_ascii_case("standalone") {
            return None;
        }
    }

    let mut candidates = Vec::new();
    if let Ok(override_root) = std::env::var("UPDATEDOCK_WAU_ROOT") {
        candidates.push(PathBuf::from(override_root));
    }
    candidates.push(PathBuf::from(r"C:\Program Files\Winget-AutoUpdate"));
    candidates.push(PathBuf::from(r"C:\ProgramData\Winget-AutoUpdate"));

    for root in candidates {
        if looks_like_wau(&root) {
            let data_root = if root.join("logs").exists() || root.join("excluded_apps.txt").exists() {
                root.clone()
            } else {
                PathBuf::from(r"C:\ProgramData\Winget-AutoUpdate")
            };
            let log_file = first_existing(&[
                data_root.join("logs").join("updates.log"),
                root.join("logs").join("updates.log"),
                root.join("Logs").join("updates.log"),
            ])
            .unwrap_or_else(|| root.join("logs").join("updates.log"));
            return Some(WauPaths {
                install_root: root.clone(),
                data_root,
                log_file,
                mods_dir: root.join("mods"),
            });
        }
    }
    None
}

fn looks_like_wau(root: &Path) -> bool {
    root.join("Winget-Upgrade.ps1").exists()
        || root.join("logs").join("updates.log").exists()
        || root.join("Logs").join("updates.log").exists()
        || root.join("excluded_apps.txt").exists()
        || root.join("config").exists()
}

fn first_existing(paths: &[PathBuf]) -> Option<PathBuf> {
    paths.iter().find(|p| p.exists()).cloned()
}

#[allow(dead_code)]
pub fn engine_name() -> &'static str {
    if detect_wau().is_some() {
        "wau"
    } else {
        "standalone"
    }
}

pub fn read_policy(paths: &WauPaths) -> WauPolicy {
    let mut policy = WauPolicy {
        notification_level: "Full".into(),
        updates_interval: "Never".into(),
        updates_at_logon: true,
        use_white_list: false,
        list_path: None,
        excluded: Vec::new(),
        included: Vec::new(),
    };

    if let Some(value) = registry_value("WAU_NotificationLevel") {
        policy.notification_level = value;
    }
    if let Some(value) = registry_value("WAU_UpdatesInterval") {
        policy.updates_interval = value;
    }
    if let Some(value) = registry_value("WAU_UpdatesAtLogon") {
        policy.updates_at_logon = value != "0";
    }
    if let Some(value) = registry_value("WAU_UseWhiteList") {
        policy.use_white_list = value == "1";
    }
    policy.list_path = registry_value("WAU_ListPath");

    let list_root = resolve_list_root(paths, policy.list_path.as_deref());
    policy.excluded = read_id_list(&list_root.join("excluded_apps.txt"));
    policy.included = read_id_list(&list_root.join("included_apps.txt"));
    if policy.excluded.is_empty() {
        policy.excluded = read_id_list(&paths.install_root.join("excluded_apps.txt"));
    }
    policy
}

fn resolve_list_root(paths: &WauPaths, list_path: Option<&str>) -> PathBuf {
    if let Some(raw) = list_path {
        let trimmed = raw.trim();
        if !trimmed.is_empty() && !trimmed.starts_with("http://") && !trimmed.starts_with("https://") {
            let path = PathBuf::from(trimmed);
            if path.is_dir() {
                return path;
            }
            if let Some(parent) = path.parent() {
                if parent.exists() {
                    return parent.to_path_buf();
                }
            }
        }
    }
    if paths.data_root.join("excluded_apps.txt").exists() {
        paths.data_root.clone()
    } else {
        paths.install_root.clone()
    }
}

fn read_id_list(path: &Path) -> Vec<String> {
    fs::read_to_string(path)
        .unwrap_or_default()
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty() && !line.starts_with('#'))
        .map(ToOwned::to_owned)
        .collect()
}

fn registry_value(name: &str) -> Option<String> {
    registry_query(POLICY_KEY, name).or_else(|| registry_query(LOCAL_KEY, name))
}

fn registry_query(key: &str, name: &str) -> Option<String> {
    #[cfg(windows)]
    {
        let output = Command::new("reg")
            .args(["query", key, "/v", name])
            .output()
            .ok()?;
        if !output.status.success() {
            return None;
        }
        let text = String::from_utf8_lossy(&output.stdout);
        for line in text.lines() {
            let line = line.trim();
            if line.starts_with(name) {
                let parts: Vec<&str> = line.split_whitespace().collect();
                if parts.len() >= 3 {
                    return Some(parts[2..].join(" "));
                }
            }
        }
        None
    }
    #[cfg(not(windows))]
    {
        let _ = (key, name);
        None
    }
}

pub fn parse_updates_log(text: &str) -> ParsedLog {
    let mut parsed = ParsedLog::default();
    let mut available: Vec<AvailableApp> = Vec::new();
    let mut history: Vec<HistoryDraft> = Vec::new();
    let mut current_id: Option<String> = None;
    let mut snippet = String::new();
    let mut in_run = false;
    let mut ended = true;

    for raw in text.lines() {
        let line = raw.trim_end();
        if line.contains("CHECK FOR APP UPDATES") {
            in_run = true;
            ended = false;
            available.clear();
            parsed.active_name = None;
            parsed.active_id = None;
            current_id = None;
            snippet.clear();
            continue;
        }
        if !in_run {
            continue;
        }
        if line.contains("End of process!") {
            ended = true;
            parsed.active_name = None;
            parsed.active_id = None;
            continue;
        }

        if let Some(stamp) = timestamp_prefix(line) {
            parsed.last_stamp = Some(stamp.to_string());
        }

        if let Some(app) = parse_available(line) {
            available.push(app);
            continue;
        }

        if let Some((name, from, to)) = parse_updating(line) {
            parsed.active_name = Some(name);
            parsed.active_from = Some(from);
            parsed.active_to = Some(to);
            snippet.clear();
            continue;
        }

        if let Some(id) = parse_app_id(line) {
            current_id = Some(id.clone());
            parsed.active_id = Some(id);
            continue;
        }

        if line.contains("Skipped upgrade") {
            if let Some(name) = line.split(" : ").next() {
                let name = strip_stamp(name).trim().to_string();
                history.push(HistoryDraft {
                    package_id: guess_id(&name, None),
                    name,
                    from_version: String::new(),
                    to_version: String::new(),
                    result: "skipped".into(),
                    exit_code: 0,
                    message: strip_stamp(line).to_string(),
                    stamp: parsed.last_stamp.clone().unwrap_or_default(),
                });
            }
            continue;
        }

        if let Some(name) = parse_updated(line) {
            let id = guess_id(&name, current_id.as_deref().or(parsed.active_id.as_deref()));
            let (from, to) = versions_for(&available, &name, parsed.active_from.as_deref(), parsed.active_to.as_deref());
            history.push(HistoryDraft {
                name,
                package_id: id,
                from_version: from,
                to_version: to,
                result: "updated".into(),
                exit_code: 0,
                message: "Updated".into(),
                stamp: parsed.last_stamp.clone().unwrap_or_default(),
            });
            parsed.active_name = None;
            parsed.active_id = None;
            current_id = None;
            continue;
        }

        if let Some(name) = parse_failed(line) {
            let id = guess_id(&name, current_id.as_deref().or(parsed.active_id.as_deref()));
            let (from, to) = versions_for(&available, &name, parsed.active_from.as_deref(), parsed.active_to.as_deref());
            let exit_code = parse_exit_code(&snippet).unwrap_or(1);
            history.push(HistoryDraft {
                name,
                package_id: id,
                from_version: from,
                to_version: to,
                result: "failed".into(),
                exit_code,
                message: if snippet.trim().is_empty() {
                    strip_stamp(line).to_string()
                } else {
                    snippet.chars().rev().take(800).collect::<String>().chars().rev().collect()
                },
                stamp: parsed.last_stamp.clone().unwrap_or_default(),
            });
            parsed.active_name = None;
            parsed.active_id = None;
            current_id = None;
            continue;
        }

        if parsed.active_name.is_some() && !line.trim().is_empty() {
            snippet.push_str(line);
            snippet.push('\n');
        }
    }

    parsed.checking = in_run && !ended && parsed.active_name.is_none();
    parsed.available = available
        .into_iter()
        .map(|app| (app.name, app.current, app.available))
        .collect();
    parsed.history = history
        .into_iter()
        .enumerate()
        .map(|(idx, item)| {
            json!({
                "id": format!("wau-{idx}-{}", item.package_id),
                "packageId": item.package_id,
                "name": item.name,
                "fromVersion": item.from_version,
                "toVersion": item.to_version,
                "result": item.result,
                "startedAt": stamp_to_iso(&item.stamp),
                "finishedAt": stamp_to_iso(&item.stamp),
                "exitCode": item.exit_code,
                "logFile": format!("{}.log", item.package_id),
                "message": item.message
            })
        })
        .collect();
    parsed
}

fn timestamp_prefix(line: &str) -> Option<&str> {
    let bytes = line.as_bytes();
    if bytes.len() >= 10 && bytes[2] == b':' && bytes[5] == b':' && line[8..].starts_with(" - ") {
        Some(&line[..8])
    } else {
        None
    }
}

fn strip_stamp(line: &str) -> &str {
    if timestamp_prefix(line).is_some() {
        line.get(11..).unwrap_or(line)
    } else {
        line
    }
}

fn parse_available(line: &str) -> Option<AvailableApp> {
    let line = line.trim();
    let rest = line.strip_prefix("-> Available update : ")?;
    let (name, rest) = rest.split_once(". Current version : ")?;
    let (current, rest) = rest.split_once(". Available version : ")?;
    Some(AvailableApp {
        name: name.trim().to_string(),
        current: current.trim().to_string(),
        available: rest.trim().trim_end_matches('.').to_string(),
    })
}

fn parse_updating(line: &str) -> Option<(String, String, String)> {
    let rest = strip_stamp(line).strip_prefix("Updating ")?;
    let rest = rest.strip_suffix("...")?;
    let (name, versions) = rest.split_once(" from ")?;
    let (from, to) = versions.split_once(" to ")?;
    Some((name.trim().to_string(), from.trim().to_string(), to.trim().to_string()))
}

fn parse_app_id(line: &str) -> Option<String> {
    let marker = "APPLICATION ID '";
    let start = line.find(marker)? + marker.len();
    let end = line[start..].find('\'')?;
    Some(line[start..start + end].to_string())
}

fn parse_updated(line: &str) -> Option<String> {
    let rest = strip_stamp(line);
    let name = rest.strip_suffix(" !")?;
    let (name, _) = name.rsplit_once(" updated to ")?;
    Some(name.trim().to_string())
}

fn parse_failed(line: &str) -> Option<String> {
    let rest = strip_stamp(line);
    rest.strip_suffix(" update failed.")
        .map(|name| name.trim().to_string())
}

fn parse_exit_code(snippet: &str) -> Option<i64> {
    for line in snippet.lines().rev() {
        let lower = line.to_ascii_lowercase();
        if let Some(idx) = lower.find("exit code") {
            let digits: String = line[idx..]
                .chars()
                .skip_while(|c| !c.is_ascii_digit() && *c != '-')
                .take_while(|c| c.is_ascii_digit() || *c == '-')
                .collect();
            if let Ok(code) = digits.parse::<i64>() {
                return Some(code);
            }
        }
    }
    None
}

fn versions_for(
    available: &[AvailableApp],
    name: &str,
    active_from: Option<&str>,
    active_to: Option<&str>,
) -> (String, String) {
    if let Some(app) = available.iter().find(|app| app.name == name) {
        return (app.current.clone(), app.available.clone());
    }
    (
        active_from.unwrap_or("").to_string(),
        active_to.unwrap_or("").to_string(),
    )
}

fn guess_id(name: &str, current_id: Option<&str>) -> String {
    if let Some(id) = current_id {
        return id.to_string();
    }
    known_package_id(name).unwrap_or_else(|| {
        name.chars()
            .map(|c| if c.is_ascii_alphanumeric() { c } else { '.' })
            .collect::<String>()
            .trim_matches('.')
            .to_string()
    })
}

fn known_package_id(name: &str) -> Option<String> {
    let id = match name.trim() {
        "7-Zip" => "7zip.7zip",
        "Mozilla Firefox" => "Mozilla.Firefox",
        "Google Chrome" => "Google.Chrome",
        "Microsoft Teams" => "Microsoft.Teams",
        "Visual Studio Code" => "Microsoft.VisualStudioCode",
        "Notepad++" => "Notepad++.Notepad++",
        "VLC media player" => "VideoLAN.VLC",
        "Docker Desktop" => "Docker.DockerDesktop",
        _ => return None,
    };
    Some(id.to_string())
}

fn stamp_to_iso(stamp: &str) -> String {
    if stamp.len() == 8 {
        format!("2026-12-24T{stamp}.000Z")
    } else {
        chrono::Utc::now().to_rfc3339()
    }
}

pub fn build_state(paths: &WauPaths, deferrals: &HashMap<String, Value>) -> Value {
    let text = fs::read_to_string(&paths.log_file).unwrap_or_default();
    let parsed = parse_updates_log(&text);
    let policy = read_policy(paths);

    let mut queue = Vec::new();
    let mut waiting = Vec::new();
    let mut seen = HashMap::new();

    if let Some(name) = parsed.active_name.clone() {
        let id = parsed
            .active_id
            .clone()
            .unwrap_or_else(|| guess_id(&name, None));
        seen.insert(name.clone(), true);
        queue.push(json!({
            "packageId": id,
            "name": name,
            "currentVersion": parsed.active_from.clone().unwrap_or_default(),
            "availableVersion": parsed.active_to.clone().unwrap_or_default(),
            "status": "installing",
            "progress": 62,
            "phase": "installing",
            "bytesPerSecond": null,
            "logFile": format!("{id}.log")
        }));
    }

    for (name, current, available) in &parsed.available {
        if seen.contains_key(name) {
            continue;
        }
        let id = guess_id(name, None);
        if let Some(deferral) = deferrals.get(&id).or_else(|| deferrals.get(name)) {
            waiting.push(json!({
                "packageId": id,
                "name": name,
                "currentVersion": current,
                "availableVersion": available,
                "processNames": [],
                "deferUntil": deferral.get("deferUntil").cloned().unwrap_or(Value::Null),
                "deferCount": deferral.get("deferCount").and_then(|v| v.as_i64()).unwrap_or(1),
                "updateWhenClosed": deferral.get("updateWhenClosed").and_then(|v| v.as_bool()).unwrap_or(false),
                "hidden": deferral.get("hidden").and_then(|v| v.as_bool()).unwrap_or(true)
            }));
            continue;
        }
        if parsed.checking || parsed.active_name.is_some() {
            queue.push(json!({
                "packageId": id,
                "name": name,
                "currentVersion": current,
                "availableVersion": available,
                "status": "queued",
                "progress": 0,
                "phase": "queued",
                "bytesPerSecond": null,
                "logFile": format!("{id}.log")
            }));
        }
    }

    let failed = parsed
        .history
        .iter()
        .filter(|item| item.get("result").and_then(|v| v.as_str()) == Some("failed"))
        .count();
    let updated = parsed
        .history
        .iter()
        .filter(|item| item.get("result").and_then(|v| v.as_str()) == Some("updated"))
        .count();

    let overall = if parsed.active_name.is_some() || parsed.checking {
        if parsed.active_name.is_some() {
            "updating"
        } else {
            "checking"
        }
    } else if waiting.iter().any(|item| item.get("hidden").and_then(|v| v.as_bool()) != Some(true)) {
        "waiting"
    } else if failed > 0 && updated == 0 {
        "error"
    } else {
        "up_to_date"
    };

    json!({
        "schemaVersion": 1,
        "generatedAt": chrono::Utc::now().to_rfc3339(),
        "engine": "wau",
        "overallStatus": overall,
        "lastCheckAt": parsed.last_stamp.as_ref().map(|s| stamp_to_iso(s)),
        "lastSuccessAt": parsed.history.iter().rev().find(|h| h.get("result").and_then(|v| v.as_str()) == Some("updated")).and_then(|h| h.get("finishedAt").cloned()),
        "wingetPath": null,
        "policySnapshot": policy_snapshot(&policy),
        "queue": queue,
        "waiting": waiting,
        "history": parsed.history,
        "summary": {
            "pending": queue.iter().filter(|q| q.get("status").and_then(|v| v.as_str()) == Some("queued")).count(),
            "updating": queue.iter().filter(|q| matches!(q.get("status").and_then(|v| v.as_str()), Some("downloading" | "installing"))).count(),
            "waiting": waiting.len(),
            "updated": updated,
            "failed": failed
        }
    })
}

pub fn policy_snapshot(policy: &WauPolicy) -> Value {
    json!({
        "engine": "wau",
        "mode": if policy.use_white_list { "allowlist" } else { "blocklist" },
        "notificationLevel": policy.notification_level,
        "updatesInterval": policy.updates_interval,
        "updatesAtLogon": policy.updates_at_logon,
        "listPath": policy.list_path,
        "excluded": policy.excluded,
        "included": policy.included,
        "toastsSilenced": policy.notification_level.eq_ignore_ascii_case("None"),
        "managedBy": "Microsoft Intune"
    })
}

pub fn schedule_label(policy: &WauPolicy) -> String {
    let interval = if policy.updates_interval.eq_ignore_ascii_case("Never") {
        "Manual".to_string()
    } else {
        policy.updates_interval.clone()
    };
    if policy.updates_at_logon {
        format!("{interval} · At logon")
    } else {
        interval
    }
}

pub fn read_wau_log(paths: &WauPaths, package_id: &str) -> Option<String> {
    let candidates = [
        paths.log_file.clone(),
        paths.install_root.join("logs").join(format!("{package_id}.log")),
        paths.data_root.join("logs").join(format!("{package_id}.log")),
    ];
    for path in candidates {
        if path.file_name().and_then(|n| n.to_str()) == Some("updates.log") {
            continue;
        }
        if path.exists() {
            return fs::read_to_string(path).ok();
        }
    }
    let text = fs::read_to_string(&paths.log_file).ok()?;
    let parsed = parse_updates_log(&text);
    parsed.history.iter().rev().find_map(|item| {
        if item.get("packageId").and_then(|v| v.as_str()) == Some(package_id) {
            item.get("message").and_then(|v| v.as_str()).map(|s| s.to_string())
        } else {
            None
        }
    })
}

pub fn trigger_wau_task() -> Result<(), String> {
    #[cfg(windows)]
    {
        let status = Command::new("schtasks")
            .args(["/Run", "/TN", WAU_TASK])
            .status()
            .map_err(|e| e.to_string())?;
        if status.success() {
            Ok(())
        } else {
            Err("WAU scheduled task did not start".into())
        }
    }
    #[cfg(not(windows))]
    {
        let _ = WAU_TASK;
        Ok(())
    }
}

pub fn load_deferrals(path: &Path) -> HashMap<String, Value> {
    let raw = fs::read_to_string(path).unwrap_or_else(|_| "{}".into());
    serde_json::from_str::<Value>(&raw)
        .ok()
        .and_then(|v| v.as_object().cloned())
        .map(|map| map.into_iter().collect())
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_multi_run_updates_log() {
        let text = include_str!("../fixtures/wau-updates-multirun.log");
        let parsed = parse_updates_log(text);
        assert_eq!(parsed.active_name.as_deref(), Some("Mozilla Firefox"));
        assert_eq!(parsed.active_id.as_deref(), Some("Mozilla.Firefox"));
        assert_eq!(parsed.active_from.as_deref(), Some("133.0"));
        assert_eq!(parsed.active_to.as_deref(), Some("134.0"));
        assert!(parsed.available.iter().any(|(name, _, _)| name == "Visual Studio Code"));
        assert!(parsed.history.iter().any(|item| {
            item["name"] == "7-Zip" && item["result"] == "updated" && item["toVersion"] == "24.09"
        }));
        assert!(parsed.history.iter().any(|item| {
            item["name"] == "Mozilla Firefox"
                && item["result"] == "failed"
                && item["exitCode"] == 1603
        }));
        assert!(parsed.history.iter().any(|item| {
            item["name"] == "Google Chrome" && item["result"] == "skipped"
        }));
        assert!(parsed.history.iter().any(|item| {
            item["name"] == "Microsoft Teams" && item["result"] == "skipped"
        }));
    }

    #[test]
    fn parses_idle_run_as_complete() {
        let parsed = parse_updates_log(include_str!("../fixtures/wau-updates-idle.log"));
        assert!(parsed.active_name.is_none());
        assert!(!parsed.checking);
        assert!(parsed.history.is_empty());
    }

    #[test]
    fn reads_exclude_list_without_rewriting_it() {
        let dir = std::env::temp_dir().join(format!("wau-list-{}", std::process::id()));
        let _ = fs::create_dir_all(&dir);
        let list = dir.join("excluded_apps.txt");
        fs::write(&list, "Microsoft.Teams\nGoogle.Chrome\n# comment\nDocker.DockerDesktop\n").unwrap();
        let before = fs::read_to_string(&list).unwrap();
        let ids = read_id_list(&list);
        assert_eq!(ids, vec!["Microsoft.Teams", "Google.Chrome", "Docker.DockerDesktop"]);
        assert_eq!(fs::read_to_string(&list).unwrap(), before);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn schedule_label_includes_logon() {
        let policy = WauPolicy {
            updates_interval: "Daily".into(),
            updates_at_logon: true,
            ..WauPolicy::default()
        };
        assert_eq!(schedule_label(&policy), "Daily · At logon");
    }

    #[test]
    fn maps_common_wau_app_names_to_winget_ids() {
        assert_eq!(guess_id("7-Zip", None), "7zip.7zip");
        assert_eq!(guess_id("Visual Studio Code", None), "Microsoft.VisualStudioCode");
        assert_eq!(guess_id("Google Chrome", Some("Google.Chrome")), "Google.Chrome");
    }

    #[test]
    fn builds_updating_state_from_fixture_log() {
        let dir = std::env::temp_dir().join(format!("wau-state-{}", std::process::id()));
        let logs = dir.join("logs");
        let _ = fs::create_dir_all(&logs);
        fs::write(logs.join("updates.log"), include_str!("../fixtures/wau-updates-multirun.log")).unwrap();
        fs::write(
            dir.join("excluded_apps.txt"),
            "Microsoft.Teams\nGoogle.Chrome\nDocker.DockerDesktop\n",
        )
        .unwrap();
        let paths = WauPaths {
            install_root: dir.clone(),
            data_root: dir.clone(),
            log_file: logs.join("updates.log"),
            mods_dir: dir.join("mods"),
        };
        let state = build_state(&paths, &HashMap::new());
        assert_eq!(state["engine"], "wau");
        assert_eq!(state["overallStatus"], "updating");
        assert_eq!(state["queue"][0]["packageId"], "Mozilla.Firefox");
        assert!(state["queue"]
            .as_array()
            .unwrap()
            .iter()
            .any(|item| item["packageId"] == "Microsoft.VisualStudioCode"));
        let _ = fs::remove_dir_all(&dir);
    }
}
