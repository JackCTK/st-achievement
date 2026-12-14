/**
 * In-process notification that the set of pending access requests changed.
 * The API runs on a single Fly machine, so in-memory fan-out reaches every admin
 * socket. With more machines this must move to Postgres LISTEN/NOTIFY.
 */
type Listener = () => void;

const listeners = new Set<Listener>();

export function onPendingRequestsChanged(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function notifyPendingRequestsChanged(): void {
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      /* one broken socket must not stop the rest */
    }
  }
}
