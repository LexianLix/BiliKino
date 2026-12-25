use std::time::{SystemTime, UNIX_EPOCH};

const MIXIN_KEY_ENC_TAB: [usize; 64] = [
    46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35,
    27, 43, 5, 49, 33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13,
    37, 48, 7, 16, 24, 55, 40, 61, 26, 17, 0, 1, 60, 51, 30, 4,
    22, 25, 54, 21, 56, 59, 6, 63, 57, 62, 11, 36, 20, 34, 44, 52,
];

/// Computes the 32-char WBI mixin key from img_key + sub_key.
pub fn get_mixin_key(img_key: &str, sub_key: &str) -> String {
    let orig: Vec<char> = format!("{}{}", img_key, sub_key).chars().collect();
    MIXIN_KEY_ENC_TAB
        .iter()
        .filter_map(|&idx| orig.get(idx).copied())
        .take(32)
        .collect()
}

/// Extracts the filename stem from a Bilibili WBI URL (e.g., ".../abc123.png" -> "abc123").
pub fn extract_key_from_url(url: &str) -> String {
    url.rsplit('/')
        .next()
        .unwrap_or("")
        .split('.')
        .next()
        .unwrap_or("")
        .to_string()
}

fn filter_wbi_value(v: &str) -> String {
    v.chars()
        .filter(|c| !matches!(c, '!' | '\'' | '(' | ')' | '*'))
        .collect()
}

fn encode_wbi_component(s: &str) -> String {
    // Bilibili expects RFC3986 percent encoding with uppercase hex and %20 for space.
    urlencoding::encode(s).replace('+', "%20")
}

/// Signs query parameters with Bilibili WBI (`wts` + `w_rid`) and returns an encoded query string.
pub fn sign_wbi_params(
    mut params: Vec<(String, String)>,
    img_key: &str,
    sub_key: &str,
) -> String {
    let mixin = get_mixin_key(img_key, sub_key);
    let wts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
        .to_string();

    params.retain(|(k, _)| k != "w_rid" && k != "wts");
    params.push(("wts".to_string(), wts));
    params.sort_by(|a, b| a.0.cmp(&b.0));

    let query = params
        .iter()
        .map(|(k, v)| {
            format!(
                "{}={}",
                encode_wbi_component(k),
                encode_wbi_component(&filter_wbi_value(v))
            )
        })
        .collect::<Vec<_>>()
        .join("&");

    let digest = md5::compute(format!("{}{}", query, mixin));
    let w_rid = format!("{:x}", digest);
    format!("{}&w_rid={}", query, w_rid)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mixin_key_matches_official_spec() {
        let img = "7cd084941338484aae1ad9425b84077c";
        let sub = "4932caff0ff746eab6f01bf08b70ac45";
        let mixin = get_mixin_key(img, sub);
        assert_eq!(mixin, "ea1db124af3c7062474693fa704f4ff8");
    }

    #[test]
    fn extract_key_parses_url_stem() {
        assert_eq!(
            extract_key_from_url("https://i0.hdslb.com/bfs/wbi/7cd084941338484aae1ad9425b84077c.png"),
            "7cd084941338484aae1ad9425b84077c"
        );
    }

    #[test]
    fn sign_wbi_appends_wts_and_wrid_and_filters_chars() {
        let q = sign_wbi_params(
            vec![
                ("foo".into(), "114'!*".into()),
                ("bar".into(), "514".into()),
            ],
            "7cd084941338484aae1ad9425b84077c",
            "4932caff0ff746eab6f01bf08b70ac45",
        );
        assert!(q.contains("bar=514"));
        assert!(q.contains("foo=114"));
        assert!(q.contains("&wts="));
        assert!(q.contains("&w_rid="));
    }
}
