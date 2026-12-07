use chrono::{DateTime, Datelike, Days, Local, NaiveDate, NaiveDateTime, NaiveTime, TimeZone, Utc};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

pub const WATCH: [&str; 10] = [
    "NVDA", "MU", "SNDK", "AMD", "AVGO", "GOOGL", "META", "QQQ", "SMH", "SPY",
];

#[derive(Clone, Copy, Debug, Default, Deserialize, Eq, PartialEq, Serialize)]
pub enum Edge {
    Left,
    #[default]
    Right,
}

#[derive(Clone, Copy, Debug, Default, Deserialize, Eq, PartialEq, Serialize)]
pub enum Provider {
    #[default]
    Desk,
    Twelve,
}
impl Provider {
    pub fn label(self) -> &'static str {
        match self {
            Self::Desk => "投资工作台 · 延迟报价",
            Self::Twelve => "Twelve Data · 时效依订阅",
        }
    }
}

#[derive(Clone, Deserialize, Serialize)]
#[serde(default)]
pub struct Config {
    pub width: f32,
    pub edge: Edge,
    pub monitor: String,
    pub top: bool,
    pub floating: bool,
    pub floating_bounds: Option<crate::window::Bounds>,
    pub auto_start: bool,
    pub red_up: bool,
    pub quiet: bool,
    pub stock_on: bool,
    pub weather_location: Option<crate::weather::Location>,
    pub weather_celsius: bool,
    pub stocks: Vec<String>,
    pub rules: Vec<Rule>,
    pub reminders: Vec<Reminder>,
    pub history: Vec<String>,
    pub memo: String,
    pub provider: Provider,
    pub quote_minutes: u64,
    pub compact: bool,
}
impl Default for Config {
    fn default() -> Self {
        Self {
            width: 348.,
            edge: Edge::Right,
            monitor: String::new(),
            top: false,
            floating: false,
            floating_bounds: None,
            auto_start: false,
            red_up: false,
            quiet: false,
            stock_on: true,
            weather_location: None,
            weather_celsius: false,
            stocks: WATCH.map(str::to_owned).to_vec(),
            rules: vec![],
            reminders: vec![],
            history: vec![],
            memo: String::new(),
            provider: Provider::Desk,
            quote_minutes: 6,
            compact: false,
        }
    }
}
impl Config {
    pub fn event(&mut self, text: String) {
        self.history
            .insert(0, format!("{}  {text}", Local::now().format("%m-%d %H:%M")));
        self.history.truncate(80);
    }
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct Quote {
    pub price: f64,
    #[serde(default)]
    pub session_open: Option<f64>,
    pub previous: Option<f64>,
    pub stamp: Option<DateTime<Utc>>,
    #[serde(default)]
    pub source_checked: Option<DateTime<Utc>>,
    pub received: DateTime<Utc>,
    pub provider: Provider,
}
impl Quote {
    pub fn change(&self) -> Option<f64> {
        self.previous
            .filter(|p| *p > 0.0)
            .map(|p| (self.price / p - 1.) * 100.)
    }
}
#[derive(Default, Deserialize, Serialize)]
#[serde(default)]
pub struct Cache {
    pub quotes: BTreeMap<String, Quote>,
    pub weather: Option<crate::weather::Snapshot>,
    pub credits_day: Option<NaiveDate>,
    pub credits_used: usize,
    pub last_credit_spent: Option<DateTime<Utc>>,
}

#[derive(Clone, Copy, Debug, Default, Deserialize, Eq, PartialEq, Serialize)]
pub enum Direction {
    #[default]
    Above,
    Below,
}
impl Direction {
    pub fn label(self) -> &'static str {
        match self {
            Self::Above => "上穿",
            Self::Below => "下穿",
        }
    }
}
#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct Rule {
    pub id: u64,
    pub symbol: String,
    pub target: f64,
    pub direction: Direction,
    pub repeat: bool,
    pub on: bool,
    pub allow_delayed: bool,
}
#[derive(Default)]
pub struct Baseline(Option<(Provider, DateTime<Utc>, f64)>);
impl Baseline {
    pub fn observe(
        &mut self,
        rule: &Rule,
        quote: &Quote,
        now: DateTime<Utc>,
        minutes: u64,
    ) -> bool {
        let Some(stamp) = quote.stamp else {
            self.0 = None;
            return false;
        };
        let age = now.signed_duration_since(stamp).num_seconds();
        let max_age = if rule.allow_delayed { 22 * 60 } else { 3 * 60 };
        if !rule.on
            || !regular_session(now)
            || !regular_session(stamp)
            || !(-30..=max_age).contains(&age)
        {
            self.0 = None;
            return false;
        }
        if self
            .0
            .is_some_and(|(p, last, _)| p == quote.provider && stamp <= last)
        {
            return false;
        }
        let previous = self.0.replace((quote.provider, stamp, quote.price));
        let Some((provider, last, price)) = previous else {
            return false;
        };
        let gap = (stamp - last).num_seconds();
        if provider != quote.provider || !(1..=((minutes as i64 * 2 + 2) * 60)).contains(&gap) {
            return false;
        }
        match rule.direction {
            Direction::Above => price < rule.target && quote.price >= rule.target,
            Direction::Below => price > rule.target && quote.price <= rule.target,
        }
    }
}

#[derive(Clone, Copy, Debug, Default, Deserialize, Eq, PartialEq, Serialize)]
pub enum Repeat {
    #[default]
    Once,
    Daily,
    Weekdays,
    Weekly,
}
impl Repeat {
    pub const ALL: [Self; 4] = [Self::Once, Self::Daily, Self::Weekdays, Self::Weekly];
    pub fn label(self) -> &'static str {
        match self {
            Self::Once => "一次",
            Self::Daily => "每日",
            Self::Weekdays => "工作日",
            Self::Weekly => "每周",
        }
    }
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct Reminder {
    pub id: u64,
    pub title: String,
    pub day: NaiveDate,
    pub time: NaiveTime,
    pub repeat: Repeat,
    pub done_until: Option<NaiveDate>,
    pub notified: Option<NaiveDate>,
    pub snooze: Option<DateTime<Utc>>,
    pub snoozed_day: Option<NaiveDate>,
}
impl Reminder {
    pub fn occurrence(&self, today: NaiveDate) -> Option<NaiveDate> {
        if self.repeat == Repeat::Once {
            return self.occurs_on(self.day).then_some(self.day);
        }
        let mut day = today.max(self.day);
        if let Some(done) = self.done_until {
            day = day.max(done.succ_opt()?);
        }
        for _ in 0..8 {
            if self.occurs_on(day) {
                return Some(day);
            }
            day = day.succ_opt()?;
        }
        None
    }
    pub fn occurs_on(&self, day: NaiveDate) -> bool {
        day >= self.day
            && self.done_until.is_none_or(|done| day > done)
            && match self.repeat {
                Repeat::Once => day == self.day,
                Repeat::Daily => true,
                Repeat::Weekdays => day.weekday().number_from_monday() <= 5,
                Repeat::Weekly => day.weekday() == self.day.weekday(),
            }
    }
    pub fn shown_on(&self, day: NaiveDate) -> bool {
        if let (Some(original), Some(snooze)) = (self.snoozed_day, self.snooze) {
            if day == snooze.with_timezone(&Local).date_naive() {
                return true;
            }
            if day == original {
                return false;
            }
        }
        self.occurs_on(day)
    }
    pub fn time_on(&self, day: NaiveDate) -> NaiveTime {
        self.snooze
            .map(|time| time.with_timezone(&Local))
            .filter(|time| time.date_naive() == day)
            .map(|time| time.time())
            .unwrap_or(self.time)
    }
    pub fn due(&self, now: DateTime<Local>) -> Option<(NaiveDate, DateTime<Utc>)> {
        if let (Some(day), Some(snooze)) = (self.snoozed_day, self.snooze) {
            return Some((day, snooze));
        }
        let day = self.occurrence(now.date_naive())?;
        let due = local_time(day.and_time(self.time))?;
        Some((day, due))
    }
    pub fn complete(&mut self, day: NaiveDate) {
        self.done_until = Some(day);
        self.snooze = None;
        self.snoozed_day = None;
    }
}
pub(crate) fn local_time(mut local: NaiveDateTime) -> Option<DateTime<Utc>> {
    for _ in 0..121 {
        if let Some(dt) = Local.from_local_datetime(&local).earliest() {
            return Some(dt.to_utc());
        }
        local = local.checked_add_signed(chrono::TimeDelta::minutes(1))?;
    }
    None
}

pub fn clean_symbol(input: &str) -> Option<String> {
    let input = input.trim();
    (!input.is_empty()
        && input.len() <= 12
        && input
            .bytes()
            .all(|n| n.is_ascii_alphanumeric() || n == b'.' || n == b'-'))
    .then(|| input.to_ascii_uppercase())
}

pub fn market_close(day: NaiveDate) -> Option<NaiveTime> {
    if !(2026..=2028).contains(&day.year()) || day.weekday().number_from_monday() > 5 {
        return None;
    }
    let closed: &[&str] = match day.year() {
        2026 => &[
            "01-01", "01-19", "02-16", "04-03", "05-25", "06-19", "07-03", "09-07", "11-26",
            "12-25",
        ],
        2027 => &[
            "01-01", "01-18", "02-15", "03-26", "05-31", "06-18", "07-05", "09-06", "11-25",
            "12-24",
        ],
        _ => &[
            "01-17", "02-21", "04-14", "05-29", "06-19", "07-04", "09-04", "11-23", "12-25",
        ],
    };
    let key = day.format("%m-%d").to_string();
    if closed.contains(&key.as_str()) {
        return None;
    }
    let early = matches!(
        (day.year(), key.as_str()),
        (2026, "11-27" | "12-24") | (2027, "11-26") | (2028, "07-03" | "11-24")
    );
    NaiveTime::from_hms_opt(if early { 13 } else { 16 }, 0, 0)
}
pub fn regular_session(utc: DateTime<Utc>) -> bool {
    let eastern = utc.with_timezone(&chrono_tz::America::New_York);
    market_close(eastern.date_naive()).is_some_and(|end| {
        eastern.time() >= NaiveTime::from_hms_opt(9, 30, 0).unwrap() && eastern.time() < end
    })
}
pub fn last_session_before(day: NaiveDate) -> Option<NaiveDate> {
    let mut day = day;
    for _ in 0..9 {
        day = day.checked_sub_days(Days::new(1))?;
        if market_close(day).is_some() {
            return Some(day);
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    fn stamp(s: &str) -> DateTime<Utc> {
        s.parse().unwrap()
    }
    #[test]
    fn session_honors_calendar_and_dst() {
        assert!(!regular_session(stamp("2026-12-25T17:00:00Z")));
        assert!(!regular_session(stamp("2026-11-27T18:30:00Z")));
        assert!(regular_session(stamp("2026-11-27T17:30:00Z")));
        assert!(regular_session(stamp("2027-07-06T14:00:00Z")));
        assert!(!regular_session(stamp("2027-12-24T18:00:00Z")));
    }
    #[test]
    fn above_requires_fresh_ordered_baseline_and_resets_after_gap() {
        let rule = Rule {
            id: 1,
            symbol: "MU".into(),
            target: 100.,
            direction: Direction::Above,
            repeat: true,
            on: true,
            allow_delayed: true,
        };
        let mut baseline = Baseline::default();
        let mut tick = |minute, price, source| {
            let time = stamp(&format!("2026-12-07T16:{minute:02}:00Z"));
            baseline.observe(
                &rule,
                &Quote {
                    price,
                    session_open: None,
                    stamp: Some(time),
                    source_checked: None,
                    previous: None,
                    received: time,
                    provider: source,
                },
                time,
                6,
            )
        };
        assert!(!tick(0, 98., Provider::Desk));
        assert!(tick(6, 103., Provider::Desk));
        assert!(!tick(4, 90., Provider::Desk));
        assert!(!tick(12, 104., Provider::Desk));
        assert!(!tick(18, 98., Provider::Twelve));
        assert!(!tick(40, 110., Provider::Twelve));
        assert!(!tick(46, 99., Provider::Twelve));
        assert!(tick(52, 100., Provider::Twelve));
    }
    #[test]
    fn weekday_and_completion_roll_forward() {
        let friday = NaiveDate::from_ymd_opt(2026, 12, 4).unwrap();
        let mut r = Reminder {
            id: 0,
            title: "晨报".into(),
            day: friday,
            time: NaiveTime::MIN,
            repeat: Repeat::Weekdays,
            done_until: None,
            notified: None,
            snooze: None,
            snoozed_day: None,
        };
        assert_eq!(r.occurrence(friday), Some(friday));
        r.complete(friday);
        assert_eq!(r.occurrence(friday), Some(friday + Days::new(3)));
        r.repeat = Repeat::Once;
        assert_eq!(r.occurrence(friday), None);
    }
}
