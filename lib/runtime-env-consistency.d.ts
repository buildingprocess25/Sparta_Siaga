export interface RuntimeEnvironmentConsistencySummary {
  isDummy: boolean;
  serverEnv: string;
  publicEnv: string | null;
  appBasePath: string;
  workerEnabled: boolean;
}

export function normalizeAppBasePathRaw(raw?: string | null): string;
export function resolveAppBasePathFromEnv(env?: NodeJS.ProcessEnv): string;
export function isDummyRequestedFromEnv(env?: NodeJS.ProcessEnv): boolean;
export function validateRuntimeEnvironmentConsistency(
  env?: NodeJS.ProcessEnv
): RuntimeEnvironmentConsistencySummary;
