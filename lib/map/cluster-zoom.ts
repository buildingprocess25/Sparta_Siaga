export type ClusterZoomTarget =
  | { kind: "bounds"; bounds: [[number, number], [number, number]] }
  | { kind: "center"; lat: number; lng: number; zoom: number };

// Below this span Leaflet's fitBounds degenerates to a zero-size box.
const SAME_POINT_EPSILON = 1e-6;
const MIN_CENTER_ZOOM = 13;
const MAX_ZOOM = 18;

export function getClusterZoomTarget(
  points: ReadonlyArray<{ latitude: number; longitude: number }>,
  currentZoom: number
): ClusterZoomTarget {
  if (points.length === 0) {
    throw new Error("Cluster has no stores to zoom to");
  }

  let south = Infinity;
  let north = -Infinity;
  let west = Infinity;
  let east = -Infinity;
  for (const { latitude, longitude } of points) {
    south = Math.min(south, latitude);
    north = Math.max(north, latitude);
    west = Math.min(west, longitude);
    east = Math.max(east, longitude);
  }

  if (north - south < SAME_POINT_EPSILON && east - west < SAME_POINT_EPSILON) {
    return {
      kind: "center",
      lat: south,
      lng: west,
      zoom: Math.min(Math.max(currentZoom + 3, MIN_CENTER_ZOOM), MAX_ZOOM),
    };
  }

  return {
    kind: "bounds",
    bounds: [
      [south, west],
      [north, east],
    ],
  };
}
