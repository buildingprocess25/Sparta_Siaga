export type LatLng = [lat: number, lng: number];

/** Stores further apart than this (~280 km) with no store between them form separate regions. */
export const BRANCH_REGION_GAP_DEG = 2.5;

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/**
 * Where to draw a branch dot: the real store nearest the per-axis median. A plain mean drifts into
 * the sea when stores sit on several islands; a real store is always on land.
 */
export function branchAnchor(points: LatLng[]): LatLng | null {
  if (points.length === 0) return null;
  const mLat = median(points.map((p) => p[0]));
  const mLng = median(points.map((p) => p[1]));
  let best = points[0];
  let bestDist = Infinity;
  for (const p of points) {
    const d = (p[0] - mLat) ** 2 + (p[1] - mLng) ** 2;
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return best;
}

/**
 * Splits one branch's stores into regions that are far apart (SIDOARJO also serves Kalimantan,
 * NTT and Papua; CIKOKOL serves Kijang, Bintan). Single-linkage on a grid, largest region first.
 */
export function splitBranchRegions<T>(items: T[], at: (item: T) => LatLng, gapDeg = BRANCH_REGION_GAP_DEG): T[][] {
  const cellKey = (a: number, b: number) => `${a}_${b}`;
  const cellOf = (p: LatLng) => [Math.floor(p[0] / gapDeg), Math.floor(p[1] / gapDeg)] as const;
  const grid = new Map<string, number[]>();
  const points = items.map(at);
  points.forEach((p, i) => {
    const [a, b] = cellOf(p);
    const key = cellKey(a, b);
    const bucket = grid.get(key);
    if (bucket) bucket.push(i);
    else grid.set(key, [i]);
  });

  const region = new Array<number>(items.length).fill(-1);
  const regions: T[][] = [];
  for (let start = 0; start < items.length; start++) {
    if (region[start] >= 0) continue;
    const id = regions.length;
    const members: T[] = [];
    const stack = [start];
    region[start] = id;
    while (stack.length) {
      const i = stack.pop()!;
      members.push(items[i]);
      const [a, b] = cellOf(points[i]);
      for (let da = -1; da <= 1; da++) {
        for (let db = -1; db <= 1; db++) {
          for (const j of grid.get(cellKey(a + da, b + db)) ?? []) {
            if (region[j] >= 0) continue;
            if (Math.hypot(points[j][0] - points[i][0], points[j][1] - points[i][1]) > gapDeg) continue;
            region[j] = id;
            stack.push(j);
          }
        }
      }
    }
    regions.push(members);
  }
  return regions.sort((x, y) => y.length - x.length);
}
