use crate::bili::client::BiliClient;
use crate::bili::store::FavSnapshotItem;
use reqwest::header;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

/* ============================================================================
 * 1. Avalon Comment Visibility Checker (Cookie-Free Guest Verification)
 * ============================================================================ */

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CommentVisibilityResult {
    /// "visible" | "shadow_hidden" | "uncertain"
    pub status: String,
    pub detail: String,
    pub checked_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PostedCommentResult {
    pub rpid: u64,
    pub message: String,
}

/* ============================================================================
 * 2. Favorite Anti-Invalidation Snapshot Vault & Rescue
 * ============================================================================ */

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FavSnapshotSyncResult {
    pub folders_scanned: usize,
    pub items_snapshotted: usize,
    pub invalid_detected: usize,
    pub total_snapshots: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SponsorStats {
    pub total_saved_seconds: u64,
    pub total_skipped_count: u64,
}

/* ============================================================================
 * 3. Sanitized Diagnostic Report for Issue Troubleshooting
 * ============================================================================ */

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiagnosticReport {
    pub app_version: String,
    pub os: String,
    pub arch: String,
    pub generated_at: u64,
    pub logged_in: bool,
    pub saved_accounts: usize,
    pub theme: String,
    pub backdrop_mode: String,
    pub preferred_codec: String,
    pub block_pcdn: bool,
    pub ghost_mode: bool,
    pub sponsor_block: bool,
    pub sponsor_saved_seconds: u64,
    pub sponsor_skipped_count: u64,
    pub fav_snapshots_count: usize,
    pub offline_caches_count: usize,
    pub video_notes_count: usize,
    pub bookmarks_count: usize,
    pub blocked_ups_count: usize,
    pub ffmpeg_available: bool,
}

fn build_guest_http() -> Result<reqwest::Client, String> {
    let mut headers = header::HeaderMap::new();
    headers.insert(
        header::USER_AGENT,
        header::HeaderValue::from_static(
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        ),
    );
    headers.insert(
        header::REFERER,
        header::HeaderValue::from_static("https://www.bilibili.com/"),
    );
    headers.insert(
        header::ORIGIN,
        header::HeaderValue::from_static("https://www.bilibili.com"),
    );
    reqwest::Client::builder()
        .default_headers(headers)
        .timeout(Duration::from_secs(10))
        .build()
        .map_err(|e| format!("创建游客检测客户端失败: {}", e))
}

fn contains_rpid_in_replies(arr: Option<&Vec<Value>>, target: u64) -> bool {
    let Some(list) = arr else {
        return false;
    };
    for item in list {
        if item["rpid"].as_u64() == Some(target) {
            return true;
        }
        if let Some(subs) = item["replies"].as_array() {
            if subs.iter().any(|s| s["rpid"].as_u64() == Some(target)) {
                return true;
            }
        }
    }
    false
}

fn csv_escape(s: &str) -> String {
    let cleaned = s.replace(['\r', '\n'], " ");
    if cleaned.contains(',') || cleaned.contains('"') {
        format!("\"{}\"", cleaned.replace('"', "\"\""))
    } else {
        cleaned
    }
}

impl BiliClient {
    /// Post a video comment and return the newly created `rpid` so the UI can run
    /// instant Avalon shadow-ban visibility checks on it.
    pub async fn post_comment_with_rpid(
        &self,
        oid: u64,
        message: &str,
    ) -> Result<PostedCommentResult, String> {
        let csrf = self
            .store
            .lock()
            .await
            .csrf()
            .ok_or_else(|| "请先扫码登录 B站账号".to_string())?;
        let res = self
            .post_form(
                "https://api.bilibili.com/x/v2/reply/add",
                &[
                    ("oid", oid.to_string()),
                    ("type", "1".into()),
                    ("message", message.to_string()),
                    ("csrf", csrf),
                ],
            )
            .await?;
        if res["code"].as_i64() == Some(0) {
            let rpid = res["data"]["rpid"]
                .as_u64()
                .or_else(|| res["data"]["reply"]["rpid"].as_u64())
                .unwrap_or(0);
            Ok(PostedCommentResult {
                rpid,
                message: "评论已发送".into(),
            })
        } else {
            Err(res["message"].as_str().unwrap_or("评论发送失败").into())
        }
    }

    async fn probe_comment_visibility_once(
        &self,
        guest: &reqwest::Client,
        oid: u64,
        rpid: u64,
        root: Option<u64>,
        checked_at: u64,
    ) -> CommentVisibilityResult {
        // 1. Sub-reply path: query public sub-reply list under `root` without any cookies.
        if let Some(root_id) = root.filter(|&r| r > 0 && r != rpid) {
            let mut pages_to_check: Vec<u32> = vec![1];
            let mut total_count: u64 = 0;
            let mut saw_sub_ok = false;
            let mut saw_sub_limit = false;
            let mut checked = std::collections::HashSet::new();
            let mut idx = 0;
            while idx < pages_to_check.len() {
                let pn = pages_to_check[idx];
                idx += 1;
                if !checked.insert(pn) {
                    continue;
                }
                let url = format!(
                    "https://api.bilibili.com/x/v2/reply/reply?type=1&oid={}&root={}&pn={}&ps=20",
                    oid, root_id, pn
                );
                if let Ok(resp) = guest.get(&url).send().await {
                    if let Ok(json) = resp.json::<Value>().await {
                        let code = json["code"].as_i64().unwrap_or(-1);
                        if code == 0 {
                            saw_sub_ok = true;
                            if contains_rpid_in_replies(json["data"]["replies"].as_array(), rpid) {
                                return CommentVisibilityResult {
                                    status: "visible".into(),
                                    detail: "无 Cookie 游客视角已检索到该楼中楼，全网正常可见".into(),
                                    checked_at,
                                };
                            }
                            if pn == 1 {
                                total_count = json["data"]["page"]["count"].as_u64().unwrap_or(0);
                                let total_pages = total_count.div_ceil(20).max(1) as u32;
                                // Check last 2 pages first (newest sub-replies live at tail) + page 2..3
                                if total_pages >= 2 {
                                    pages_to_check.push(total_pages);
                                }
                                if total_pages >= 3 {
                                    pages_to_check.push(total_pages - 1);
                                }
                                if (2..=5).contains(&total_pages) {
                                    for p in 2..=total_pages {
                                        pages_to_check.push(p);
                                    }
                                }
                            }
                        } else if code == 12022 || code == 12002 {
                            return CommentVisibilityResult {
                                status: "shadow_hidden".into(),
                                detail: "游客视角返回楼中楼不可见（12022），疑似已被吞评或删除".into(),
                                checked_at,
                            };
                        } else if code == -352 || code == -412 || code == -403 {
                            saw_sub_limit = true;
                        }
                    }
                }
            }
            if saw_sub_limit {
                return CommentVisibilityResult {
                    status: "uncertain".into(),
                    detail: "B站游客接口临时限流，请 10 秒后重试检测".into(),
                    checked_at,
                };
            }
            if saw_sub_ok && total_count <= 100 {
                return CommentVisibilityResult {
                    status: "shadow_hidden".into(),
                    detail: "无 Cookie 游客视角未检索到该楼中楼，疑似已被阿瓦隆折叠或仅自己可见".into(),
                    checked_at,
                };
            }
            return CommentVisibilityResult {
                status: "uncertain".into(),
                detail: "该楼中楼总条数较多，抽检首尾页未命中，暂无法断定是否被折叠".into(),
                checked_at,
            };
        }

        // 2. Primary top-level check: Bilibili's public `/x/v2/reply/jump` anchors directly to `rpid`
        let jump_url = format!(
            "https://api.bilibili.com/x/v2/reply/jump?type=1&oid={}&rpid={}&plat=1",
            oid, rpid
        );
        let mut saw_jump_empty = false;
        let mut saw_rate_limit = false;

        if let Ok(resp) = guest.get(&jump_url).send().await {
            if let Ok(json) = resp.json::<Value>().await {
                let code = json["code"].as_i64().unwrap_or(-1);
                if code == 0 {
                    if contains_rpid_in_replies(json["data"]["replies"].as_array(), rpid)
                        || contains_rpid_in_replies(json["data"]["top_replies"].as_array(), rpid)
                        || contains_rpid_in_replies(json["data"]["root"]["replies"].as_array(), rpid)
                        || json["data"]["root"]["rpid"].as_u64() == Some(rpid)
                        || json["data"]["reply"]["rpid"].as_u64() == Some(rpid)
                    {
                        return CommentVisibilityResult {
                            status: "visible".into(),
                            detail: "无 Cookie 游客视角已精准定位到该评论，全网正常可见".into(),
                            checked_at,
                        };
                    }
                    saw_jump_empty = true;
                } else if code == 12022 || code == 12002 {
                    return CommentVisibilityResult {
                        status: "shadow_hidden".into(),
                        detail: "游客视角定位失败，该评论疑似仅自己可见（被阿瓦隆折叠）".into(),
                        checked_at,
                    };
                } else if code == -352 || code == -412 || code == -403 {
                    saw_rate_limit = true;
                }
            }
        }

        // 3. Fallback check: public newest replies page (`/x/v2/reply?type=1&oid=...&sort=0`)
        // Note: only confirms VISIBLE (absence from top 20 newest does NOT prove an older comment is hidden!)
        let list_url = format!(
            "https://api.bilibili.com/x/v2/reply?type=1&oid={}&pn=1&ps=20&sort=0",
            oid
        );
        if let Ok(resp) = guest.get(&list_url).send().await {
            if let Ok(json) = resp.json::<Value>().await {
                let code = json["code"].as_i64().unwrap_or(-1);
                if code == 0 {
                    if contains_rpid_in_replies(json["data"]["replies"].as_array(), rpid)
                        || contains_rpid_in_replies(json["data"]["hots"].as_array(), rpid)
                    {
                        return CommentVisibilityResult {
                            status: "visible".into(),
                            detail: "游客最新评论流已检索到该评论，全网正常可见".into(),
                            checked_at,
                        };
                    }
                } else if code == -352 || code == -412 || code == -403 {
                    saw_rate_limit = true;
                }
            }
        }

        if saw_rate_limit {
            CommentVisibilityResult {
                status: "uncertain".into(),
                detail: "B站游客接口临时限流，请 10 秒后重试检测".into(),
                checked_at,
            }
        } else if saw_jump_empty {
            CommentVisibilityResult {
                status: "shadow_hidden".into(),
                detail: "无 Cookie 游客视角定位未找到该评论，疑似被阿瓦隆隐性折叠（仅自己可见）或审核中".into(),
                checked_at,
            }
        } else {
            CommentVisibilityResult {
                status: "uncertain".into(),
                detail: "暂无法确认游客可见状态，请稍后再试".into(),
                checked_at,
            }
        }
    }

    /// Verify whether a comment `rpid` is genuinely visible to cookie-free guest visitors
    /// (detects Bilibili Avalon "shadow-hidden / only visible to self" filtering).
    /// Performs a delayed second probe if the first probe misses, eliminating false positives
    /// from Bilibili's ~1.5s comment replication lag on brand-new comments.
    pub async fn check_comment_visibility(
        &self,
        oid: u64,
        rpid: u64,
        root: Option<u64>,
    ) -> Result<CommentVisibilityResult, String> {
        if oid == 0 || rpid == 0 {
            return Err("无效的评论 ID".into());
        }
        let guest = build_guest_http()?;
        let first = self
            .probe_comment_visibility_once(&guest, oid, rpid, root, now_secs())
            .await;
        if first.status == "visible" {
            return Ok(first);
        }
        if first.status == "shadow_hidden" {
            tokio::time::sleep(Duration::from_millis(1600)).await;
            let second = self
                .probe_comment_visibility_once(&guest, oid, rpid, root, now_secs())
                .await;
            return Ok(second);
        }
        Ok(first)
    }

    /// Query all locally archived favorite snapshots with instant cross-folder keyword search.
    pub async fn get_fav_snapshots(
        &self,
        keyword: Option<String>,
        invalid_only: Option<bool>,
    ) -> Vec<FavSnapshotItem> {
        let kw = keyword.unwrap_or_default().trim().to_lowercase();
        let only_inv = invalid_only.unwrap_or(false);
        let store = self.store.lock().await;
        let mut items: Vec<FavSnapshotItem> = store
            .state
            .fav_snapshots
            .values()
            .filter(|it| {
                if only_inv && !it.invalid {
                    return false;
                }
                if kw.is_empty() {
                    return true;
                }
                it.title.to_lowercase().contains(&kw)
                    || it.owner_name.to_lowercase().contains(&kw)
                    || it.intro.to_lowercase().contains(&kw)
                    || it.bvid.to_lowercase().contains(&kw)
                    || it.folder_title.to_lowercase().contains(&kw)
            })
            .cloned()
            .collect();
        items.sort_by_key(|a| std::cmp::Reverse(a.captured_at));
        for it in &mut items {
            if !it.cover.is_empty() && !it.cover.starts_with("http://127.0.0.1:") {
                it.cover = self.proxy.img_url(&it.cover);
            }
        }
        items
    }

    /// Scan all user favorite folders (up to 6 pages per folder) and save a complete
    /// anti-invalidation metadata snapshot vault locally.
    pub async fn sync_all_fav_snapshots(&self) -> Result<FavSnapshotSyncResult, String> {
        let folders = self.fetch_all_fav_folders().await?;
        if folders.is_empty() {
            return Err("未找到收藏夹，请先登录 B站账号".into());
        }
        let mut folders_scanned = 0usize;
        let mut items_snapshotted = 0usize;
        let mut invalid_detected = 0usize;
        let ts = now_secs();

        for folder in folders.iter().take(24) {
            folders_scanned += 1;
            let mut batch: Vec<FavSnapshotItem> = Vec::new();
            let mut invalid_bvids: Vec<(String, u64, String, u64, String, String, u64)> = Vec::new();

            for pn in 1..=15u32 {
                let url = format!(
                    "https://api.bilibili.com/x/v3/fav/resource/list?media_id={}&pn={}&ps=20",
                    folder.id, pn
                );
                let mut json = match self.get_json(&url).await {
                    Ok(j) => j,
                    Err(_) => break,
                };
                if json["code"].as_i64() != Some(0) {
                    // Collected UGC season fallback (type=21)
                    let season_url = format!(
                        "https://api.bilibili.com/x/space/fav/season/list?season_id={}&pn={}&ps=20",
                        folder.id, pn
                    );
                    match self.get_json(&season_url).await {
                        Ok(sj) if sj["code"].as_i64() == Some(0) => json = sj,
                        _ => break,
                    }
                }
                let has_more = json["data"]["has_more"].as_bool().unwrap_or(false);
                if let Some(medias) = json["data"]["medias"].as_array() {
                    for m in medias {
                        let bvid = m["bvid"].as_str().unwrap_or("").to_string();
                        if bvid.is_empty() {
                            continue;
                        }
                        let aid = m["id"].as_u64().unwrap_or(0);
                        let attr = m["attr"].as_i64().unwrap_or(0);
                        let title = m["title"].as_str().unwrap_or("").to_string();
                        let intro = m["intro"].as_str().unwrap_or("").to_string();
                        let owner_name = m["upper"]["name"].as_str().unwrap_or("").to_string();
                        let owner_mid = m["upper"]["mid"].as_u64().unwrap_or(0);
                        let raw_cover = m["cover"].as_str().unwrap_or("").to_string();
                        let duration = m["duration"].as_u64().unwrap_or(0);

                        let is_invalid = attr != 0 || title == "已失效视频" || title.trim().is_empty();
                        if is_invalid {
                            invalid_detected += 1;
                            invalid_bvids.push((
                                bvid, aid, owner_name, owner_mid, raw_cover, intro, duration,
                            ));
                        } else {
                            items_snapshotted += 1;
                            batch.push(FavSnapshotItem {
                                bvid,
                                aid,
                                title,
                                cover: raw_cover,
                                owner_name,
                                owner_mid,
                                intro,
                                duration,
                                folder_id: folder.id,
                                folder_title: folder.title.clone(),
                                captured_at: ts,
                                invalid: false,
                            });
                        }
                    }
                }
                if !has_more {
                    break;
                }
                tokio::time::sleep(Duration::from_millis(70)).await;
            }

            let mut store = self.store.lock().await;
            store.upsert_fav_snapshots(batch);
            for (bvid, aid, owner_name, owner_mid, raw_cover, intro, duration) in invalid_bvids {
                if let Some(existing) = store.state.fav_snapshots.get_mut(&bvid) {
                    existing.invalid = true;
                    existing.folder_id = folder.id;
                    if existing.folder_title.is_empty() {
                        existing.folder_title = folder.title.clone();
                    }
                    if existing.owner_mid == 0 && owner_mid > 0 {
                        existing.owner_mid = owner_mid;
                    }
                    if existing.cover.is_empty() && !raw_cover.is_empty() {
                        existing.cover = raw_cover;
                    }
                    if existing.duration == 0 && duration > 0 {
                        existing.duration = duration;
                    }
                } else {
                    store.state.fav_snapshots.insert(
                        bvid.clone(),
                        FavSnapshotItem {
                            bvid,
                            aid,
                            title: "已失效视频".into(),
                            cover: raw_cover,
                            owner_name,
                            owner_mid,
                            intro,
                            duration,
                            folder_id: folder.id,
                            folder_title: folder.title.clone(),
                            captured_at: ts,
                            invalid: true,
                        },
                    );
                }
            }
            store.save();
        }

        let total_snapshots = self.store.lock().await.state.fav_snapshots.len();
        Ok(FavSnapshotSyncResult {
            folders_scanned,
            items_snapshotted,
            invalid_detected,
            total_snapshots,
        })
    }

    /// Best-effort rescue of an invalidated video's original title / owner / cover
    /// using local snapshots, public Bilibili view metadata, and BiliPlus public cache.
    pub async fn recover_invalid_video_meta(
        &self,
        bvid: &str,
        aid: u64,
    ) -> Result<Option<FavSnapshotItem>, String> {
        let clean_bvid = bvid.trim();
        if clean_bvid.is_empty() && aid == 0 {
            return Ok(None);
        }

        // 1. Check existing valid local snapshot first
        {
            let store = self.store.lock().await;
            if let Some(snap) = store.state.fav_snapshots.get(clean_bvid) {
                if !snap.title.is_empty() && snap.title != "已失效视频" {
                    let mut out = snap.clone();
                    if !out.cover.is_empty() && !out.cover.starts_with("http://127.0.0.1:") {
                        out.cover = self.proxy.img_url(&out.cover);
                    }
                    return Ok(Some(out));
                }
            }
        }

        // 2. Try public Bilibili archive view endpoint (sometimes still carries metadata)
        let mut recovered: Option<FavSnapshotItem> = None;
        if !clean_bvid.is_empty() {
            let url = format!(
                "https://api.bilibili.com/x/web-interface/view?bvid={}",
                urlencoding::encode(clean_bvid)
            );
            if let Ok(json) = self.get_json(&url).await {
                if json["code"].as_i64() == Some(0) {
                    let title = json["data"]["title"].as_str().unwrap_or("").to_string();
                    if !title.is_empty() && title != "已失效视频" {
                        recovered = Some(FavSnapshotItem {
                            bvid: clean_bvid.to_string(),
                            aid: json["data"]["aid"].as_u64().unwrap_or(aid),
                            title,
                            cover: json["data"]["pic"].as_str().unwrap_or("").to_string(),
                            owner_name: json["data"]["owner"]["name"].as_str().unwrap_or("").to_string(),
                            owner_mid: json["data"]["owner"]["mid"].as_u64().unwrap_or(0),
                            intro: json["data"]["desc"].as_str().unwrap_or("").to_string(),
                            duration: json["data"]["duration"].as_u64().unwrap_or(0),
                            folder_id: 0,
                            folder_title: String::new(),
                            captured_at: now_secs(),
                            invalid: true,
                        });
                    }
                }
            }
        }

        // 3. Try public BiliPlus historical cache API by `aid` (best-effort 5s timeout)
        if recovered.is_none() && aid > 0 {
            if let Ok(guest) = reqwest::Client::builder()
                .timeout(Duration::from_secs(5))
                .user_agent("BiliKino/1.5.0")
                .build()
            {
                let bp_url = format!("https://www.biliplus.com/api/view?id={}", aid);
                if let Ok(resp) = guest.get(&bp_url).send().await {
                    if let Ok(json) = resp.json::<Value>().await {
                        let title = json["title"].as_str().unwrap_or("").to_string();
                        if !title.is_empty() && title != "已失效视频" {
                            recovered = Some(FavSnapshotItem {
                                bvid: clean_bvid.to_string(),
                                aid,
                                title,
                                cover: json["pic"].as_str().unwrap_or("").to_string(),
                                owner_name: json["author"].as_str().unwrap_or("").to_string(),
                                owner_mid: json["mid"].as_u64().unwrap_or(0),
                                intro: json["description"].as_str().unwrap_or("").to_string(),
                                duration: 0,
                                folder_id: 0,
                                folder_title: String::new(),
                                captured_at: now_secs(),
                                invalid: true,
                            });
                        }
                    }
                }
            }
        }

        if let Some(mut snap) = recovered {
            {
                let mut store = self.store.lock().await;
                if let Some(old) = store.state.fav_snapshots.get(&snap.bvid) {
                    if snap.folder_id == 0 {
                        snap.folder_id = old.folder_id;
                    }
                    if snap.folder_title.is_empty() {
                        snap.folder_title = old.folder_title.clone();
                    }
                }
                store.state.fav_snapshots.insert(snap.bvid.clone(), snap.clone());
                store.save();
            }
            if !snap.cover.is_empty() && !snap.cover.starts_with("http://127.0.0.1:") {
                snap.cover = self.proxy.img_url(&snap.cover);
            }
            return Ok(Some(snap));
        }

        Ok(None)
    }

    /// Export all snapshotted favorites to Downloads as CSV (UTF-8 BOM for Excel) or JSON.
    pub async fn export_fav_snapshots(&self, format: &str) -> Result<String, String> {
        let items = {
            let store = self.store.lock().await;
            let mut v: Vec<FavSnapshotItem> = store.state.fav_snapshots.values().cloned().collect();
            v.sort_by_key(|a| std::cmp::Reverse(a.captured_at));
            v
        };
        if items.is_empty() {
            return Err("本地收藏夹快照为空，请先浏览收藏夹或点击「全量备份快照」".into());
        }

        let dl = dirs::download_dir()
            .unwrap_or_else(|| std::path::PathBuf::from("."))
            .join("BiliKino");
        let _ = std::fs::create_dir_all(&dl);
        let ts = now_secs();

        if format.eq_ignore_ascii_case("csv") {
            let mut out = String::from("\u{FEFF}BV号,AV号,标题,UP主,收藏夹,状态,时长(秒),原简介,视频链接\n");
            for it in &items {
                out.push_str(&format!(
                    "{},{},{},{},{},{},{},{},https://www.bilibili.com/video/{}\n",
                    csv_escape(&it.bvid),
                    it.aid,
                    csv_escape(&it.title),
                    csv_escape(&it.owner_name),
                    csv_escape(&it.folder_title),
                    if it.invalid { "已失效(已保底)" } else { "正常" },
                    it.duration,
                    csv_escape(&it.intro),
                    it.bvid,
                ));
            }
            let path = dl.join(format!("BiliKino_收藏夹快照_{}.csv", ts));
            std::fs::write(&path, out).map_err(|e| format!("写入 CSV 失败: {}", e))?;
            Ok(path.to_string_lossy().to_string())
        } else {
            let json = serde_json::to_string_pretty(&items)
                .map_err(|e| format!("序列化快照失败: {}", e))?;
            let path = dl.join(format!("BiliKino_收藏夹快照_{}.json", ts));
            std::fs::write(&path, json).map_err(|e| format!("写入 JSON 失败: {}", e))?;
            Ok(path.to_string_lossy().to_string())
        }
    }

    pub async fn record_sponsor_saved(&self, seconds: u64) -> SponsorStats {
        let mut store = self.store.lock().await;
        let (total_saved_seconds, total_skipped_count) = store.record_sponsor_saved(seconds);
        SponsorStats {
            total_saved_seconds,
            total_skipped_count,
        }
    }

    pub async fn revert_sponsor_saved(&self, seconds: u64) -> SponsorStats {
        let mut store = self.store.lock().await;
        let (total_saved_seconds, total_skipped_count) = store.revert_sponsor_saved(seconds);
        SponsorStats {
            total_saved_seconds,
            total_skipped_count,
        }
    }

    pub async fn get_sponsor_stats(&self) -> SponsorStats {
        let store = self.store.lock().await;
        SponsorStats {
            total_saved_seconds: store.state.sponsor_saved_seconds,
            total_skipped_count: store.state.sponsor_skipped_count,
        }
    }

    /// Generate a 100% privacy-safe diagnostic report (NO cookies, NO API keys, NO tokens)
    /// into Downloads for fast GitHub Issue troubleshooting.
    pub async fn export_diagnostic_report(&self) -> Result<String, String> {
        let ffmpeg_available = crate::bili::extras::detect_ffmpeg_path().is_some();
        let report = {
            let store = self.store.lock().await;
            let p = &store.state.prefs;
            DiagnosticReport {
                app_version: env!("CARGO_PKG_VERSION").to_string(),
                os: std::env::consts::OS.to_string(),
                arch: std::env::consts::ARCH.to_string(),
                generated_at: now_secs(),
                logged_in: store.is_logged_in(),
                saved_accounts: store.state.accounts.len(),
                theme: p.theme.clone(),
                backdrop_mode: p.backdrop_mode.clone(),
                preferred_codec: p.preferred_codec.clone(),
                block_pcdn: p.block_pcdn,
                ghost_mode: p.ghost_mode,
                sponsor_block: p.sponsor_block,
                sponsor_saved_seconds: store.state.sponsor_saved_seconds,
                sponsor_skipped_count: store.state.sponsor_skipped_count,
                fav_snapshots_count: store.state.fav_snapshots.len(),
                offline_caches_count: store.state.offline_caches.len(),
                video_notes_count: store.state.video_notes.len(),
                bookmarks_count: store.state.bookmarks.len(),
                blocked_ups_count: p.blocked_ups.len(),
                ffmpeg_available,
            }
        };
        let json = serde_json::to_string_pretty(&report)
            .map_err(|e| format!("生成诊断报告失败: {}", e))?;
        let dl = dirs::download_dir()
            .unwrap_or_else(|| std::path::PathBuf::from("."))
            .join("BiliKino");
        let _ = std::fs::create_dir_all(&dl);
        let path = dl.join(format!(
            "BiliKino_Diagnostic_v{}_{}.json",
            env!("CARGO_PKG_VERSION"),
            now_secs()
        ));
        std::fs::write(&path, json).map_err(|e| format!("保存诊断报告失败: {}", e))?;
        Ok(path.to_string_lossy().to_string())
    }
}
