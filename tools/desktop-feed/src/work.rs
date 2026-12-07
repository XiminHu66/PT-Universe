use crate::{
    model::Provider,
    net::{self, Failure, QuoteBatch},
    weather::{self, Location, Snapshot},
};
use eframe::egui;
use std::{
    sync::mpsc::{self, Receiver, SyncSender},
    thread,
};

pub struct Quotes {
    pub provider: Provider,
    pub symbols: Vec<String>,
    pub key: String,
}
pub enum Update {
    Quotes {
        provider: Provider,
        items: QuoteBatch,
    },
    Weather(Location, Result<Snapshot, Failure>),
}
pub struct Workers {
    pub stock: SyncSender<Quotes>,
    pub weather: SyncSender<Location>,
    pub updates: Receiver<Update>,
}
impl Workers {
    pub fn new(ctx: egui::Context) -> Self {
        let (stock, stock_rx) = mpsc::sync_channel::<Quotes>(1);
        let (weather, weather_rx) = mpsc::sync_channel::<Location>(1);
        let (out, updates) = mpsc::channel();
        let stock_out = out.clone();
        let stock_ctx = ctx.clone();
        thread::spawn(move || {
            let mut client = None;
            while let Ok(job) = stock_rx.recv() {
                let all_errors = |error| {
                    job.symbols
                        .iter()
                        .map(|symbol| (symbol.clone(), Err(error)))
                        .collect()
                };
                let items = match (client.get_or_insert_with(net::client), job.provider) {
                    (Ok(c), Provider::Desk) => job
                        .symbols
                        .iter()
                        .map(|symbol| (symbol.clone(), net::desk_quote(c, symbol)))
                        .collect(),
                    (Ok(c), Provider::Twelve) => {
                        net::twelve_quotes(c, &job.symbols, &job.key).unwrap_or_else(all_errors)
                    }
                    (Err(error), _) => all_errors(*error),
                };
                if stock_out
                    .send(Update::Quotes {
                        provider: job.provider,
                        items,
                    })
                    .is_err()
                {
                    break;
                }
                stock_ctx.request_repaint();
            }
        });
        thread::spawn(move || {
            let mut client = None;
            while let Ok(location) = weather_rx.recv() {
                let result = match client.get_or_insert_with(net::client) {
                    Ok(c) => weather::fetch(c, &location),
                    Err(error) => Err(*error),
                };
                if out.send(Update::Weather(location, result)).is_err() {
                    break;
                }
                ctx.request_repaint();
            }
        });
        Self {
            stock,
            weather,
            updates,
        }
    }
}
