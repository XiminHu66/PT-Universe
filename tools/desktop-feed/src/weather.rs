use crate::net::{self, Failure};
use chrono::{DateTime, NaiveDate, Utc};
use reqwest::blocking::Client;
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
pub struct Location {
    pub name: String,
    latitude: f64,
    longitude: f64,
}
impl Location {
    pub fn new(name: String, latitude: f64, longitude: f64) -> Option<Self> {
        let name = name.trim();
        if name.is_empty()
            || name.chars().count() > 36
            || name.chars().any(char::is_control)
            || !(-90.0..=90.0).contains(&latitude)
            || !(-180.0..=180.0).contains(&longitude)
        {
            return None;
        }
        // City-level resolution. The app never uses device location.
        let round = |coordinate: f64| (coordinate * 10.0).round() / 10.0;
        Some(Self {
            name: name.into(),
            latitude: round(latitude),
            longitude: round(longitude),
        })
    }
    pub fn coordinates(&self) -> (f64, f64) {
        (self.latitude, self.longitude)
    }
}
#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct Day {
    pub date: NaiveDate,
    pub max: f32,
    pub min: f32,
    pub rain: Option<u8>,
    pub code: u8,
}
#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct Snapshot {
    pub location: Location,
    pub updated: DateTime<Utc>,
    pub model_time: DateTime<Utc>,
    pub temperature: f32,
    pub apparent: f32,
    pub code: u8,
    pub days: Vec<Day>,
}
#[derive(Deserialize)]
struct Payload {
    timezone: String,
    current: Current,
    daily: Daily,
}
#[derive(Deserialize)]
struct Current {
    time: String,
    temperature_2m: f32,
    apparent_temperature: f32,
    weather_code: u8,
}
#[derive(Deserialize)]
struct Daily {
    time: Vec<NaiveDate>,
    temperature_2m_max: Vec<f32>,
    temperature_2m_min: Vec<f32>,
    precipitation_probability_max: Vec<Option<u8>>,
    weather_code: Vec<u8>,
}

pub fn fetch(client: &Client, location: &Location) -> Result<Snapshot, Failure> {
    let verified = Location::new(location.name.clone(), location.latitude, location.longitude)
        .ok_or(Failure::Rejected)?;
    let response = client
        .get("https://api.open-meteo.com/v1/forecast")
        .query(&[
            ("latitude", format!("{:.1}", verified.latitude)),
            ("longitude", format!("{:.1}", verified.longitude)),
            (
                "current",
                "temperature_2m,apparent_temperature,weather_code".into(),
            ),
            (
                "daily",
                "temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code"
                    .into(),
            ),
            ("timezone", "auto".into()),
            ("forecast_days", "3".into()),
        ])
        .send()
        .map_err(|_| Failure::Network)?;
    parse(net::json(response)?, verified, Utc::now())
}

fn parse(
    value: serde_json::Value,
    location: Location,
    updated: DateTime<Utc>,
) -> Result<Snapshot, Failure> {
    use chrono::{NaiveDateTime, TimeZone};
    let data: Payload = serde_json::from_value(value).map_err(|_| Failure::Invalid)?;
    let local_time = NaiveDateTime::parse_from_str(&data.current.time, "%Y-%m-%dT%H:%M")
        .map_err(|_| Failure::Invalid)?;
    let zone = data
        .timezone
        .parse::<chrono_tz::Tz>()
        .map_err(|_| Failure::Invalid)?;
    let model_time = zone
        .from_local_datetime(&local_time)
        .latest()
        .ok_or(Failure::Invalid)?
        .to_utc();
    let d = data.daily;
    let length = d.time.len();
    if length != 3
        || d.temperature_2m_max.len() != length
        || d.temperature_2m_min.len() != length
        || d.precipitation_probability_max.len() != length
        || d.weather_code.len() != length
        || d.time.first() != Some(&local_time.date())
        || !d
            .time
            .windows(2)
            .all(|pair| pair[0].succ_opt() == Some(pair[1]))
        || !reasonable(data.current.temperature_2m)
        || !reasonable(data.current.apparent_temperature)
    {
        return Err(Failure::Invalid);
    }
    let mut days = Vec::with_capacity(length);
    for i in 0..length {
        let max = d.temperature_2m_max[i];
        let min = d.temperature_2m_min[i];
        let rain = d.precipitation_probability_max[i];
        if !reasonable(max) || !reasonable(min) || max < min || rain.is_some_and(|x| x > 100) {
            return Err(Failure::Invalid);
        }
        days.push(Day {
            date: d.time[i],
            max,
            min,
            rain,
            code: d.weather_code[i],
        });
    }
    Ok(Snapshot {
        location,
        updated,
        model_time,
        temperature: data.current.temperature_2m,
        apparent: data.current.apparent_temperature,
        code: data.current.weather_code,
        days,
    })
}
fn reasonable(temp: f32) -> bool {
    (-100.0..=85.0).contains(&temp)
}

pub fn description(code: u8) -> &'static str {
    match code {
        0 => "晴",
        1 => "大致晴朗",
        2 => "多云",
        3 => "阴",
        45 | 48 => "雾",
        51 | 53 | 55 => "毛毛雨",
        56 | 57 | 66 | 67 => "冻雨",
        61 | 63 | 65 => "降雨",
        71 | 73 | 75 | 77 => "降雪",
        80..=82 => "阵雨",
        85 | 86 => "阵雪",
        95 | 96 | 99 => "雷雨",
        _ => "天气未知",
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn parses_local_forecast_and_rejects_inconsistent_arrays() {
        let point = Location::new("样例".into(), 52.52, 13.405).unwrap();
        assert_eq!(point.coordinates(), (52.5, 13.4));
        assert!(Location::new("样例".into(), f64::NAN, 5.).is_none());
        let mut payload = json!({"timezone":"Europe/Berlin",
            "current":{"time":"2026-12-07T19:30","temperature_2m":2.1,"apparent_temperature":1.0,"weather_code":3},
            "daily":{"time":["2026-12-07","2026-12-08","2026-12-09"],"temperature_2m_max":[5,7,6],
            "temperature_2m_min":[-1,0,1],"precipitation_probability_max":[null,62,71],"weather_code":[3,61,63]}});
        let value = parse(payload.clone(), point.clone(), Utc::now()).unwrap();
        assert_eq!(value.model_time.to_rfc3339(), "2026-12-07T18:30:00+00:00");
        assert_eq!(value.days[1].rain, Some(62));
        payload["daily"]["temperature_2m_min"] = json!([2, 4]);
        assert!(matches!(
            parse(payload, point, Utc::now()),
            Err(Failure::Invalid)
        ));
    }
}
