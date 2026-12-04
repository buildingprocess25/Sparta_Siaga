"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Loader2, Mail } from "lucide-react";
import { toast } from "sonner";
import { withAppBasePath } from "@/lib/app-base-path";

interface EmailConfiguration {
  configured: boolean;
  enabled: boolean;
  smtpHost: string | null;
  smtpFrom: string;
  approvedTestRecipients: string[];
  transport: "gmail_oauth" | "smtp" | null;
  redirectAllTo: string | null;
}

type SendResult = { ok: boolean; text: string };

/** Email status and a test send, for System Admin on the Settings page. */
export function EmailTestCard({ isDark }: { isDark: boolean }) {
  const [config, setConfig] = useState<EmailConfiguration | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [target, setTarget] = useState("");
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<SendResult | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(withAppBasePath("/api/admin/email"));
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal memuat status email.");
      setConfig(data.configuration);
      setTarget((current) => current || data.configuration?.approvedTestRecipients?.[0] || "");
    } catch (err) {
      setLoadError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const send = async () => {
    if (!target.trim() || sending) return;
    setSending(true);
    setResult(null);
    try {
      const res = await fetch(withAppBasePath("/api/admin/email"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetEmail: target.trim() }),
      });
      const data = await res.json();
      // The API answers success:true for "not_configured" too; only "sent" means the provider accepted it.
      const sent = res.ok && data.result?.status === "sent";
      const text = sent
        ? `Terkirim ke ${target.trim()}. Cek inbox, termasuk folder Spam.`
        : data.error || data.message || "Email tidak terkirim.";
      setResult({ ok: sent, text });
      if (sent) toast.success("Email uji terkirim.");
      else toast.error("Email uji tidak terkirim.");
    } catch (err) {
      setResult({ ok: false, text: (err as Error).message || "Gagal menghubungi server." });
    } finally {
      setSending(false);
    }
  };

  const label = isDark ? "text-slate-400" : "text-slate-500";
  const value = isDark ? "text-slate-200" : "text-slate-800";
  const row = `flex justify-between gap-4 py-2 border-b ${isDark ? "border-slate-800" : "border-slate-100"}`;
  const transport =
    config?.transport === "gmail_oauth" ? "Gmail (akun Google SIAGA)" : config?.transport === "smtp" ? `SMTP ${config.smtpHost}` : "Belum diatur";

  return (
    <section className={`rounded-2xl border overflow-hidden ${isDark ? "bg-slate-900 border-slate-800" : "bg-white border-slate-200 shadow-sm"}`}>
      <div className={`px-5 py-4 border-b flex items-center gap-2 ${isDark ? "border-slate-800 bg-slate-950/50" : "border-slate-100 bg-slate-50/50"}`}>
        <Mail className={`w-4 h-4 ${label}`} />
        <h2 className={`text-xs font-bold uppercase tracking-wider ${label}`}>Email</h2>
      </div>
      <div className="p-5 space-y-5">
        {loadError ? (
          <p className="text-sm text-red-600">{loadError}</p>
        ) : !config ? (
          <p className={`text-sm flex items-center gap-2 ${label}`}>
            <Loader2 className="w-4 h-4 animate-spin" /> Memuat status email...
          </p>
        ) : (
          <div>
            <div className={row}>
              <span className={`text-sm ${label}`}>Status</span>
              <span className={`text-sm font-semibold ${config.configured ? "text-emerald-600" : "text-red-600"}`}>
                {config.configured ? "Aktif" : config.enabled ? "Aktif, tapi pengirim belum diatur" : "Nonaktif"}
              </span>
            </div>
            <div className={row}>
              <span className={`text-sm ${label}`}>Dikirim lewat</span>
              <span className={`text-sm font-semibold text-right ${value}`}>{transport}</span>
            </div>
            <div className={row}>
              <span className={`text-sm ${label}`}>Pengirim</span>
              <span className={`text-sm font-semibold text-right break-all ${value}`}>{config.smtpFrom}</span>
            </div>
            <div className="flex justify-between gap-4 py-2">
              <span className={`text-sm ${label}`}>Mode uji</span>
              <span className={`text-sm font-semibold text-right break-all ${config.redirectAllTo ? "text-amber-600" : value}`}>
                {config.redirectAllTo ? `Semua email dialihkan ke ${config.redirectAllTo}` : "Mati: email dikirim ke penerima asli"}
              </span>
            </div>
          </div>
        )}

        {config && (
          <div className="space-y-2">
            <label htmlFor="email-test-target" className={`block text-sm font-semibold ${value}`}>
              Kirim email uji
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="email-test-target"
                type="email"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                placeholder="alamat@email.com"
                className={`flex-1 min-w-0 px-3 py-2 rounded-lg border text-sm ${
                  isDark ? "bg-slate-950 border-slate-700 text-white" : "bg-white border-slate-300 text-slate-900"
                }`}
              />
              <button
                onClick={send}
                disabled={sending || !target.trim() || !config.configured}
                className="px-4 py-2 bg-[#1D5AA6] hover:bg-[#123B6D] disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-bold rounded-lg transition-colors flex items-center justify-center gap-2"
              >
                {sending && <Loader2 className="w-4 h-4 animate-spin" />}
                Kirim
              </button>
            </div>
            <p className={`text-xs ${label}`}>
              Hanya alamat di APPROVED_TEST_EMAIL_RECIPIENTS:{" "}
              {config.approvedTestRecipients.length ? config.approvedTestRecipients.join(", ") : "(kosong)"}.
            </p>
            {result && (
              <p role="status" className={`text-sm ${result.ok ? "text-emerald-600" : "text-red-600"}`}>
                {result.text}
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
