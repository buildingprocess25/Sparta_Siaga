import {
  deriveQuakeCardStatus,
  type EarthquakeAssessmentSummary,
  type QuakeCardStatus,
} from "@/lib/earthquake-dashboard-status";
import { getClusterZoomTarget, type ClusterZoomTarget } from "@/lib/map/cluster-zoom";

/** The earthquake the map is focused on, with its V1 + MMI summary. Null outside Mode Kejadian. */
export type BranchAssessmentInput = { magnitude: number; summary: EarthquakeAssessmentSummary } | null;

export type BranchMarkerVariant = "dot" | "pill";

/** All branch labels appear from this zoom; below it only red/amber branches keep theirs. */
export const BRANCH_LABEL_MIN_ZOOM = 6;

export function getBranchStatus(branch: string, input: BranchAssessmentInput): QuakeCardStatus | null {
  if (!input) return null;
  return deriveQuakeCardStatus({ magnitude: input.magnitude, assessment: input.summary, branch });
}

export function getBranchMarkerVariant(status: QuakeCardStatus | null, zoom: number): BranchMarkerVariant {
  if (zoom >= BRANCH_LABEL_MIN_ZOOM) return "pill";
  return status && (status.tone === "red" || status.tone === "amber") ? "pill" : "dot";
}

export function getBranchFocusTarget(
  points: ReadonlyArray<{ latitude: number; longitude: number }>,
  zoom: number
): ClusterZoomTarget {
  return getClusterZoomTarget(points, zoom);
}
