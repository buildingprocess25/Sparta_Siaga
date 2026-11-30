import { syncStoresFromGoogleSheets } from "./google-sheets-sync";
import { syncStoresFromPortal, type MasterSyncOptions } from "./sparta-master-sync";
import { portalStoresEnabled } from "./sparta-master-contract";
import { SpartaIntegrationError } from "./sparta-identity";
import { isDummyEnvironment, isDummyEnvironmentRequested } from "./environment-policy";

export function syncMasterStores(options?: MasterSyncOptions) {
  if (isDummyEnvironment() || isDummyEnvironmentRequested()) {
    throw new SpartaIntegrationError(
      "DUMMY_EXTERNAL_SIDE_EFFECT_BLOCKED",
      "Sinkronisasi master toko aktual dinonaktifkan pada Ekosistem Dummy.",
      403
    );
  }
  return portalStoresEnabled() ? syncStoresFromPortal(options) : syncStoresFromGoogleSheets();
}
