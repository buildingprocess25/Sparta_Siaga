"use client";

import React, { useState, useEffect } from "react";
import Image from "next/image";
import {
  ShieldAlert,
  Loader2,
  LogIn,
  Terminal,
  Building2,
  ChevronRight,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Eye,
  Database,
  Lock,
} from "lucide-react";
import { isDummyClientMode, withAppBasePath } from "@/lib/app-base-path";

interface DevRoleOption {
  id: string;
  name: string;
  badge: string;
  description: string;
  requiresBranch: boolean;
  scope: string;
}

const DEV_ROLES: DevRoleOption[] = [
  {
    id: "sysadmin",
    name: "System Administrator",
    badge: "SYSADMIN",
    description: "Akses teknis tertinggi, konfigurasi sistem & audit data",
    requiresBranch: false,
    scope: "Head Office (National)",
  },
  {
    id: "admin",
    name: "Admin HO",
    badge: "HO ADMIN",
    description: "Monitoring nasional & pembuatan Instruksi Manajemen",
    requiresBranch: false,
    scope: "Head Office (National)",
  },
  {
    id: "bm",
    name: "BnM Manajer",
    badge: "BM / BNM",
    description: "Review & konfirmasi hasil pemeriksaan lapangan",
    requiresBranch: true,
    scope: "Branch Level",
  },
  {
    id: "bmc",
    name: "BMC",
    badge: "BMC",
    description: "Koordinator Perawatan Toko Cabang",
    requiresBranch: true,
    scope: "Branch Level",
  },
  {
    id: "bec",
    name: "BEC",
    badge: "BEC",
    description: "Koordinator Engineering DC & Fasilitas",
    requiresBranch: true,
    scope: "Branch Level",
  },
  {
    id: "bbc",
    name: "BBC",
    badge: "BBC",
    description: "Koordinator Gedung & Bangunan Cabang",
    requiresBranch: true,
    scope: "Branch Level",
  },
  {
    id: "bms",
    name: "BMS",
    badge: "BMS",
    description: "Pemeriksaan lapangan toko & upload bukti foto",
    requiresBranch: true,
    scope: "Branch Level",
  },
  {
    id: "bes",
    name: "BES",
    badge: "BES",
    description: "Pemeriksaan lapangan DC & fasilitas distribusi",
    requiresBranch: true,
    scope: "Branch Level",
  },
  {
    id: "bbs",
    name: "BBS",
    badge: "BBS",
    description: "Pemeriksaan bangunan gedung & infrastruktur",
    requiresBranch: true,
    scope: "Branch Level",
  },
];

const DEFAULT_BRANCHES = ["BANDUNG", "CIKOKOL"];

function formatBranchLabel(branch: string): { label: string; code?: string } {
  if (branch === "BANDUNG") return { label: "Cabang Bandung", code: "BDG" };
  if (branch === "CIKOKOL") return { label: "Cabang Cikokol", code: "CKL" };
  return { label: branch };
}

export default function LoginPage() {
  const [loading, setLoading] = useState(false);
  const [initLoading, setInitLoading] = useState(true);
  const [isDevMode, setIsDevMode] = useState(false);
  const [isDummyMode, setIsDummyMode] = useState<boolean>(() => isDummyClientMode());
  const [dummyIdentifier, setDummyIdentifier] = useState("");
  const [dummyPassword, setDummyPassword] = useState("");
  const [testEnvironment, setTestEnvironment] = useState(false);
  const [isReadOnlyMode, setIsReadOnlyMode] = useState(false);
  const [gateEnabled, setGateEnabled] = useState(false);
  const [passcode, setPasscode] = useState("");
  const [selectedRoleId, setSelectedRoleId] = useState("sysadmin");
  const [availableBranches, setAvailableBranches] = useState<string[]>(DEFAULT_BRANCHES);
  const [selectedBranch, setSelectedBranch] = useState("BANDUNG");
  const [error, setError] = useState("");
  const [ssoPortalUrl, setSsoPortalUrl] = useState(
    process.env.NEXT_PUBLIC_SPARTA_LOGIN_URL || "https://sparta-alfamart.web.id"
  );

  useEffect(() => {
    if (typeof window === "undefined") return;

    const params = new URLSearchParams(window.location.search);
    const err = params.get("error");
    if (err) {
      const errorMap: Record<string, string> = {
        MissingToken: "Token peluncuran SSO tidak ditemukan. Silakan buka kembali melalui Portal SPARTA.",
        InvalidToken: "Token SSO tidak valid atau sudah kedaluwarsa. Silakan coba kembali dari Portal SPARTA.",
        TokenExpired: "Sesi token peluncuran SSO kedaluwarsa (batas 2 menit). Buka kembali modul SIAGA dari Portal SPARTA.",
        TokenConsumed: "Token SSO telah digunakan. Silakan klik kembali modul SIAGA di Portal SPARTA.",
        ModuleMismatch: "Token SSO tidak diperuntukkan bagi modul SPARTA SIAGA.",
        UnauthorizedModule: "Akun Anda tidak memiliki otorisasi akses modul SPARTA SIAGA di Portal SPARTA.",
        InvalidPayload: "Data autentikasi pengguna dari Portal SPARTA tidak valid.",
        UserNotFound: "Akun Anda belum terdaftar di database SIAGA. Hubungi Administrator untuk sinkronisasi.",
        InactiveAccount: "Akun Anda berstatus nonaktif di database SIAGA. Hubungi Administrator.",
        AmbiguousIdentity: "Konflik identitas terdeteksi pada akun Anda. Hubungi Administrator.",
        DeactivatedRole: "Peran pengguna Anda dinonaktifkan dari sistem SIAGA.",
        PendingSsoGrant: "Akun Anda terdaftar di SIAGA, menunggu otorisasi modul 'siaga' di Portal SPARTA SSO.",
        UnmatchedSso: "Akun Anda belum terdaftar di Portal SPARTA SSO. Hubungi Administrator.",
        PendingReview: "Akun Anda masih dalam proses review perizinan oleh Administrator.",
        UserBlocked: "Akses akun Anda telah dinonaktifkan.",
        SessionCreationFailed: "Gagal membuat sesi login perangkat SIAGA. Silakan coba lagi.",
        SsoServiceUnavailable: "Layanan autentikasi SPARTA Portal sedang tidak dapat dihubungi.",
        ReadOnlyDevMode: "Login SSO dinonaktifkan pada mode Development Production Read-Only. Gunakan Quick Login di bawah.",
        DummyModeSsoDisabled: "Portal SSO dinonaktifkan pada Ekosistem Dummy. Masuk menggunakan kredensial akun dummy.",
        ServerError: "Terjadi kesalahan internal saat memproses autentikasi SSO.",
      };
      setError(errorMap[err] || `Autentikasi SSO gagal (${err}). Silakan coba kembali.`);
    }

    // Determine environment policy
    fetch(withAppBasePath("/api/auth/env-status"))
      .then((res) => res.json())
      .then((data) => {
        if (data.ssoPortalUrl) {
          setSsoPortalUrl(data.ssoPortalUrl);
        }

        if (data.isDummyMode === true) {
          setIsDummyMode(true);
          setIsDevMode(false);
          setTestEnvironment(false);
          setInitLoading(false);
          return;
        }

        setIsDummyMode(false);
        setTestEnvironment(data.isTestEnvironment === true);
        setIsReadOnlyMode(data.isReadOnlyMode === true);
        setGateEnabled(data.gateEnabled === true);
        if (Array.isArray(data.availableBranches) && data.availableBranches.length > 0) {
          setAvailableBranches(data.availableBranches);
          setSelectedBranch((prev) =>
            data.availableBranches.includes(prev) ? prev : data.availableBranches[0]
          );
        }

        if (data.isTestEnvironment) {
          setIsDevMode(data.isQuickLoginAllowed === true);
          setInitLoading(false);
        } else {
          setIsDevMode(false);
          if (data.environment === "production" && !err && data.ssoPortalUrl) window.location.href = data.ssoPortalUrl;
          else setInitLoading(false);
        }
      })
      .catch(() => {
        setIsDevMode(false);
        setInitLoading(false);
      });
  }, []);

  const handleQuickLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const res = await fetch(withAppBasePath("/api/auth/quick-login"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          role: selectedRoleId,
          branch: selectedBranch,
        }),
      });

      const data = await res.json();

      if (res.ok && data.success) {
        window.location.href = withAppBasePath(data.redirectTo || "/");
      } else {
        setError(data.message || data.error || "Gagal masuk menggunakan Quick Login.");
      }
    } catch {
      setError("Terjadi kesalahan jaringan saat melakukan login.");
    } finally {
      setLoading(false);
    }
  };

  const handleGate = async (e: React.FormEvent) => {
    e.preventDefault(); setLoading(true); setError("");
    try {
      const res = await fetch(withAppBasePath("/api/auth/gate-verify"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ passcode }) });
      if (res.ok) window.location.replace(withAppBasePath("/login"));
      else setError(res.status === 429 ? "Terlalu banyak percobaan. Coba lagi nanti." : "Gate gagal diverifikasi.");
    } catch { setError("Gate tidak dapat dihubungi."); }
    finally { setPasscode(""); setLoading(false); }
  };

  const handleDummyLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const res = await fetch(withAppBasePath("/api/auth/login"), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          identifier: dummyIdentifier.trim(),
          password: dummyPassword,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        window.location.href = data.redirect || withAppBasePath("/");
        return;
      }

      if (res.status === 429) {
        const waitSec = data.retryAfterSeconds ? ` Coba lagi dalam ${data.retryAfterSeconds} detik.` : "";
        setError((data.error || "Terlalu banyak percobaan login gagal.") + waitSec);
      } else {
        setError(data.error || "Username/Email atau password dummy tidak valid.");
      }
    } catch {
      setError("Terjadi kesalahan jaringan saat melakukan login dummy.");
    } finally {
      setDummyPassword("");
      setLoading(false);
    }
  };

  const selectedRole = DEV_ROLES.find((r) => r.id === selectedRoleId) || DEV_ROLES[0];

  if (isDummyMode && !initLoading) {
    return (
      <div className="min-h-screen bg-[#f5f7f9] flex flex-col justify-center items-center p-4">
        <div className="w-full max-w-md bg-white rounded-2xl shadow-lg overflow-hidden border border-slate-200">
          <div className="bg-[#123B6D] p-7 text-center flex flex-col items-center">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-black tracking-wider uppercase bg-[#F6C800] text-slate-950 mb-4">
              <Database className="w-3.5 h-3.5" />
              EKOSISTEM DUMMY
            </span>
            <div className="w-14 h-14 relative bg-white/10 rounded-xl p-2 mb-3">
              <Image src={withAppBasePath("/brand/building_logo.png")} alt="SPARTA Logo" fill className="object-contain" priority />
            </div>
            <h1 className="text-xl font-black text-white tracking-wider">SPARTA SIAGA</h1>
            <p className="text-blue-200 text-xs mt-1">
              Lingkungan Pengujian Terisolasi (Database siaga_dummy)
            </p>
          </div>

          <div className="p-6 sm:p-7">
            <div className="mb-5 p-3.5 bg-amber-50 text-amber-950 rounded-xl border border-amber-200 text-xs leading-relaxed">
              <strong>Mode Dummy Aktif:</strong> Hanya akun dummy terdaftar (<code className="font-mono">dummy.&lt;role&gt;.&lt;cabang&gt;</code> atau <code className="font-mono">dummy.ho.admin</code>) yang dapat masuk. Notifikasi dan integrasi aktual dinonaktifkan.
            </div>

            {error && (
              <div
                role="alert"
                aria-live="polite"
                className="mb-5 p-3.5 bg-red-50 text-red-800 rounded-xl border border-red-200 flex items-start gap-2.5 text-xs font-semibold"
              >
                <ShieldAlert className="w-4 h-4 mt-0.5 shrink-0 text-red-600" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleDummyLogin} className="space-y-4">
              <div>
                <label htmlFor="dummy-identifier" className="block text-xs font-bold text-slate-700 mb-1.5">
                  Username / Email Dummy
                </label>
                <input
                  id="dummy-identifier"
                  type="text"
                  autoComplete="username"
                  required
                  maxLength={128}
                  value={dummyIdentifier}
                  onChange={(e) => setDummyIdentifier(e.target.value)}
                  placeholder="Contoh: dummy.bmc.sidoarjo"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-[#123B6D]"
                />
              </div>

              <div>
                <label htmlFor="dummy-password" className="block text-xs font-bold text-slate-700 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="dummy-password"
                    type="password"
                    autoComplete="current-password"
                    required
                    maxLength={1024}
                    value={dummyPassword}
                    onChange={(e) => setDummyPassword(e.target.value)}
                    placeholder="Masukkan password akun dummy"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-hidden focus:ring-2 focus:ring-[#123B6D]"
                  />
                  <Lock className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 px-4 bg-[#123B6D] hover:bg-[#0e2e56] text-white font-bold rounded-xl shadow-sm transition-colors disabled:opacity-60 disabled:cursor-not-allowed flex justify-center items-center gap-2 text-sm min-h-[44px]"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Memverifikasi Kredensial...</span>
                  </>
                ) : (
                  <>
                    <LogIn className="w-4 h-4" />
                    <span>Masuk Ekosistem Dummy</span>
                  </>
                )}
              </button>
            </form>
          </div>
        </div>
      </div>
    );
  }

  // Initial redirecting state for Production when visiting /login without error
  if (initLoading && !error && !isDevMode) {
    return (
      <div className="min-h-screen bg-[#f5f7f9] flex flex-col justify-center items-center p-4">
        <div className="w-full max-w-md bg-white rounded-3xl shadow-xl p-8 text-center flex flex-col items-center">
          <Loader2 className="w-8 h-8 text-[#123B6D] animate-spin mb-4" />
          <p className="text-sm font-bold text-slate-800">Memeriksa environment...</p>
          <p className="text-xs text-slate-500 mt-1">Memeriksa kebijakan autentikasi.</p>
        </div>
      </div>
    );
  }

  if (testEnvironment && !isDevMode) return (
    <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
      <form onSubmit={handleGate} className="w-full max-w-md bg-white rounded-2xl shadow-lg p-6 space-y-4">
        <h1 className="text-xl font-bold text-slate-900">SPARTA SIAGA — Gate Access</h1>
        <p className="text-sm text-slate-600">
          {isReadOnlyMode
            ? "Mode Development Read-Only (data aktual Production, khusus akses lokal berwenang)."
            : "Lingkungan Development terproteksi Gate. Hanya penguji berwenang."}
        </p>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        {!gateEnabled && <p className="text-sm text-amber-800">Gate belum diaktifkan oleh administrator.</p>}
        <label className="block text-sm font-medium text-slate-800">Gate passcode
          <input type="password" autoComplete="off" required maxLength={1024} value={passcode} onChange={e => setPasscode(e.target.value)} className="mt-2 w-full rounded-lg border p-3" />
        </label>
        <button disabled={loading || !gateEnabled} className="w-full rounded-lg bg-[#123B6D] text-white p-3 disabled:opacity-50">Verifikasi</button>
      </form>
    </div>
  );

  // Production Error Screen (SSO Portal Re-entry)
  if (!isDevMode) {
    return (
      <div className="min-h-screen bg-[#f5f7f9] flex flex-col justify-center items-center p-4">
        <div className="w-full max-w-md bg-white rounded-3xl shadow-xl overflow-hidden">
          <div className="bg-[#123B6D] p-8 text-center flex flex-col items-center">
            <div className="w-16 h-16 relative bg-white/10 rounded-xl p-2 mb-4">
              <Image src={withAppBasePath("/brand/building_logo.png")} alt="SPARTA Logo" fill className="object-contain" priority />
            </div>
            <h1 className="text-2xl font-black text-white tracking-widest mb-1">SPARTA SIAGA</h1>
            <p className="text-blue-200 text-xs font-medium tracking-wider uppercase">
              Sistem Mitigasi &amp; Peringatan Bencana
            </p>
          </div>

          <div className="p-8">
            {error ? (
              <div
                role="alert"
                aria-live="polite"
                className="mb-6 p-4 bg-amber-50 text-amber-900 rounded-2xl border border-amber-200 flex items-start gap-3 shadow-xs"
              >
                <AlertTriangle className="w-5 h-5 mt-0.5 shrink-0 text-amber-600" />
                <div className="flex-1">
                  <p className="font-bold text-sm text-amber-900">Perhatian Autentikasi</p>
                  <p className="text-xs text-amber-800 mt-1 leading-relaxed">{error}</p>
                </div>
              </div>
            ) : (
              <div className="mb-6 p-4 bg-blue-50 text-blue-900 rounded-2xl border border-blue-200 text-center">
                <p className="font-bold text-sm">Autentikasi Tunggal Terpusat</p>
                <p className="text-xs text-blue-700 mt-1">
                  Akses SPARTA SIAGA wajib melalui Portal SPARTA SSO.
                </p>
              </div>
            )}

            <a
              href={ssoPortalUrl}
              className="w-full py-3.5 px-4 bg-[#123B6D] hover:bg-[#0e2e56] text-white font-bold rounded-xl shadow-md transition-all flex justify-center items-center gap-2 text-sm group"
            >
              <LogIn className="w-4 h-4 text-blue-200 group-hover:translate-x-0.5 transition-transform" />
              <span>Buka Portal SPARTA SSO</span>
            </a>

            <div className="mt-8 text-center text-xs text-slate-500">
              Direct password login ditiadakan untuk menjaga keamanan identitas dan hak akses modul.
            </div>
          </div>
        </div>
      </div>
    );
  }

  // DEVELOPMENT — Quick Login with 9 Role Selection (Isolated DB or Production Read-Only)
  return (
    <div className="min-h-screen bg-[#0f172a] flex flex-col justify-center items-center p-4 py-8">
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-3xl shadow-2xl overflow-hidden border border-slate-800">
        {/* Header Branding */}
        <div className="bg-[#123B6D] p-6 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 relative bg-white/10 rounded-xl p-2 shrink-0">
              <Image src={withAppBasePath("/brand/building_logo.png")} alt="SPARTA Logo" fill className="object-contain" priority />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-black tracking-wide">SPARTA SIAGA</h1>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-400 text-slate-950 tracking-wider">
                  <Terminal className="w-3 h-3" />
                  DEVELOPMENT
                </span>
              </div>
              <p className="text-blue-200 text-xs mt-0.5">
                {isReadOnlyMode
                  ? "Quick Login • Data Aktual Production (Read-Only)"
                  : "Quick Login & Role Simulator • Isolated Aiven DB"}
              </p>
            </div>
          </div>

          <div className="hidden sm:block text-right">
            <span
              className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-3 py-1.5 rounded-lg border ${
                isReadOnlyMode
                  ? "bg-amber-400/20 text-amber-200 border-amber-300/40"
                  : "bg-white/10 text-blue-200 border-white/15"
              }`}
            >
              {isReadOnlyMode ? <Eye className="w-3.5 h-3.5" /> : <Database className="w-3.5 h-3.5" />}
              {isReadOnlyMode ? "Production Read-Only" : "Isolated Aiven DB"}
            </span>
          </div>
        </div>

        {/* Development Quick Login Body */}
        <div className="p-6 sm:p-8">
          {isReadOnlyMode && (
            <div className="mb-5 p-3.5 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 rounded-xl text-xs border border-amber-200 dark:border-amber-800 flex items-start gap-2.5">
              <Eye className="w-4 h-4 mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
              <div className="leading-relaxed">
                <strong>Mode Data Aktual Read-Only aktif:</strong> terhubung ke PostgreSQL Production dengan hak <code className="font-mono">SELECT</code> saja. Sesi Quick Login disimpan di memori lokal; semua tulis DB, simulasi, provisioning, worker, dan notifikasi diblokir.
              </div>
            </div>
          )}

          <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-600" />
                Pilih Role Developer
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Pilih salah satu dari 9 role resmi untuk testing UI, tampilan data, dan RBAC tanpa SSO.
              </p>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-6 p-3.5 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-300 rounded-xl text-xs font-semibold border border-red-200 dark:border-red-900 flex items-start gap-2.5"
            >
              <ShieldAlert className="w-4 h-4 mt-0.5 shrink-0 text-red-600" />
              <div className="flex-1">
                <p className="font-bold">{error}</p>
              </div>
            </div>
          )}

          <form onSubmit={handleQuickLogin} className="space-y-6">
            {/* 9 Roles Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 max-h-[340px] overflow-y-auto pr-1">
              {DEV_ROLES.map((role) => {
                const isSelected = selectedRoleId === role.id;
                return (
                  <button
                    key={role.id}
                    type="button"
                    onClick={() => setSelectedRoleId(role.id)}
                    className={`p-3 rounded-xl border text-left transition-all relative flex flex-col justify-between min-h-[96px] ${
                      isSelected
                        ? "border-[#123B6D] bg-blue-50/70 dark:bg-blue-950/40 ring-2 ring-[#123B6D] dark:ring-blue-400"
                        : "border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-white dark:bg-slate-900/60"
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                          {role.badge}
                        </span>
                        {isSelected && <CheckCircle2 className="w-4 h-4 text-[#123B6D] dark:text-blue-400 shrink-0" />}
                      </div>
                      <p className="text-xs font-bold text-slate-900 dark:text-white leading-tight">
                        {role.name}
                      </p>
                    </div>

                    <p className="text-[10px] text-slate-500 dark:text-slate-400 line-clamp-2 mt-1">
                      {role.description}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Branch Selector for Branch-Scoped Roles */}
            {selectedRole.requiresBranch ? (
              <div className="p-4 bg-slate-50 dark:bg-slate-800/50 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-3">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  Pilih Cabang Penugasan ({selectedRole.name})
                </label>
                {availableBranches.length <= 2 ? (
                  <div className="grid grid-cols-2 gap-3">
                    {availableBranches.map((branchName) => {
                      const meta = formatBranchLabel(branchName);
                      return (
                        <button
                          key={branchName}
                          type="button"
                          onClick={() => setSelectedBranch(branchName)}
                          className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all text-center flex items-center justify-center gap-2 ${
                            selectedBranch === branchName
                              ? "bg-[#123B6D] text-white border-[#123B6D] shadow-sm"
                              : "bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                          }`}
                        >
                          <span>{meta.label}</span>
                          {meta.code && <span className="text-[10px] opacity-75">({meta.code})</span>}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <select
                    aria-label="Pilih Cabang Penugasan"
                    value={selectedBranch}
                    onChange={(e) => setSelectedBranch(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100"
                  >
                    {availableBranches.map((branchName) => (
                      <option key={branchName} value={branchName}>
                        {branchName}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            ) : (
              <div className="p-3 bg-blue-50/50 dark:bg-blue-950/20 rounded-xl border border-blue-100 dark:border-blue-900/40 text-xs text-blue-800 dark:text-blue-300 flex items-center justify-between">
                <span>Scope Wilayah: <strong>{selectedRole.scope}</strong></span>
                <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400">Semua Cabang / Nasional</span>
              </div>
            )}

            {/* Submit Action */}
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 bg-[#123B6D] hover:bg-[#0e2e56] text-white font-bold rounded-xl shadow-md transition-all disabled:opacity-70 disabled:cursor-not-allowed flex justify-center items-center gap-2 text-sm focus:outline-hidden focus:ring-2 focus:ring-[#123B6D] focus:ring-offset-2"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Membuat Sesi Developer...</span>
                </>
              ) : (
                <>
                  <span>Masuk sebagai {selectedRole.name} {selectedRole.requiresBranch ? `(${selectedBranch})` : ""}</span>
                  <ChevronRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {/* Footer Warning */}
          <div className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800 text-center text-[11px] text-slate-500 dark:text-slate-400">
            Quick Login hanya aktif pada lingkungan Development. Production wajib menggunakan autentikasi Portal SPARTA SSO.
          </div>
        </div>
      </div>
    </div>
  );
}
