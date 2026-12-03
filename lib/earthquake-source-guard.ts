// Official BMKG/USGS identifiers never contain these markers, so a substring match on IDs is safe.
const ID_MARKER = /test|simul|uji|demo/i;

// Titles carry real place names (e.g. "Pujiharjo", "Demota"), so only whole words count there.
const TITLE_MARKER = /\b(test|testing|simulasi|simulation|simulated|uji|ujicoba|demo)\b/i;

export function isSyntheticEarthquake(eq: {
  id?: string | null;
  title?: string | null;
  provider_event_id?: string | null;
}): boolean {
  return Boolean(
    (eq.id && ID_MARKER.test(eq.id)) ||
      (eq.provider_event_id && ID_MARKER.test(eq.provider_event_id)) ||
      (eq.title && TITLE_MARKER.test(eq.title))
  );
}
