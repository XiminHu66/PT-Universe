use crate::model::{Provider, Quote, last_session_before};
use chrono::{DateTime, NaiveDate, Utc};
use reqwest::{
    Url,
    blocking::{Client, Response},
    dns::{Addrs, Name, Resolve, Resolving},
};
use serde_json::Value;
use std::{
    io::{self, Read},
    net::{IpAddr, ToSocketAddrs},
    sync::Arc,
    time::Duration,
};

const DESK: &str = "https://pt-universe-api.summer07-nanjolno.workers.dev/api/investment/quote";
const TWELVE: &str = "https://api.twelvedata.com/quote";
const LIMIT: u64 = 1_600_000;

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Failure {
    Network,
    Limited,
    Rejected,
    Invalid,
    Access,
}
impl Failure {
    pub fn label(self) -> &'static str {
        match self {
            Self::Network => "连接失败",
            Self::Limited => "源限流",
            Self::Rejected => "来源被拒绝",
            Self::Invalid => "数据无效",
            Self::Access => "无权限或密钥无效",
        }
    }
}

struct PublicDns;
impl Resolve for PublicDns {
    fn resolve(&self, name: Name) -> Resolving {
        Box::pin(async move {
            let entries: Vec<_> = (name.as_str(), 0).to_socket_addrs()?.collect();
            if entries.is_empty() || entries.iter().any(|x| !public_ip(x.ip())) {
                return Err(io::Error::new(
                    io::ErrorKind::PermissionDenied,
                    "non-public destination",
                )
                .into());
            }
            Ok(Box::new(entries.into_iter()) as Addrs)
        })
    }
}

fn public_ip(addr: IpAddr) -> bool {
    match addr {
        IpAddr::V4(v) => {
            let [a, b, c, _] = v.octets();
            !(matches!(a, 0 | 10 | 127 | 224..=255)
                || matches!(
                    (a, b),
                    (100, 64..=127) | (169, 254) | (172, 16..=31) | (192, 168) | (198, 18..=19)
                )
                || matches!(
                    (a, b, c),
                    (192, 0, 0) | (192, 0, 2) | (192, 88, 99) | (198, 51, 100) | (203, 0, 113)
                ))
        }
        IpAddr::V6(v) => {
            if let Some(v4) = v.to_ipv4_mapped() {
                return public_ip(v4.into());
            }
            let seg = v.segments();
            (0x2000..0x4000).contains(&seg[0])
                && !matches!(seg[0], 0x2002 | 0x3fff)
                && !(seg[0] == 0x2001 && (seg[1] < 0x200 || seg[1] == 0xdb8))
        }
    }
}

pub fn public_url(raw: &str) -> Option<Url> {
    if raw.len() > 2048 {
        return None;
    }
    let url = Url::parse(raw).ok()?;
    if url.scheme() != "https"
        || !url.username().is_empty()
        || url.password().is_some()
        || url.port().is_some()
    {
        return None;
    }
    match url.host()? {
        url::Host::Domain(_) => {}
        _ => return None,
    }
    let host = url.host_str()?.trim_end_matches('.').to_ascii_lowercase();
    (host.contains('.')
        && ![
            ".localhost",
            ".local",
            ".internal",
            ".test",
            ".invalid",
            ".onion",
            ".lan",
        ]
        .iter()
        .any(|end| host.ends_with(end)))
    .then_some(url)
}

pub fn client() -> Result<Client, Failure> {
    client_with_timeout(Duration::from_secs(9))
}

pub(crate) fn client_with_timeout(timeout: Duration) -> Result<Client, Failure> {
    Client::builder()
        .https_only(true)
        .no_proxy()
        .dns_resolver(Arc::new(PublicDns))
        .redirect(reqwest::redirect::Policy::none())
        .connect_timeout(Duration::from_secs(4))
        .timeout(timeout)
        .pool_max_idle_per_host(1)
        .pool_idle_timeout(Duration::from_secs(25))
        .user_agent(concat!("DesktopFeed/", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(|_| Failure::Network)
}

fn status(res: &Response) -> Result<(), Failure> {
    if res.status().is_success() {
        return Ok(());
    }
    Err(match res.status().as_u16() {
        429 => Failure::Limited,
        400 | 401 | 403 => Failure::Access,
        300..=399 => Failure::Rejected,
        _ => Failure::Network,
    })
}
fn bytes(res: Response) -> Result<Vec<u8>, Failure> {
    let mut body = Vec::new();
    res.take(LIMIT + 1)
        .read_to_end(&mut body)
        .map_err(|_| Failure::Network)?;
    if body.len() as u64 > LIMIT || body.is_empty() {
        return Err(Failure::Invalid);
    }
    Ok(body)
}

fn number(v: &Value) -> Option<f64> {
    v.as_f64()
        .or_else(|| v.as_str()?.parse().ok())
        .filter(|n| n.is_finite() && *n > 0.)
}
fn quote_of(v: &Value, provider: Provider, now: DateTime<Utc>) -> Option<Quote> {
    let (price, stamp, session_open, previous, source_checked) = match provider {
        Provider::Desk => {
            let q = v.get("quote")?;
            if q["currency"].as_str()? != "USD" {
                return None;
            }
            let stamp = q["lastTradeAt"]
                .as_str()
                .and_then(|s| s.parse::<DateTime<Utc>>().ok());
            let day = stamp.map(|t| t.with_timezone(&chrono_tz::America::New_York).date_naive());
            let session_value = |day: NaiveDate, field: &str| {
                let date = day.to_string();
                q["history"]
                    .as_array()?
                    .iter()
                    .rev()
                    .find(|row| row["d"].as_str() == Some(date.as_str()))
                    .and_then(|row| number(&row[field]))
            };
            (
                number(&q["price"])?,
                stamp,
                day.and_then(|day| session_value(day, "o")),
                day.and_then(last_session_before)
                    .and_then(|day| session_value(day, "c")),
                q["checkedAt"].as_str().and_then(|s| s.parse().ok()),
            )
        }
        Provider::Twelve => {
            if v["currency"].as_str()? != "USD" {
                return None;
            }
            // With interval=1day, timestamp is the session opening time.
            // last_quote_at describes the latest minute used for the current price.
            let stamp = v["last_quote_at"]
                .as_i64()
                .and_then(|s| DateTime::<Utc>::from_timestamp(s, 0));
            (
                number(&v["close"])?,
                stamp,
                number(&v["open"]),
                number(&v["previous_close"]),
                None,
            )
        }
    };
    let stamp = stamp.filter(|t| *t <= now + chrono::TimeDelta::seconds(30));
    Some(Quote {
        price,
        session_open,
        stamp,
        previous,
        source_checked,
        received: now,
        provider,
    })
}

pub(crate) fn json(res: Response) -> Result<Value, Failure> {
    status(&res)?;
    let parsed: Value = serde_json::from_slice(&bytes(res)?).map_err(|_| Failure::Invalid)?;
    if parsed["status"] == "error" {
        return Err(match parsed["code"].as_i64() {
            Some(429) => Failure::Limited,
            Some(400 | 401 | 403) => Failure::Access,
            _ => Failure::Invalid,
        });
    }
    Ok(parsed)
}

pub fn desk_quote(client: &Client, symbol: &str) -> Result<Quote, Failure> {
    let raw = json(
        client
            .get(DESK)
            .query(&[("symbol", symbol)])
            .send()
            .map_err(|_| Failure::Network)?,
    )?;
    if raw["quote"]["symbol"].as_str() != Some(symbol) {
        return Err(Failure::Invalid);
    }
    quote_of(&raw, Provider::Desk, Utc::now()).ok_or(Failure::Invalid)
}
pub type QuoteBatch = Vec<(String, Result<Quote, Failure>)>;

pub fn twelve_quotes(
    client: &Client,
    symbols: &[String],
    key: &str,
) -> Result<QuoteBatch, Failure> {
    let raw = json(
        client
            .get(TWELVE)
            .query(&[
                ("symbol", symbols.join(",")),
                ("interval", "1day".into()),
                ("apikey", key.into()),
            ])
            .send()
            .map_err(|_| Failure::Network)?,
    )?;
    let now = Utc::now();
    Ok(symbols
        .iter()
        .map(|symbol| {
            let value = if symbols.len() == 1 && raw.get("symbol").is_some() {
                &raw
            } else {
                &raw[symbol]
            };
            let result = if value["code"] == 429 {
                Err(Failure::Limited)
            } else if value["status"] == "error" {
                Err(Failure::Access)
            } else if value["symbol"].as_str() != Some(symbol.as_str()) {
                Err(Failure::Invalid)
            } else {
                quote_of(value, Provider::Twelve, now).ok_or(Failure::Invalid)
            };
            (symbol.clone(), result)
        })
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn opening_price_matches_the_quote_session_not_the_last_bar_or_previous_day() {
        let now = "2026-12-07T20:00:00Z".parse().unwrap();
        let mut data = serde_json::json!({"quote": {
            "currency": "USD", "price": 104, "lastTradeAt": "2026-12-07T19:32:00Z",
            "history": [
                {"d": "2026-12-04", "o": 95.0, "c": 100.0},
                {"d": "2026-12-07", "o": 102.0, "c": 104.0},
                {"d": "2026-12-08", "o": 106.0, "c": 110.0}
            ]
        }});
        let quote = quote_of(&data, Provider::Desk, now).unwrap();
        assert_eq!(quote.session_open, Some(102.));
        assert!((quote.change().unwrap() - 4.).abs() < 1e-9);
        data["quote"]["history"][1]["o"] = Value::Null;
        assert_eq!(
            quote_of(&data, Provider::Desk, now).unwrap().session_open,
            None
        );
    }

    #[test]
    fn daily_twelve_bar_uses_last_quote_timestamp_for_age_and_the_day_open_for_display() {
        let now = "2026-12-07T20:00:00Z".parse().unwrap();
        let open = "2026-12-07T14:30:00Z".parse::<DateTime<Utc>>().unwrap();
        let latest = "2026-12-07T19:59:00Z".parse::<DateTime<Utc>>().unwrap();
        let mut data = serde_json::json!({
            "currency": "USD", "close": "100.50", "open": "99.10", "previous_close": "100.00",
            "timestamp": open.timestamp(), "last_quote_at": latest.timestamp()
        });
        let quote = quote_of(&data, Provider::Twelve, now).unwrap();
        assert_eq!(quote.session_open, Some(99.1));
        assert_eq!(quote.stamp, Some(latest));
        assert!((quote.change().unwrap() - 0.5).abs() < 1e-9);
        data["last_quote_at"] = Value::Null;
        assert_eq!(quote_of(&data, Provider::Twelve, now).unwrap().stamp, None);
    }

    #[test]
    fn refuses_unsafe_feed_urls_and_destinations() {
        for host in [
            "https://user@example.com/a",
            "http://example.com",
            "https://127.1/a",
            "https://[::ffff:127.0.0.1]/",
            "https://foo.internal/a",
            "https://example.com:4242/",
        ] {
            assert!(public_url(host).is_none(), "{host}");
        }
        for ip in [
            "127.0.0.1",
            "10.1.2.3",
            "169.254.169.254",
            "100.64.2.3",
            "::ffff:192.168.1.1",
            "fe80::1",
            "::1",
            "fc00::1",
            "2001:db8::1",
        ] {
            assert!(!public_ip(ip.parse().unwrap()), "{ip}");
        }
        assert!(public_url("https://www.ithome.com/rss/").is_some());
        assert!(public_ip("1.1.1.1".parse().unwrap()));
        assert!(public_ip("2606:4700::1111".parse().unwrap()));
    }
}

#[cfg(test)]
mod public_snapshot_tests {
    use super::*;
    #[test]
    #[ignore = "requires independently fetched public HTTP fixture files"]
    fn accepts_production_quote_shapes() {
        let directory = std::env::var("SIDEBAR_FIXTURE_DIRECTORY").expect("set fixture directory");
        for symbol in crate::model::WATCH {
            let response = std::fs::read(format!("{directory}/{symbol}.json")).unwrap();
            let value: Value = serde_json::from_slice(&response).unwrap();
            let q = quote_of(&value, Provider::Desk, Utc::now())
                .unwrap_or_else(|| panic!("invalid quote for {symbol}"));
            assert!(
                q.price > 0.
                    && q.stamp.is_some()
                    && q.session_open.is_some()
                    && q.previous.is_some(),
                "{symbol}"
            );
        }
        let twelve = std::fs::read(format!("{directory}/twelve-public.json")).unwrap();
        let twelve: Value = serde_json::from_slice(&twelve).unwrap();
        let quote = quote_of(&twelve, Provider::Twelve, Utc::now()).unwrap();
        assert!(quote.session_open.is_some() && quote.stamp.is_some() && quote.previous.is_some());
    }
}
