import { branchAnchor, splitBranchRegions, type LatLng } from "./branch-anchor";

export interface BranchRegionInfo {
  /** Only set when the branch has more than one region. 1 is the region with the most stores. */
  region?: { index: number; count: number; branchTotal: number };
  latitude: number;
  longitude: number;
  bounds: { south: number; west: number; north: number; east: number };
}

interface LocatedStore {
  cabang?: string | null;
  latitude: number;
  longitude: number;
}

/**
 * One map dot per branch region: a branch whose stores lie far apart (SIDOARJO, CIKOKOL) gets a
 * dot, count and focus extent for each region instead of one dot that covers half the country.
 */
export function aggregateBranchRegions<S extends LocatedStore, R>(
  stores: S[],
  build: (cabang: string, regionStores: S[], info: BranchRegionInfo) => R | null
): R[] {
  const byBranch = new Map<string, S[]>();
  for (const store of stores) {
    const name = store.cabang || "Lainnya";
    const list = byBranch.get(name);
    if (list) list.push(store);
    else byBranch.set(name, [store]);
  }

  const result: R[] = [];
  byBranch.forEach((branchStores, cabang) => {
    const at = (s: S): LatLng => [s.latitude, s.longitude];
    const regions = splitBranchRegions(branchStores, at);
    regions.forEach((regionStores, idx) => {
      const points = regionStores.map(at);
      const [latitude, longitude] = branchAnchor(points)!;
      const lats = points.map((p) => p[0]);
      const lngs = points.map((p) => p[1]);
      const info: BranchRegionInfo = {
        latitude,
        longitude,
        bounds: { south: Math.min(...lats), west: Math.min(...lngs), north: Math.max(...lats), east: Math.max(...lngs) },
        ...(regions.length > 1 && { region: { index: idx + 1, count: regions.length, branchTotal: branchStores.length } }),
      };
      const item = build(cabang, regionStores, info);
      if (item !== null) result.push(item);
    });
  });
  return result;
}

/** "SIDOARJO" or "SIDOARJO · wilayah 2/4" for the map tooltip and card. */
export function branchRegionLabel(branch: { cabang: string; region?: BranchRegionInfo["region"] }): string {
  return branch.region ? `${branch.cabang} · wilayah ${branch.region.index}/${branch.region.count}` : branch.cabang;
}
