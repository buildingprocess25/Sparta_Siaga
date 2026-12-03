/**
 * SPARTA SIAGA — External Maintenance Systems URL Configuration
 * Mengelola tautan kerja operasional BMS dan BES secara terpusat dan terverifikasi.
 */

import { isDummyEnvironmentRequested } from "./app-base-path";

export interface ExternalSystemConfig {
  name: string;
  targetRole: "BMS" | "BES" | "BBS";
  tkpType: "toko" | "dc" | "building";
  isConfigured: boolean;
  url: string | null;
  statusLabel: string;
}

export function getExternalSystemConfig(tkpType: "toko" | "dc" | "building"): ExternalSystemConfig {
  if (isDummyEnvironmentRequested()) {
    return {
      name:
        tkpType === "dc"
          ? "Sistem Kerja Engineering BES (Warehouse / DC)"
          : tkpType === "building"
          ? "Sistem Kerja Building / BnM Mantra (Gedung/Kantor)"
          : "Sistem Kerja Sparta Maintenance BMS (Gerai Toko)",
      targetRole: tkpType === "dc" ? "BES" : tkpType === "building" ? "BBS" : "BMS",
      tkpType,
      isConfigured: false,
      url: null,
      statusLabel: "Tautan sistem eksternal dinonaktifkan pada Ekosistem Dummy.",
    };
  }
  if (tkpType === "dc") {
    const rawUrl =
      process.env.NEXT_PUBLIC_BES_SYSTEM_URL?.trim() ||
      process.env.BES_SYSTEM_URL?.trim() ||
      "";

    const isConfigured = Boolean(rawUrl && (rawUrl.startsWith("http://") || rawUrl.startsWith("https://")));

    return {
      name: "Sistem Kerja Engineering BES (Warehouse / DC)",
      targetRole: "BES",
      tkpType: "dc",
      isConfigured,
      url: isConfigured ? rawUrl : null,
      statusLabel: isConfigured
        ? "Tautan Sistem BES Tersedia"
        : "Tautan Sistem BES Belum Dikonfigurasi (Atur NEXT_PUBLIC_BES_SYSTEM_URL di environment)",
    };
  }
  if (tkpType === "building") {
    const rawUrl =
      process.env.NEXT_PUBLIC_BBS_SYSTEM_URL?.trim() ||
      process.env.BBS_SYSTEM_URL?.trim() ||
      "";

    const isConfigured = Boolean(rawUrl && (rawUrl.startsWith("http://") || rawUrl.startsWith("https://")));

    return {
      name: "Sistem Kerja Building / BnM Mantra (Gedung/Kantor)",
      targetRole: "BBS",
      tkpType: "building",
      isConfigured,
      url: isConfigured ? rawUrl : null,
      statusLabel: isConfigured
        ? "Tautan Sistem BBS Tersedia"
        : "Tautan Sistem BBS Belum Dikonfigurasi (Atur NEXT_PUBLIC_BBS_SYSTEM_URL di environment)",
    };
  }

  const rawUrl =
    process.env.NEXT_PUBLIC_BMS_SYSTEM_URL?.trim() ||
    process.env.BMS_SYSTEM_URL?.trim() ||
    "";

  const isConfigured = Boolean(rawUrl && (rawUrl.startsWith("http://") || rawUrl.startsWith("https://")));

  return {
    name: "Sistem Kerja Sparta Maintenance BMS (Gerai Toko)",
    targetRole: "BMS",
    tkpType: "toko",
    isConfigured,
    url: isConfigured ? rawUrl : null,
    statusLabel: isConfigured
      ? "Tautan Sistem BMS Tersedia"
      : "Tautan Sistem BMS Belum Dikonfigurasi (Atur NEXT_PUBLIC_BMS_SYSTEM_URL di environment)",
  };
}
