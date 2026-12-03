/** Radius circles: the focused earthquake always, every earthquake only once zoomed in to 7 or closer. */
export const V1_RADIUS_ALL_MIN_ZOOM = 7;

export function shouldDrawV1Radius(eqId: string, focusedId: string | null | undefined, zoom: number): boolean {
  return eqId === focusedId || zoom >= V1_RADIUS_ALL_MIN_ZOOM;
}
