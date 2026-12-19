use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::{Duration, Instant};

use sc_app::{App, Builder, Slice, Store};
use sc_player::Player;
use sc_rpc::RpcError;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tokio::task::AbortHandle;
use ts_rs::TS;

use crate::ui_gate::{Batch, run_projection};

pub const UI_TRACK_CUTS_KEY: &str = "ui.track_cuts";

const CUTS_FILE: &str = "track_cuts.json";
const MAX_SEGMENTS: usize = 8;
const MIN_SEGMENT_LEN: f64 = 0.5;
const START_GRACE_SEC: f64 = 0.35;
const END_LOOKAHEAD_SEC: f64 = 0.08;
const SEEK_DEBOUNCE: Duration = Duration::from_millis(650);
const POLL_INTERVAL: Duration = Duration::from_millis(200);
const PLAYER_NOW_KEY: &str = "player.now";
const PLAYER_QUEUE_KEY: &str = "player.queue";

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct TrackCutSegment {
    pub start: f64,
    pub end: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StoredTrackCuts {
    enabled: bool,
    segments: Vec<TrackCutSegment>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
pub struct TrackCutsView {
    pub urn: Option<String>,
    pub duration_sec: f64,
    pub saved: bool,
    pub enabled: bool,
    pub segments: Vec<TrackCutSegment>,
    pub total_sec: f64,
}

#[derive(Debug, Clone, PartialEq, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TrackCutsSaveArgs {
    pub urn: String,
    pub segments: Vec<TrackCutSegment>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TrackCutsUrnArgs {
    pub urn: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize, TS)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TrackCutsToggleArgs {
    pub urn: String,
    pub enabled: bool,
}

#[derive(Default)]
struct State {
    path: PathBuf,
    entries: HashMap<String, StoredTrackCuts>,
    slice: Option<Slice<TrackCutsView>>,
    last_track_key: Option<(String, i64)>,
    last_auto_seek: Option<Instant>,
}

#[derive(Clone)]
pub(crate) struct TrackCutsController {
    state: Arc<Mutex<State>>,
}

impl TrackCutsController {
    fn new(data_dir: &Path) -> Self {
        let path = data_dir.join(CUTS_FILE);
        let entries = load_entries(&path);
        Self {
            state: Arc::new(Mutex::new(State {
                path,
                entries,
                slice: None,
                last_track_key: None,
                last_auto_seek: None,
            })),
        }
    }

    fn attach(&self, slice: Slice<TrackCutsView>) {
        self.lock().slice = Some(slice);
    }

    fn save(&self, app: &App, urn: String, raw: Vec<TrackCutSegment>) -> Result<TrackCutsView, RpcError> {
        let duration = duration_for(app.state::<Player>(), &urn);
        let normalized = normalize_segments(raw, duration);
        if normalized.is_empty() {
            return Ok(self.clear(app, urn));
        }
        {
            let mut g = self.lock();
            g.entries.insert(
                urn.clone(),
                StoredTrackCuts {
                    enabled: true,
                    segments: normalized.clone(),
                },
            );
            persist_entries(&g.path, &g.entries);
            g.last_auto_seek = None;
        }
        let view = self.publish(app);
        self.enforce_now(app, true);
        Ok(view)
    }

    fn clear(&self, app: &App, urn: String) -> TrackCutsView {
        {
            let mut g = self.lock();
            g.entries.remove(&urn);
            persist_entries(&g.path, &g.entries);
        }
        self.publish(app)
    }

    fn set_enabled(&self, app: &App, urn: String, enabled: bool) -> TrackCutsView {
        {
            let mut g = self.lock();
            if let Some(entry) = g.entries.get_mut(&urn) {
                entry.enabled = enabled;
                persist_entries(&g.path, &g.entries);
            }
            if enabled {
                g.last_auto_seek = None;
            }
        }
        let view = self.publish(app);
        if enabled {
            self.enforce_now(app, false);
        }
        view
    }

    fn use_ab(&self, app: &App, urn: String) -> Result<TrackCutsView, RpcError> {
        let ab = read_ab_loop(app.store());
        let Some((a, b)) = ab else {
            return Ok(self.build_view(app));
        };
        let duration = duration_for(app.state::<Player>(), &urn);
        let end = b.unwrap_or(duration);
        self.save(app, urn, vec![TrackCutSegment { start: a, end }])
    }

    fn build_view(&self, app: &App) -> TrackCutsView {
        let now = read_now_state(app.store());
        let Some(urn) = now.track else {
            return TrackCutsView::default();
        };
        let duration_sec = duration_for(app.state::<Player>(), &urn);
        let g = self.lock();
        if let Some(entry) = g.entries.get(&urn) {
            let total_sec = entry
                .segments
                .iter()
                .map(|s| (s.end - s.start).max(0.0))
                .sum();
            TrackCutsView {
                urn: Some(urn),
                duration_sec,
                saved: true,
                enabled: entry.enabled,
                segments: entry.segments.clone(),
                total_sec,
            }
        } else {
            TrackCutsView {
                urn: Some(urn),
                duration_sec,
                saved: false,
                enabled: false,
                segments: Vec::new(),
                total_sec: 0.0,
            }
        }
    }

    fn publish(&self, app: &App) -> TrackCutsView {
        let view = self.build_view(app);
        if app.drawing()
            && let Some(slice) = self.lock().slice.as_ref()
        {
            slice.set_if_changed(view.clone());
        }
        view
    }

    fn has_active_cuts(&self, store: &Store) -> bool {
        let now = read_now_state(store);
        if !now.playing {
            return false;
        }
        let Some(urn) = now.track else {
            return false;
        };
        let g = self.lock();
        g.entries
            .get(&urn)
            .is_some_and(|e| e.enabled && !e.segments.is_empty())
    }

    fn enforce_now(&self, app: &App, force_start: bool) {
        let store = app.store();
        let now = read_now_state(store);
        let Some(urn) = now.track else {
            let mut g = self.lock();
            g.last_track_key = None;
            g.last_auto_seek = None;
            return;
        };

        let track_key = (urn.clone(), now.play_seq);
        let (is_new_play, segments) = {
            let mut g = self.lock();
            let is_new = g.last_track_key.as_ref() != Some(&track_key);
            if is_new {
                g.last_track_key = Some(track_key);
                g.last_auto_seek = None;
            }
            let segs = g
                .entries
                .get(&urn)
                .filter(|e| e.enabled && !e.segments.is_empty())
                .map(|e| e.segments.clone());
            (is_new, segs)
        };

        let Some(segments) = segments else {
            return;
        };

        let player = app.state::<Player>();
        let pos = player.position();
        let first_start = segments[0].start;

        if (is_new_play || force_start) && pos < first_start - START_GRACE_SEC {
            if self.try_mark_seek() {
                player.seek(first_start);
            }
            return;
        }

        if !now.playing {
            return;
        }

        let Some(action) = decide_action(&segments, pos, read_repeat_one(store)) else {
            return;
        };

        match action {
            CutAction::Seek(target) => {
                if self.try_mark_seek() {
                    player.seek(target);
                }
            }
            CutAction::NextTrack => {
                if self.try_mark_seek() {
                    player.next();
                }
            }
        }
    }

    fn try_mark_seek(&self) -> bool {
        let mut g = self.lock();
        let instant = Instant::now();
        if let Some(last) = g.last_auto_seek
            && instant.duration_since(last) < SEEK_DEBOUNCE
        {
            return false;
        }
        g.last_auto_seek = Some(instant);
        true
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }
}

enum CutAction {
    Seek(f64),
    NextTrack,
}

fn decide_action(segments: &[TrackCutSegment], pos: f64, repeat_one: bool) -> Option<CutAction> {
    let first = segments.first()?;
    if pos < first.start - START_GRACE_SEC {
        return Some(CutAction::Seek(first.start));
    }

    for (idx, seg) in segments.iter().enumerate() {
        if pos >= seg.start - START_GRACE_SEC && pos < seg.end - END_LOOKAHEAD_SEC {
            return None;
        }
        if let Some(next) = segments.get(idx + 1)
            && pos >= seg.end - END_LOOKAHEAD_SEC
            && pos < next.start - START_GRACE_SEC
        {
            return Some(CutAction::Seek(next.start));
        }
    }

    if let Some(last) = segments.last()
        && pos >= last.end - END_LOOKAHEAD_SEC
    {
        return if repeat_one {
            Some(CutAction::Seek(first.start))
        } else {
            Some(CutAction::NextTrack)
        };
    }

    None
}

pub(crate) fn register(app: &mut Builder) {
    let controller = TrackCutsController::new(&app.config().data_dir);
    let slice = app.slice(UI_TRACK_CUTS_KEY, TrackCutsView::default());
    controller.attach(slice);
    app.provide(controller);

    app.method(
        "ui.track_cuts_save",
        |app: App, args: TrackCutsSaveArgs| async move {
            app.state::<TrackCutsController>()
                .save(&app, args.urn, args.segments)
        },
    );
    app.method(
        "ui.track_cuts_clear",
        |app: App, args: TrackCutsUrnArgs| async move {
            Ok::<_, RpcError>(app.state::<TrackCutsController>().clear(&app, args.urn))
        },
    );
    app.method(
        "ui.track_cuts_set_enabled",
        |app: App, args: TrackCutsToggleArgs| async move {
            Ok::<_, RpcError>(
                app.state::<TrackCutsController>()
                    .set_enabled(&app, args.urn, args.enabled),
            )
        },
    );
    app.method(
        "ui.track_cuts_use_ab",
        |app: App, args: TrackCutsUrnArgs| async move {
            app.state::<TrackCutsController>().use_ab(&app, args.urn)
        },
    );
}

pub(crate) fn bind(app: &App) -> [AbortHandle; 2] {
    let controller = app.state::<TrackCutsController>().clone();
    controller.publish(app);

    let ui_app = app.clone();
    let ui_ctrl = controller.clone();
    let drawing = app.watch_drawing();
    let ui_task = app
        .runtime()
        .spawn(async move {
            let store = ui_app.store().clone();
            run_projection(store, drawing, move |batch| {
                let hit = match &batch {
                    Batch::All => true,
                    Batch::Keys(keys) => keys.iter().any(|k| {
                        k == PLAYER_NOW_KEY
                            || k.starts_with("track:")
                            || k.starts_with("local_track:")
                    }),
                };
                if hit {
                    ui_ctrl.publish(&ui_app);
                }
            })
            .await;
        })
        .abort_handle();

    let watch_app = app.clone();
    let watch_ctrl = controller;
    let mut bus = app.store().bus().subscribe();
    let enforce_task = app
        .runtime()
        .spawn(async move {
            let mut ticker = tokio::time::interval(POLL_INTERVAL);
            ticker.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
            loop {
                let has_active = watch_ctrl.has_active_cuts(watch_app.store());
                if has_active {
                    tokio::select! {
                        msg = bus.recv() => match msg {
                            Ok(sc_app::Change::Slice(changed)) if &*changed.key == PLAYER_NOW_KEY => {
                                watch_ctrl.enforce_now(&watch_app, false);
                            }
                            Err(tokio::sync::broadcast::error::RecvError::Lagged(_)) => {
                                watch_ctrl.enforce_now(&watch_app, false);
                            }
                            Ok(_) => {}
                            Err(tokio::sync::broadcast::error::RecvError::Closed) => return,
                        },
                        _ = ticker.tick() => {
                            watch_ctrl.enforce_now(&watch_app, false);
                        }
                    }
                } else {
                    match bus.recv().await {
                        Ok(sc_app::Change::Slice(changed)) if &*changed.key == PLAYER_NOW_KEY => {
                            watch_ctrl.enforce_now(&watch_app, false);
                        }
                        Err(tokio::sync::broadcast::error::RecvError::Lagged(_)) => {
                            watch_ctrl.enforce_now(&watch_app, false);
                        }
                        Ok(_) => {}
                        Err(tokio::sync::broadcast::error::RecvError::Closed) => return,
                    }
                }
            }
        })
        .abort_handle();

    [ui_task, enforce_task]
}

struct NowState {
    track: Option<String>,
    playing: bool,
    play_seq: i64,
}

fn read_now_state(store: &Store) -> NowState {
    let Some(slice) = store.get(PLAYER_NOW_KEY) else {
        return NowState {
            track: None,
            playing: false,
            play_seq: 0,
        };
    };
    let track = slice
        .value
        .get("track")
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
        .map(ToOwned::to_owned);
    let playing = slice
        .value
        .get("playing")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    let play_seq = slice
        .value
        .get("playSeq")
        .and_then(Value::as_i64)
        .unwrap_or(0);
    NowState {
        track,
        playing,
        play_seq,
    }
}

fn read_ab_loop(store: &Store) -> Option<(f64, Option<f64>)> {
    let slice = store.get(PLAYER_NOW_KEY)?;
    let ab = slice.value.get("abLoop")?;
    let a = ab.get("a").and_then(Value::as_f64)?;
    let b = ab.get("b").and_then(Value::as_f64);
    Some((a, b))
}

fn read_repeat_one(store: &Store) -> bool {
    store
        .get(PLAYER_QUEUE_KEY)
        .and_then(|s| s.value.get("repeat").and_then(Value::as_str).map(|r| r == "one"))
        .unwrap_or(false)
}

fn duration_for(player: &Player, urn: &str) -> f64 {
    player
        .current()
        .filter(|t| t.urn == urn)
        .map(|t| f64::from(t.duration) / 1000.0)
        .filter(|d| d.is_finite() && *d > 0.0)
        .unwrap_or(0.0)
}

fn normalize_segments(raw: Vec<TrackCutSegment>, duration: f64) -> Vec<TrackCutSegment> {
    let mut cleaned: Vec<TrackCutSegment> = raw
        .into_iter()
        .filter(|s| s.start.is_finite() && s.end.is_finite())
        .map(|mut s| {
            s.start = s.start.max(0.0);
            if duration > 0.0 {
                s.start = s.start.min(duration);
                s.end = s.end.min(duration);
            }
            s
        })
        .filter(|s| s.end - s.start >= MIN_SEGMENT_LEN)
        .collect();

    cleaned.sort_by(|a, b| a.start.total_cmp(&b.start));

    let mut merged: Vec<TrackCutSegment> = Vec::with_capacity(cleaned.len().min(MAX_SEGMENTS));
    for seg in cleaned {
        if let Some(last) = merged.last_mut()
            && seg.start <= last.end + 0.1
        {
            if seg.end > last.end {
                last.end = seg.end;
            }
            continue;
        }
        if merged.len() >= MAX_SEGMENTS {
            break;
        }
        merged.push(seg);
    }
    merged
}

fn load_entries(path: &Path) -> HashMap<String, StoredTrackCuts> {
    let Ok(raw) = fs::read_to_string(path) else {
        return HashMap::new();
    };
    let Ok(mut map) = serde_json::from_str::<HashMap<String, StoredTrackCuts>>(&raw) else {
        return HashMap::new();
    };
    map.retain(|k, v| !k.is_empty() && !v.segments.is_empty());
    map
}

fn persist_entries(path: &Path, entries: &HashMap<String, StoredTrackCuts>) {
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string_pretty(entries) {
        let tmp = path.with_extension("json.tmp");
        if fs::write(&tmp, json).is_ok() {
            let _ = fs::rename(&tmp, path);
        }
    }
}
