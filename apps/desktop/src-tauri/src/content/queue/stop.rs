//! Stops packs of the queue, also one that has left it a moment ago: the page
//! may not know yet which pack installs, and its job may not have begun (#6985).

use tauri::{AppHandle, Manager, Runtime};

use super::{announce, job_key, Lane, Queue, QueueView};
use crate::state::AppState;

impl Lane {
    /// Stops the installing pack, if it is among `keys` (any without `keys`).
    /// Returns it, to be cancelled.
    fn stop(&mut self, keys: Option<&[String]>) -> Option<String> {
        let key = self.running.as_ref().map(|item| item.key.clone());
        let key = key.filter(|key| keys.is_none_or(|keys| keys.contains(key)))?;
        self.stopped = true;
        Some(key)
    }
}

impl Queue {
    /// Whether the player stopped the pack after it left the queue. Its job
    /// asks this as it begins: a stop before that found no job to cancel.
    pub(in crate::content) fn is_stopped(&self, key: &str) -> bool {
        let lane = self.lane();
        lane.stopped && lane.running.as_ref().is_some_and(|item| item.key == key)
    }
}

/// The player stops these packs (all of them without `keys`): those that wait
/// leave the queue, and the one that installs is cancelled.
pub(super) fn stop_installs<R: Runtime>(app: &AppHandle<R>, keys: Option<&[String]>) -> QueueView {
    let queue = app.state::<Queue>();
    let (installing, view) = {
        let mut lane = queue.lane();
        lane.drop_waiting(keys);
        (lane.stop(keys), lane.view())
    };
    // After the lane knows: a job that begins from here on sees it there.
    if let Some(key) = installing {
        app.state::<AppState>().cancel_job(&job_key(&key));
    }
    announce(app, view.clone());
    view
}
