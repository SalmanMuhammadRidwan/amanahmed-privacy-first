import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  generateUserKeyPair,
  unlockPrivateKey,
  exportPrivateKeyToJwk,
  importPrivateKeyFromJwk,
  rewrapPrivateKeyWithNewPassword,
  createRecoveryBackupForExistingKey,
  encryptMedicalRecord,
  decryptMedicalRecord,
  rewrapDekForMedic,
} from "./utils/crypto";

const API = import.meta.env.VITE_API_URL || "http://localhost:4000";
const SESSION_KEY = "amanahmed_tab_session_v1";
const LAST_ACTIVE_KEY = "amanahmed_last_active_v1";
const IDLE_TIMEOUT_MS = 10 * 60 * 1000;
const POLL_INTERVAL_MS = 8000;

const ACTION_LABELS = {
  CREATE_RECORD: "Tenaga Medis mencatat hasil pemeriksaan baru",
  READ_RECORD: "Tenaga Medis melihat riwayat medis (izin aktif)",
  GRANT_CONSENT: "Anda memberikan izin akses ke Tenaga Medis",
  REVOKE_CONSENT: "Anda mencabut izin akses Tenaga Medis",
  EXPORT_DATA: "Anda mengunduh salinan rekam medis pribadi",
  DENIED_ACCESS: "Peringatan: Percobaan akses tidak sah diblokir sistem",
};

function formatCountdown(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(totalSec / 60)).padStart(2, "0")}:${String(totalSec % 60).padStart(2, "0")}`;
}

function getInitials(name = "") {
  return (
    name
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0].toUpperCase())
      .join("") || "AM"
  );
}

const Icon = {
  Shield: () => (
    <svg
      className="w-5 h-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      viewBox="0 0 24 24"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12 3l7 4v5c0 5-3.5 8.5-7 9-3.5-.5-7-4-7-9V7l7-4z"
      />
    </svg>
  ),
  Heart: () => (
    <svg
      className="w-5 h-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      viewBox="0 0 24 24"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z"
      />
    </svg>
  ),
  Users: () => (
    <svg
      className="w-5 h-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      viewBox="0 0 24 24"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M17 20h5v-2a4 4 0 00-3-3.87M9 20H4v-2a4 4 0 013-3.87m9-4a4 4 0 11-8 0 4 4 0 018 0zm6 2a3 3 0 11-6 0 3 3 0 016 0z"
      />
    </svg>
  ),
  Key: () => (
    <svg
      className="w-5 h-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      viewBox="0 0 24 24"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M15 7a4 4 0 11-7.75 1.33L2 13.5V17h3v2h3v-2h1.5l1.17-1.17A4 4 0 0115 7z"
      />
    </svg>
  ),
  Plus: () => (
    <svg
      className="w-5 h-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      viewBox="0 0 24 24"
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
    </svg>
  ),
  Activity: () => (
    <svg
      className="w-5 h-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      viewBox="0 0 24 24"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M3 12h4l3-7 4 14 3-7h4"
      />
    </svg>
  ),
  Lock: () => (
    <svg
      className="w-3.5 h-3.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      viewBox="0 0 24 24"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
      />
    </svg>
  ),
  Eye: ({ off }) =>
    off ? (
      <svg
        className="w-4 h-4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        viewBox="0 0 24 24"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M13.875 18.825A10.05 10.05 0 0112 19c-5 0-9-4-10-7a18.5 18.5 0 013.5-5.2M9.88 9.88a3 3 0 104.24 4.24M3 3l18 18"
        />
      </svg>
    ) : (
      <svg
        className="w-4 h-4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        viewBox="0 0 24 24"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
        />
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"
        />
      </svg>
    ),
  Logout: () => (
    <svg
      className="w-4 h-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      viewBox="0 0 24 24"
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a2 2 0 01-2 2H6a2 2 0 01-2-2V7a2 2 0 012-2h5a2 2 0 012 2v1"
      />
    </svg>
  ),
};

export default function App() {
  const [session, setSession] = useState(null);
  const [booting, setBooting] = useState(true);
  const [remainingMs, setRemainingMs] = useState(IDLE_TIMEOUT_MS);
  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);
  const [authMode, setAuthMode] = useState("login");
  const [showPass, setShowPass] = useState(false);
  const [form, setForm] = useState({
    invite_code: "",
    username: "",
    full_name: "",
    password: "",
    recovery_key: "",
    new_password: "",
  });
  const [statusMsg, setStatusMsg] = useState({ type: "", text: "" });
  const [recoveryModal, setRecoveryModal] = useState(null);
  const [activeNav, setActiveNav] = useState("main");
  const lastActivityRef = useRef(Date.now());

  const clearSession = useCallback((reasonText = "") => {
    sessionStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(LAST_ACTIVE_KEY);
    setSession(null);
    setActiveNav("main");
    if (reasonText) setStatusMsg({ type: "warning", text: reasonText });
  }, []);

  useEffect(() => {
    const init = async () => {
      try {
        const setupRes = await fetch(`${API}/api/v1/auth/setup-status`);
        const setupData = await setupRes.json();
        setNeedsAdminSetup(setupData.needs_admin_setup);
        if (setupData.needs_admin_setup) setAuthMode("setup-admin");
      } catch {
        setStatusMsg({
          type: "error",
          text: "Layanan server sedang tidak dapat dijangkau. Periksa koneksi Anda.",
        });
      }

      const rawSession = sessionStorage.getItem(SESSION_KEY);
      const rawLast = Number(sessionStorage.getItem(LAST_ACTIVE_KEY) || 0);
      if (rawSession) {
        if (Date.now() - rawLast > IDLE_TIMEOUT_MS) {
          clearSession(
            "Sesi Anda berakhir otomatis karena tidak ada aktivitas selama 10 menit.",
          );
        } else {
          try {
            const parsed = JSON.parse(rawSession);
            const privateKey = await importPrivateKeyFromJwk(
              parsed.privateKeyJwk,
            );
            lastActivityRef.current = Date.now();
            sessionStorage.setItem(
              LAST_ACTIVE_KEY,
              String(lastActivityRef.current),
            );
            setSession({ token: parsed.token, user: parsed.user, privateKey });
          } catch {
            clearSession();
          }
        }
      }
      setBooting(false);
    };
    init();
  }, [clearSession]);

  useEffect(() => {
    if (!session) return;
    const markActive = () => {
      const now = Date.now();
      if (now - lastActivityRef.current > 1500) {
        lastActivityRef.current = now;
        sessionStorage.setItem(LAST_ACTIVE_KEY, String(now));
      }
    };
    const checkIdle = () => {
      const lastStored = Number(
        sessionStorage.getItem(LAST_ACTIVE_KEY) || lastActivityRef.current,
      );
      const elapsed = Date.now() - lastStored;
      if (elapsed >= IDLE_TIMEOUT_MS) {
        clearSession(
          "Demi keamanan privasi medis, sesi Anda dikunci otomatis setelah 10 menit tidak aktif.",
        );
      } else {
        setRemainingMs(IDLE_TIMEOUT_MS - elapsed);
      }
    };
    const events = ["mousemove", "keydown", "click", "scroll", "touchstart"];
    events.forEach((ev) =>
      window.addEventListener(ev, markActive, { passive: true }),
    );
    const onVis = () => {
      if (document.visibilityState === "visible") checkIdle();
    };
    document.addEventListener("visibilitychange", onVis);
    const timer = setInterval(checkIdle, 1000);
    return () => {
      events.forEach((ev) => window.removeEventListener(ev, markActive));
      document.removeEventListener("visibilitychange", onVis);
      clearInterval(timer);
    };
  }, [session, clearSession]);

  const handleGenerateRecoveryForLoggedInUser = async () => {
    if (!session) return;
    const backup = await createRecoveryBackupForExistingKey(session.privateKey);
    const res = await fetch(`${API}/api/v1/auth/setup-recovery`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${session.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(backup),
    });
    if (res.ok) {
      const updatedUser = { ...session.user, has_recovery_key: true };
      setSession({ ...session, user: updatedUser });
      const raw = JSON.parse(sessionStorage.getItem(SESSION_KEY) || "{}");
      sessionStorage.setItem(
        SESSION_KEY,
        JSON.stringify({ ...raw, user: updatedUser }),
      );
      setRecoveryModal({
        username: updatedUser.username,
        full_name: updatedUser.full_name,
        role: updatedUser.role,
        recovery_key: backup.recovery_key,
      });
    }
  };

  const handleAuth = async (e) => {
    e.preventDefault();
    setStatusMsg({ type: "info", text: "Memverifikasi keamanan perangkat..." });
    try {
      if (authMode === "setup-admin") {
        const keys = await generateUserKeyPair(form.password);
        const res = await fetch(`${API}/api/v1/auth/setup-admin`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            username: form.username,
            full_name: form.full_name,
            password: form.password,
            ...keys,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setNeedsAdminSetup(false);
        setAuthMode("login");
        setRecoveryModal({ ...data, recovery_key: keys.recovery_key });
        setStatusMsg({
          type: "success",
          text: "Akun Administrator utama aktif. Simpan Kunci Pemulihan Anda.",
        });
      } else if (authMode === "activate") {
        const keys = await generateUserKeyPair(form.password);
        const res = await fetch(`${API}/api/v1/auth/register`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            invite_code: form.invite_code,
            username: form.username,
            password: form.password,
            ...keys,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setAuthMode("login");
        setRecoveryModal({ ...data, recovery_key: keys.recovery_key });
        setStatusMsg({
          type: "success",
          text: `Akun ${data.full_name} berhasil diaktifkan.`,
        });
      } else if (authMode === "reset") {
        const bundleRes = await fetch(`${API}/api/v1/auth/recovery-bundle`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            username: form.username,
            recovery_key: form.recovery_key,
          }),
        });
        const bundle = await bundleRes.json();
        if (!bundleRes.ok) throw new Error(bundle.error);

        const rewrapped = await rewrapPrivateKeyWithNewPassword(
          bundle.recovery_encrypted_private_key,
          bundle.recovery_key_salt,
          form.recovery_key,
          form.new_password,
        );
        const resetRes = await fetch(`${API}/api/v1/auth/reset-password`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            username: form.username,
            recovery_key: form.recovery_key,
            new_password: form.new_password,
            ...rewrapped,
          }),
        });
        const resetData = await resetRes.json();
        if (!resetRes.ok) throw new Error(resetData.error);

        setAuthMode("login");
        setForm({ ...form, password: "", recovery_key: "", new_password: "" });
        setStatusMsg({
          type: "success",
          text: "Kata sandi berhasil diperbarui. Seluruh riwayat medis Anda tetap terjaga dan dapat diakses.",
        });
      } else {
        const res = await fetch(`${API}/api/v1/auth/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            username: form.username,
            password: form.password,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        const privateKey = await unlockPrivateKey(
          data.user.encrypted_private_key,
          data.user.key_salt,
          form.password,
        );
        const privateKeyJwk = await exportPrivateKeyToJwk(privateKey);
        const now = Date.now();
        sessionStorage.setItem(
          SESSION_KEY,
          JSON.stringify({ token: data.token, user: data.user, privateKeyJwk }),
        );
        sessionStorage.setItem(LAST_ACTIVE_KEY, String(now));
        lastActivityRef.current = now;
        setRemainingMs(IDLE_TIMEOUT_MS);
        setSession({ token: data.token, user: data.user, privateKey });
        setStatusMsg({ type: "", text: "" });
      }
    } catch (err) {
      setStatusMsg({
        type: "error",
        text: err.message || "Gagal memproses permintaan.",
      });
    }
  };

  if (booting) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950 text-emerald-300 text-sm font-medium">
        Memuat portal AmanahMed...
      </div>
    );
  }

  // ==========================================
  // HALAMAN AUTENTIKASI INSTANSI (SPLIT-SCREEN)
  // ==========================================
  if (!session) {
    return (
      <div className="min-h-screen grid lg:grid-cols-12 bg-slate-50">
        <div className="hidden lg:flex lg:col-span-5 flex-col justify-between p-12 bg-gradient-to-br from-emerald-950 via-teal-900 to-slate-950 text-white relative overflow-hidden">
          <div className="absolute -top-24 -right-24 w-72 h-72 bg-emerald-500/20 rounded-full blur-3xl" />
          <div className="absolute -bottom-24 -left-24 w-80 h-80 bg-teal-400/10 rounded-full blur-3xl" />

          <div className="relative z-10 flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-300">
              <Icon.Shield />
            </div>
            <div>
              <span className="font-extrabold text-lg tracking-tight">
                AmanahMed
              </span>
              <p className="text-[11px] text-emerald-300/80">
                Layanan Kesehatan Pesantren Terpadu
              </p>
            </div>
          </div>

          <div className="relative z-10 space-y-6">
            <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/15 border border-emerald-400/30 text-emerald-200">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              Standar Enkripsi End-to-End
            </span>
            <h2 className="text-3xl font-extrabold leading-tight">
              Rekam Medis Santri yang Aman, Rahasia, dan Terpercaya.
            </h2>
            <p className="text-sm text-emerald-100/80 leading-relaxed">
              Dirancang khusus untuk Pos Kesehatan Pesantren (Poskestren).
              Seluruh catatan medis dienkripsi langsung di perangkat sehingga
              hanya dapat dibaca oleh santri/wali dan tenaga medis yang diberi
              izin.
            </p>

            <div className="space-y-3 pt-2">
              {[
                [
                  "Kerahasiaan Terjaga (Amanah Data)",
                  "Riwayat diagnosis dan resep tersimpan terenkripsi penuh tanpa dapat dibaca pihak non-medis.",
                ],
                [
                  "Izin Akses Berbatas Waktu",
                  "Santri mengatur sendiri dokter mana yang boleh membaca riwayat medis serta durasi aksesnya.",
                ],
                [
                  "Transparansi & Kendali Penuh",
                  "Pantau seluruh riwayat akses, unduh salinan pribadi, atau hapus data kapan saja.",
                ],
              ].map(([title, desc]) => (
                <div
                  key={title}
                  className="bg-white/5 border border-white/10 rounded-2xl p-3.5"
                >
                  <p className="text-xs font-bold text-emerald-300">{title}</p>
                  <p className="text-xs text-slate-300 mt-0.5">{desc}</p>
                </div>
              ))}
            </div>
          </div>

          <p className="relative z-10 text-[11px] text-emerald-200/60">
            © 2026 AmanahMed • Sistem Informasi Kesehatan Pesantren
          </p>
        </div>

        <div className="lg:col-span-7 flex items-center justify-center p-6 sm:p-12">
          <div className="w-full max-w-md space-y-6">
            <div className="space-y-1.5">
              <div className="lg:hidden inline-flex items-center gap-2 text-emerald-700 font-extrabold text-lg mb-2">
                <Icon.Shield /> AmanahMed
              </div>
              <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">
                {authMode === "setup-admin"
                  ? "Konfigurasi Awal Administrator"
                  : authMode === "activate"
                    ? "Aktivasi Akun Poskestren"
                    : authMode === "reset"
                      ? "Pulihkan Akun & Kata Sandi"
                      : "Masuk ke Portal AmanahMed"}
              </h1>
              <p className="text-xs text-slate-500">
                Sistem Rekam Medis Digital Poskestren berbasis privasi dan
                keamanan berlapis.
              </p>
            </div>

            {!needsAdminSetup && (
              <div className="grid grid-cols-3 bg-slate-200/70 p-1 rounded-xl text-xs font-semibold">
                {[
                  ["login", "Masuk"],
                  ["activate", "Aktivasi Akun"],
                  ["reset", "Lupa Sandi"],
                ].map(([m, label]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setAuthMode(m);
                      setStatusMsg({ type: "", text: "" });
                    }}
                    className={`py-2.5 rounded-lg transition ${
                      authMode === m
                        ? "bg-white shadow-sm text-emerald-700"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            <form
              onSubmit={handleAuth}
              className="bg-white p-6 sm:p-7 rounded-2xl border border-slate-200 shadow-sm space-y-4"
            >
              {authMode === "setup-admin" && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Nama Lengkap Administrator
                  </label>
                  <input
                    required
                    className="w-full border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none rounded-xl px-3.5 py-2.5 text-sm"
                    placeholder="Contoh: Ust. Hendra Wijaya"
                    value={form.full_name}
                    onChange={(e) =>
                      setForm({ ...form, full_name: e.target.value })
                    }
                  />
                </div>
              )}

              {authMode === "activate" && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Kode Aktivasi dari Pengurus Pesantren
                  </label>
                  <input
                    required
                    className="w-full border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none rounded-xl px-3.5 py-2.5 text-sm font-mono uppercase"
                    placeholder="Contoh: AMH-STR-XXXXXX"
                    value={form.invite_code}
                    onChange={(e) =>
                      setForm({ ...form, invite_code: e.target.value })
                    }
                  />
                  <p className="text-[11px] text-slate-400 mt-1">
                    Peran akun (Santri/Tenaga Medis) ditetapkan otomatis sesuai
                    kode aktivasi resmi.
                  </p>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Username
                </label>
                <input
                  required
                  className="w-full border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none rounded-xl px-3.5 py-2.5 text-sm"
                  placeholder="Masukkan username Anda"
                  value={form.username}
                  onChange={(e) =>
                    setForm({ ...form, username: e.target.value })
                  }
                />
              </div>

              {authMode === "reset" ? (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Kunci Pemulihan Darurat
                    </label>
                    <input
                      required
                      className="w-full border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none rounded-xl px-3.5 py-2.5 text-sm font-mono uppercase"
                      placeholder="AMH-XXXX-XXXX-XXXX-XXXX"
                      value={form.recovery_key}
                      onChange={(e) =>
                        setForm({ ...form, recovery_key: e.target.value })
                      }
                    />
                    <p className="text-[11px] text-slate-400 mt-1">
                      Masukkan 4 blok kode dari kartu pemulihan pribadi Anda
                      (bukan Kode Aktivasi).
                    </p>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Kata Sandi Baru
                    </label>
                    <div className="relative">
                      <input
                        required
                        type={showPass ? "text" : "password"}
                        minLength={6}
                        className="w-full border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none rounded-xl px-3.5 py-2.5 pr-10 text-sm"
                        placeholder="Minimal 6 karakter"
                        value={form.new_password}
                        onChange={(e) =>
                          setForm({ ...form, new_password: e.target.value })
                        }
                      />
                      <button
                        type="button"
                        onClick={() => setShowPass(!showPass)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                      >
                        <Icon.Eye off={showPass} />
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Kata Sandi
                  </label>
                  <div className="relative">
                    <input
                      required
                      type={showPass ? "text" : "password"}
                      minLength={6}
                      className="w-full border border-slate-200 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none rounded-xl px-3.5 py-2.5 pr-10 text-sm"
                      placeholder="••••••••"
                      value={form.password}
                      onChange={(e) =>
                        setForm({ ...form, password: e.target.value })
                      }
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass(!showPass)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      <Icon.Eye off={showPass} />
                    </button>
                  </div>
                </div>
              )}

              <button className="w-full bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white font-semibold py-2.5 rounded-xl text-sm shadow-sm transition">
                {authMode === "setup-admin"
                  ? "Simpan & Aktifkan Administrator"
                  : authMode === "activate"
                    ? "Aktifkan Akun Sekarang"
                    : authMode === "reset"
                      ? "Pulihkan Akun & Simpan Sandi Baru"
                      : "Masuk"}
              </button>
            </form>

            {statusMsg.text && (
              <div
                className={`text-xs p-3.5 rounded-xl border leading-relaxed ${
                  statusMsg.type === "error"
                    ? "bg-red-50 text-red-700 border-red-200"
                    : statusMsg.type === "warning"
                      ? "bg-amber-50 text-amber-800 border-amber-200"
                      : "bg-emerald-50 text-emerald-800 border-emerald-200"
                }`}
              >
                {statusMsg.text}
              </div>
            )}
          </div>
        </div>

        {recoveryModal && (
          <RecoveryKeyModal
            data={recoveryModal}
            onClose={() => setRecoveryModal(null)}
          />
        )}
      </div>
    );
  }

  // ==========================================
  // LAYOUT SIDEBAR UTAMA
  // ==========================================
  const navByRole = {
    SANTRI: [
      { id: "main", label: "Riwayat Kesehatan", icon: Icon.Heart },
      { id: "consents", label: "Izin Akses Dokter", icon: Icon.Key },
      { id: "privacy", label: "Riwayat Akses & Ekspor", icon: Icon.Shield },
    ],
    MEDIS: [
      { id: "main", label: "Pasien Izin Aktif", icon: Icon.Activity },
      { id: "create", label: "Catat Pemeriksaan", icon: Icon.Plus },
    ],
    ADMIN: [
      { id: "main", label: "Daftar Pengguna", icon: Icon.Users },
      { id: "invites", label: "Kode Aktivasi", icon: Icon.Key },
      { id: "audit", label: "Keamanan & Kepatuhan", icon: Icon.Shield },
    ],
  };
  const navItems = navByRole[session.user.role] || [];

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-slate-50">
      <aside className="lg:w-64 bg-emerald-950 text-white flex flex-col justify-between shrink-0">
        <div>
          <div className="p-5 border-b border-emerald-900 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-300">
                <Icon.Shield />
              </div>
              <div>
                <h1 className="font-extrabold text-sm tracking-tight">
                  AmanahMed
                </h1>
                <span className="text-[10px] text-emerald-300/80 font-medium">
                  Poskestren Digital
                </span>
              </div>
            </div>
            <button
              onClick={() => clearSession("Anda telah keluar dengan aman.")}
              className="lg:hidden text-xs bg-emerald-900 px-3 py-1.5 rounded-lg"
            >
              Keluar
            </button>
          </div>

          <div className="p-4 mx-3 mt-4 rounded-2xl bg-emerald-900/50 border border-emerald-800/60 flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-emerald-500 text-emerald-950 font-extrabold text-xs flex items-center justify-center shrink-0">
              {getInitials(session.user.full_name)}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold truncate">
                {session.user.full_name}
              </p>
              <p className="text-[11px] text-emerald-300 truncate">
                @{session.user.username} • {session.user.role}
              </p>
            </div>
          </div>

          <nav className="p-3 space-y-1 flex lg:flex-col overflow-x-auto">
            {navItems.map((item) => {
              const NavIcon = item.icon;
              const active = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveNav(item.id)}
                  className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap transition ${
                    active
                      ? "bg-emerald-600 text-white shadow-sm"
                      : "text-emerald-100/75 hover:bg-emerald-900/70 hover:text-white"
                  }`}
                >
                  <NavIcon />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="hidden lg:block p-4 space-y-2.5 border-t border-emerald-900">
          <button
            onClick={handleGenerateRecoveryForLoggedInUser}
            className="w-full text-left px-3.5 py-2.5 rounded-xl bg-emerald-900/60 hover:bg-emerald-800/80 border border-emerald-800 text-[11px] transition"
          >
            <p className="font-semibold text-emerald-200">
              {session.user.has_recovery_key
                ? "↻ Perbarui Kunci Pemulihan"
                : "⚠ Buat Kunci Pemulihan"}
            </p>
            <p className="text-emerald-300/70 text-[10px]">
              Cadangan akses jika lupa sandi
            </p>
          </button>

          <div
            className={`px-3.5 py-2 rounded-xl text-[11px] font-mono flex justify-between items-center border ${
              remainingMs < 60000
                ? "bg-red-900/50 border-red-500 text-red-200 animate-pulse"
                : "bg-emerald-900/40 border-emerald-800/70 text-emerald-200/80"
            }`}
          >
            <span>Kunci Otomatis</span>
            <strong>{formatCountdown(remainingMs)}</strong>
          </div>

          <button
            onClick={() => clearSession("Anda telah keluar dengan aman.")}
            className="w-full flex items-center justify-center gap-2 bg-emerald-900 hover:bg-red-600 text-xs font-semibold py-2.5 rounded-xl transition"
          >
            <Icon.Logout /> Keluar dengan Aman
          </button>
        </div>
      </aside>

      <main className="flex-1 min-w-0 p-5 sm:p-8 max-w-6xl w-full mx-auto space-y-6">
        {!session.user.has_recovery_key && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-wrap justify-between items-center gap-3">
            <div className="text-xs text-amber-900">
              <strong>Kunci Pemulihan Darurat belum aktif.</strong> Buat
              cadangan sekarang agar Anda tetap dapat memulihkan akun jika lupa
              kata sandi.
            </div>
            <button
              onClick={handleGenerateRecoveryForLoggedInUser}
              className="bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold px-4 py-2 rounded-xl shrink-0 transition"
            >
              Buat Kunci Pemulihan
            </button>
          </div>
        )}

        {session.user.role === "SANTRI" && (
          <SantriPortal session={session} activeNav={activeNav} />
        )}
        {session.user.role === "MEDIS" && (
          <MedicPortal
            session={session}
            activeNav={activeNav}
            setActiveNav={setActiveNav}
          />
        )}
        {session.user.role === "ADMIN" && (
          <AdminPortal
            session={session}
            activeNav={activeNav}
            setActiveNav={setActiveNav}
          />
        )}
      </main>

      {recoveryModal && (
        <RecoveryKeyModal
          data={recoveryModal}
          onClose={() => setRecoveryModal(null)}
        />
      )}
    </div>
  );
}

// ==========================================
// MODAL KARTU KUNCI PEMULIHAN
// ==========================================
function RecoveryKeyModal({ data, onClose }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(data.recovery_key);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    const content = [
      "=== KARTU KUNCI PEMULIHAN AMANAHMED (RAHASIA) ===",
      `Nama      : ${data.full_name}`,
      `Username  : ${data.username}`,
      `Peran     : ${data.role}`,
      `Kunci     : ${data.recovery_key}`,
      "",
      'Simpan kode ini di tempat aman. Gunakan pada menu "Lupa Sandi" jika Anda lupa kata sandi.',
    ].join("\n");
    const blob = new Blob([content], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `Kunci-Pemulihan-AmanahMed-${data.username}.txt`;
    a.click();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
        <div className="space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700 bg-amber-100 px-2.5 py-1 rounded-full">
            Simpan Sekarang — Tampil Sekali
          </span>
          <h2 className="text-lg font-extrabold text-slate-900 pt-1">
            Kunci Pemulihan Darurat
          </h2>
          <p className="text-xs text-slate-500 leading-relaxed">
            Gunakan kode di bawah ini pada menu <strong>Lupa Sandi</strong>{" "}
            untuk memulihkan akun <strong>@{data.username}</strong> tanpa
            kehilangan data medis.
          </p>
        </div>

        <div className="bg-slate-950 text-emerald-400 font-mono text-center text-lg font-bold tracking-wider py-4 px-3 rounded-xl select-all">
          {data.recovery_key}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            onClick={handleCopy}
            className="border border-slate-200 hover:bg-slate-100 text-xs font-semibold py-2.5 rounded-xl"
          >
            {copied ? "✓ Tersalin!" : "Salin Kode"}
          </button>
          <button
            onClick={handleDownload}
            className="bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold py-2.5 rounded-xl"
          >
            Unduh Kartu (.txt)
          </button>
        </div>

        <button
          onClick={onClose}
          className="w-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold py-2.5 rounded-xl"
        >
          Saya Sudah Menyimpannya
        </button>
      </div>
    </div>
  );
}

// ==========================================
// 1. PORTAL SANTRI (IZIN AKTIF VS RIWAYAT TERPISAH)
// ==========================================
function SantriPortal({ session, activeNav }) {
  const [records, setRecords] = useState([]);
  const [decryptedMap, setDecryptedMap] = useState({});
  const [logs, setLogs] = useState([]);
  const [consents, setConsents] = useState([]);
  const [medics, setMedics] = useState([]);
  const [search, setSearch] = useState("");
  const [consentTab, setConsentTab] = useState("active"); // 'active' | 'history'
  const [sharingRecordId, setSharingRecordId] = useState(null);
  const [shareTarget, setShareTarget] = useState({ medic_id: "", hours: 24 });
  const [expandedCipherIds, setExpandedCipherIds] = useState({});
  const [eraseTargetId, setEraseTargetId] = useState(null);
  const [lastSync, setLastSync] = useState("");
  const [toast, setToast] = useState("");

  const headers = {
    Authorization: `Bearer ${session.token}`,
    "Content-Type": "application/json",
  };

  const refreshAll = useCallback(async () => {
    try {
      const [recRes, logRes, conRes, dirRes] = await Promise.all([
        fetch(`${API}/api/v1/records/me`, { headers }),
        fetch(`${API}/api/v1/sovereignty/audit-logs`, { headers }),
        fetch(`${API}/api/v1/consents/me`, { headers }),
        fetch(`${API}/api/v1/users/directory`, { headers }),
      ]);
      if (!recRes.ok) return;
      const recData = await recRes.json();
      setRecords(recData);
      setLogs(await logRes.json());
      setConsents(await conRes.json());
      const users = await dirRes.json();
      setMedics(users.filter((u) => u.role === "MEDIS"));

      const plainMap = {};
      for (const r of recData) {
        try {
          plainMap[r.id] = await decryptMedicalRecord(
            r,
            r.encrypted_dek_for_patient,
            session.privateKey,
          );
        } catch {
          plainMap[r.id] = { diagnosis: "[Gagal membuka data terenkripsi]" };
        }
      }
      setDecryptedMap(plainMap);
      setLastSync(new Date().toLocaleTimeString("id-ID"));
    } catch {}
  }, [session.token, session.privateKey]);

  useEffect(() => {
    refreshAll();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") refreshAll();
    }, POLL_INTERVAL_MS);
    window.addEventListener("focus", refreshAll);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refreshAll);
    };
  }, [refreshAll]);

  const handleGrantConsent = async (record) => {
    const medic = medics.find((m) => m.id === shareTarget.medic_id);
    if (!medic) return;
    const encryptedDekForMedic = await rewrapDekForMedic(
      record.encrypted_dek_for_patient,
      session.privateKey,
      medic.public_key_pem,
    );
    const res = await fetch(`${API}/api/v1/consents`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        record_id: record.id,
        medic_id: medic.id,
        encrypted_dek_for_medic: encryptedDekForMedic,
        duration_hours: Number(shareTarget.hours),
      }),
    });
    if (res.ok) {
      setSharingRecordId(null);
      setToast(
        `Izin akses berhasil diberikan ke ${medic.full_name} selama ${shareTarget.hours} jam.`,
      );
      refreshAll();
    }
  };

  const handleRevoke = async (consentId) => {
    await fetch(`${API}/api/v1/consents/${consentId}/revoke`, {
      method: "PATCH",
      headers,
    });
    setToast("Izin akses tenaga medis telah dicabut.");
    refreshAll();
  };

  const handleExport = async () => {
    const res = await fetch(`${API}/api/v1/sovereignty/export`, { headers });
    const bundle = await res.json();
    const plainRecords = await Promise.all(
      bundle.records.map(async (r) => ({
        id: r.id,
        tanggal: r.created_at,
        rekam_medis: await decryptMedicalRecord(
          r,
          r.encrypted_dek_for_patient,
          session.privateKey,
        ),
      })),
    );
    const blob = new Blob(
      [
        JSON.stringify(
          { pemilik: session.user.full_name, records: plainRecords },
          null,
          2,
        ),
      ],
      {
        type: "application/json",
      },
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `rekam-medis-${session.user.username}.json`;
    a.click();
    setToast("Salinan rekam medis pribadi berhasil diunduh.");
    refreshAll();
  };

  const confirmErase = async () => {
    if (!eraseTargetId) return;
    await fetch(`${API}/api/v1/sovereignty/records/${eraseTargetId}`, {
      method: "DELETE",
      headers,
    });
    setEraseTargetId(null);
    setToast("Catatan medis dihapus permanen dari sistem.");
    refreshAll();
  };

  const toggleCipher = (id) => {
    setExpandedCipherIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const now = new Date();
  const activeConsents = consents.filter(
    (c) => !c.revoked_at && new Date(c.expires_at) > now,
  );
  const historyConsents = consents.filter(
    (c) => Boolean(c.revoked_at) || new Date(c.expires_at) <= now,
  );
  const blockedCount = logs.filter((l) => l.action === "DENIED_ACCESS").length;

  const filteredRecords = records.filter((r) => {
    if (!search.trim()) return true;
    const p = decryptedMap[r.id];
    const q = search.toLowerCase();
    return (
      r.doctor_name.toLowerCase().includes(q) ||
      p?.diagnosis?.toLowerCase().includes(q) ||
      p?.keluhan_utama?.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-end gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900">
            Portal Kesehatan Santri
          </h2>
          <p className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            Data dilindungi enkripsi end-to-end • Sinkron: {lastSync || "..."}
          </p>
        </div>
      </div>

      <div className="grid sm:grid-cols-3 gap-4">
        <StatCard
          label="Total Rekam Medis"
          value={records.length}
          accent="emerald"
        />
        <StatCard
          label="Izin Dokter Aktif"
          value={activeConsents.length}
          accent="teal"
        />
        <StatCard
          label="Akses Tidak Sah Diblokir"
          value={blockedCount}
          accent={blockedCount > 0 ? "red" : "slate"}
        />
      </div>

      {toast && <ToastBanner text={toast} onClose={() => setToast("")} />}

      {activeNav === "main" && (
        <div className="space-y-4">
          <input
            type="text"
            placeholder="Cari diagnosis, keluhan, atau nama pemeriksa..."
            className="w-full bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-sm outline-none focus:border-emerald-500"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />

          {filteredRecords.length === 0 ? (
            <EmptyState
              title="Belum ada riwayat medis"
              desc="Catatan pemeriksaan dari Poskestren akan otomatis muncul di sini."
            />
          ) : (
            filteredRecords.map((r) => {
              const plain = decryptedMap[r.id];
              const isCipherOpen = Boolean(expandedCipherIds[r.id]);
              return (
                <div
                  key={r.id}
                  className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-sm space-y-4"
                >
                  <div className="flex flex-wrap justify-between items-start gap-2">
                    <div>
                      <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full">
                        Pemeriksa: {r.doctor_name}
                      </span>
                      <p className="text-xs text-slate-400 mt-1.5">
                        {new Date(r.created_at).toLocaleString("id-ID")}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() =>
                          setSharingRecordId(
                            sharingRecordId === r.id ? null : r.id,
                          )
                        }
                        className="text-xs bg-teal-50 text-teal-700 hover:bg-teal-600 hover:text-white px-3.5 py-1.5 rounded-xl font-semibold transition"
                      >
                        Bagikan ke Dokter
                      </button>
                      <button
                        onClick={() => setEraseTargetId(r.id)}
                        className="text-xs bg-red-50 text-red-600 hover:bg-red-600 hover:text-white px-3.5 py-1.5 rounded-xl font-semibold transition"
                      >
                        Hapus Permanen
                      </button>
                    </div>
                  </div>

                  {plain && (
                    <div className="grid sm:grid-cols-2 gap-3 text-sm bg-slate-50 p-4 rounded-xl">
                      <div>
                        <p className="text-[11px] uppercase text-slate-400 font-semibold">
                          Keluhan Utama
                        </p>
                        <p className="font-medium text-slate-800">
                          {plain.keluhan_utama}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] uppercase text-slate-400 font-semibold">
                          Diagnosis
                        </p>
                        <p className="font-bold text-slate-900">
                          {plain.diagnosis}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] uppercase text-slate-400 font-semibold">
                          Riwayat Alergi
                        </p>
                        <p>{plain.riwayat_alergi || "Tidak ada"}</p>
                      </div>
                      <div>
                        <p className="text-[11px] uppercase text-slate-400 font-semibold">
                          Resep &amp; Anjuran
                        </p>
                        <p>{plain.resep_obat}</p>
                      </div>
                    </div>
                  )}

                  {sharingRecordId === r.id && (
                    <div className="bg-teal-50 border border-teal-200 p-4 rounded-xl flex flex-wrap gap-2.5 items-center">
                      <select
                        className="flex-1 border rounded-xl px-3 py-2 text-xs bg-white"
                        value={shareTarget.medic_id}
                        onChange={(e) =>
                          setShareTarget({
                            ...shareTarget,
                            medic_id: e.target.value,
                          })
                        }
                      >
                        <option value="">-- Pilih Dokter / Perawat --</option>
                        {medics.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.full_name} (@{m.username})
                          </option>
                        ))}
                      </select>
                      <select
                        className="border rounded-xl px-3 py-2 text-xs bg-white"
                        value={shareTarget.hours}
                        onChange={(e) =>
                          setShareTarget({
                            ...shareTarget,
                            hours: e.target.value,
                          })
                        }
                      >
                        <option value={1}>Berlaku 1 Jam</option>
                        <option value={24}>Berlaku 24 Jam</option>
                        <option value={72}>Berlaku 3 Hari</option>
                      </select>
                      <button
                        onClick={() => handleGrantConsent(r)}
                        disabled={!shareTarget.medic_id}
                        className="bg-teal-700 hover:bg-teal-800 disabled:opacity-40 text-white text-xs font-semibold px-4 py-2 rounded-xl"
                      >
                        Kirim Izin Baca
                      </button>
                    </div>
                  )}

                  {/* Detail Enkripsi Halus (Tidak Mengganggu Pengguna Awam) */}
                  <div className="pt-1 border-t border-slate-100 flex justify-between items-center">
                    <span className="text-[11px] text-slate-400 flex items-center gap-1.5">
                      <Icon.Lock /> Terenkripsi AES-256-GCM
                    </span>
                    <button
                      onClick={() => toggleCipher(r.id)}
                      className="text-[11px] font-semibold text-slate-500 hover:text-emerald-700 transition"
                    >
                      {isCipherOpen
                        ? "Tutup Bukti Enkripsi ▲"
                        : "Lihat Bukti Enkripsi ▼"}
                    </button>
                  </div>

                  {isCipherOpen && (
                    <div className="bg-slate-950 text-emerald-400 p-3.5 rounded-xl text-[11px] font-mono break-all">
                      <p className="text-slate-400 mb-1">
                        // Bentuk data terenkripsi yang tersimpan di server:
                      </p>
                      {r.ciphertext}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* FIX: PEMISAHAN IZIN AKTIF VS RIWAYAT KADALUARSA/DICABUT */}
      {activeNav === "consents" && (
        <div className="bg-white p-6 rounded-2xl border shadow-sm space-y-5">
          <div className="flex flex-wrap justify-between items-center gap-3">
            <div>
              <h3 className="font-bold text-slate-900">
                Kelola Izin Akses Tenaga Medis
              </h3>
              <p className="text-xs text-slate-500">
                Izin yang sudah melewati batas waktu otomatis dinonaktifkan oleh
                sistem.
              </p>
            </div>
            <div className="flex bg-slate-100 p-1 rounded-xl text-xs font-semibold">
              <button
                onClick={() => setConsentTab("active")}
                className={`px-3.5 py-1.5 rounded-lg transition ${
                  consentTab === "active"
                    ? "bg-white shadow-sm text-emerald-700"
                    : "text-slate-500"
                }`}
              >
                Aktif ({activeConsents.length})
              </button>
              <button
                onClick={() => setConsentTab("history")}
                className={`px-3.5 py-1.5 rounded-lg transition ${
                  consentTab === "history"
                    ? "bg-white shadow-sm text-slate-800"
                    : "text-slate-500"
                }`}
              >
                Riwayat ({historyConsents.length})
              </button>
            </div>
          </div>

          {consentTab === "active" ? (
            activeConsents.length === 0 ? (
              <EmptyState
                title="Tidak ada izin dokter yang sedang aktif"
                desc="Klik 'Bagikan ke Dokter' pada menu Riwayat Kesehatan saat Anda memerlukan pemeriksaan rujukan."
              />
            ) : (
              <div className="divide-y text-sm">
                {activeConsents.map((c) => (
                  <div
                    key={c.id}
                    className="py-3.5 flex flex-wrap justify-between items-center gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="font-bold text-slate-900">
                          {c.medic_name}
                        </p>
                        <span className="text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full">
                          AKTIF
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Berlaku sampai:{" "}
                        {new Date(c.expires_at).toLocaleString("id-ID")}
                      </p>
                    </div>
                    <button
                      onClick={() => handleRevoke(c.id)}
                      className="text-xs bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded-xl font-semibold transition"
                    >
                      Cabut Izin
                    </button>
                  </div>
                ))}
              </div>
            )
          ) : historyConsents.length === 0 ? (
            <EmptyState
              title="Belum ada riwayat izin"
              desc="Izin yang telah dicabut atau habis masa berlakunya akan tercatat di sini."
            />
          ) : (
            <div className="divide-y text-sm">
              {historyConsents.map((c) => (
                <div
                  key={c.id}
                  className="py-3.5 flex flex-wrap justify-between items-center gap-3 opacity-80"
                >
                  <div>
                    <p className="font-semibold text-slate-700">
                      {c.medic_name}
                    </p>
                    <p className="text-xs text-slate-400">
                      {c.revoked_at
                        ? `Dicabut pada: ${new Date(c.revoked_at).toLocaleString("id-ID")}`
                        : `Berakhir pada: ${new Date(c.expires_at).toLocaleString("id-ID")}`}
                    </p>
                  </div>
                  {c.revoked_at ? (
                    <span className="text-xs bg-red-50 text-red-600 border border-red-200 px-3 py-1 rounded-full font-semibold">
                      Dicabut
                    </span>
                  ) : (
                    <span className="text-xs bg-slate-100 text-slate-500 border border-slate-200 px-3 py-1 rounded-full font-semibold">
                      Kadaluarsa
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeNav === "privacy" && (
        <div className="space-y-4">
          <div className="bg-white p-5 rounded-2xl border shadow-sm flex flex-wrap justify-between items-center gap-3">
            <div>
              <h3 className="font-bold text-slate-900">
                Unduh Salinan Rekam Medis
              </h3>
              <p className="text-xs text-slate-500">
                Simpan arsip pribadi seluruh riwayat pemeriksaan Anda dalam
                format JSON.
              </p>
            </div>
            <button
              onClick={handleExport}
              className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-4 py-2.5 rounded-xl"
            >
              Unduh Data Pribadi (.JSON)
            </button>
          </div>

          <div className="bg-white p-5 rounded-2xl border shadow-sm space-y-3">
            <h3 className="font-bold text-slate-900">
              Riwayat Aktivitas &amp; Akses Data
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 text-slate-600">
                  <tr>
                    <th className="p-3 rounded-tl-xl">Waktu</th>
                    <th className="p-3">Pihak</th>
                    <th className="p-3 rounded-tr-xl">Keterangan</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {logs.map((l) => (
                    <tr
                      key={l.id}
                      className={
                        l.action === "DENIED_ACCESS"
                          ? "bg-red-50 text-red-700 font-semibold"
                          : ""
                      }
                    >
                      <td className="p-3 whitespace-nowrap">
                        {new Date(l.created_at).toLocaleString("id-ID")}
                      </td>
                      <td className="p-3">
                        {l.actor_name}{" "}
                        <span className="text-slate-400">({l.actor_role})</span>
                      </td>
                      <td className="p-3">
                        {ACTION_LABELS[l.action] || l.action}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {eraseTargetId && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-red-700">
              Hapus Catatan Medis Permanen?
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Catatan medis beserta seluruh kunci izin akses dokter untuk data
              ini akan dihapus permanen dan tidak dapat dipulihkan.
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setEraseTargetId(null)}
                className="px-4 py-2 text-xs font-semibold rounded-xl border hover:bg-slate-100"
              >
                Batal
              </button>
              <button
                onClick={confirmErase}
                className="px-4 py-2 text-xs font-semibold rounded-xl bg-red-600 hover:bg-red-700 text-white"
              >
                Ya, Hapus Permanen
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ==========================================
// 2. PORTAL TENAGA MEDIS
// ==========================================
function MedicPortal({ session, activeNav, setActiveNav }) {
  const [santriList, setSantriList] = useState([]);
  const [sharedRecords, setSharedRecords] = useState([]);
  const [search, setSearch] = useState("");
  const [selectedPatient, setSelectedPatient] = useState("");
  const [medForm, setMedForm] = useState({
    keluhan_utama: "",
    riwayat_alergi: "",
    diagnosis: "",
    resep_obat: "",
  });
  const [lastSync, setLastSync] = useState("");
  const [toast, setToast] = useState("");

  const headers = {
    Authorization: `Bearer ${session.token}`,
    "Content-Type": "application/json",
  };

  const loadMedicData = useCallback(async () => {
    try {
      const [dirRes, sharedRes] = await Promise.all([
        fetch(`${API}/api/v1/users/directory`, { headers }),
        fetch(`${API}/api/v1/records/shared-with-me`, { headers }),
      ]);
      if (dirRes.ok) {
        const users = await dirRes.json();
        setSantriList(users.filter((u) => u.role === "SANTRI"));
      }
      if (sharedRes.ok) {
        const rows = await sharedRes.json();
        const decrypted = await Promise.all(
          rows.map(async (r) => {
            try {
              return {
                ...r,
                data: await decryptMedicalRecord(
                  r,
                  r.encrypted_dek_for_medic,
                  session.privateKey,
                ),
              };
            } catch {
              return {
                ...r,
                data: { diagnosis: "[Kunci dekripsi tidak cocok]" },
              };
            }
          }),
        );
        setSharedRecords(decrypted);
        setLastSync(new Date().toLocaleTimeString("id-ID"));
      }
    } catch {}
  }, [session.token, session.privateKey]);

  useEffect(() => {
    loadMedicData();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") loadMedicData();
    }, POLL_INTERVAL_MS);
    window.addEventListener("focus", loadMedicData);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", loadMedicData);
    };
  }, [loadMedicData]);

  const handleCreateRecord = async (e) => {
    e.preventDefault();
    const patient = santriList.find((s) => s.id === selectedPatient);
    if (!patient) return;
    const encrypted = await encryptMedicalRecord(
      { ...medForm, tanggal_periksa: new Date().toISOString() },
      patient.public_key_pem,
    );
    const res = await fetch(`${API}/api/v1/records`, {
      method: "POST",
      headers,
      body: JSON.stringify({ patient_id: patient.id, ...encrypted }),
    });
    if (res.ok) {
      setToast(
        `Hasil pemeriksaan untuk ${patient.full_name} berhasil disimpan terenkripsi.`,
      );
      setMedForm({
        keluhan_utama: "",
        riwayat_alergi: "",
        diagnosis: "",
        resep_obat: "",
      });
    }
  };

  const filteredShared = sharedRecords.filter((r) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      r.patient_name.toLowerCase().includes(q) ||
      r.patient_username.toLowerCase().includes(q) ||
      r.data?.diagnosis?.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-end gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900">
            Portal Tenaga Medis Poskestren
          </h2>
          <p className="text-xs text-slate-500">
            Sinkron otomatis • Terakhir: {lastSync || "..."}
          </p>
        </div>
        {activeNav === "main" && (
          <button
            onClick={() => setActiveNav("create")}
            className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-4 py-2.5 rounded-xl shadow-sm"
          >
            + Catat Pemeriksaan Baru
          </button>
        )}
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        <StatCard
          label="Pasien dengan Izin Aktif"
          value={sharedRecords.length}
          accent="emerald"
        />
        <StatCard
          label="Total Santri Terdaftar"
          value={santriList.length}
          accent="teal"
        />
      </div>

      {toast && <ToastBanner text={toast} onClose={() => setToast("")} />}

      {activeNav === "main" && (
        <div className="space-y-4">
          <input
            type="text"
            placeholder="Cari nama santri, @username, atau diagnosis..."
            className="w-full bg-white border border-slate-200 rounded-xl px-4 py-2.5 text-sm outline-none focus:border-emerald-500"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {filteredShared.length === 0 ? (
            <EmptyState
              title="Belum ada pasien membagikan izin baca"
              desc="Riwayat medis pasien akan otomatis muncul di sini saat santri memberikan izin akses."
            />
          ) : (
            filteredShared.map((r) => (
              <div
                key={r.consent_id}
                className="bg-white p-5 rounded-2xl border shadow-sm space-y-3"
              >
                <div className="flex justify-between items-start flex-wrap gap-2">
                  <div>
                    <h3 className="font-bold text-slate-900">
                      {r.patient_name}{" "}
                      <span className="text-xs font-normal text-slate-400">
                        (@{r.patient_username})
                      </span>
                    </h3>
                    <p className="text-xs text-slate-400">
                      Diperiksa:{" "}
                      {new Date(r.created_at).toLocaleString("id-ID")}
                    </p>
                  </div>
                  <span className="text-xs bg-emerald-50 text-emerald-700 px-3 py-1 rounded-full font-semibold">
                    Izin aktif s.d.{" "}
                    {new Date(r.expires_at).toLocaleString("id-ID")}
                  </span>
                </div>
                <div className="grid sm:grid-cols-2 gap-3 text-sm bg-slate-50 p-4 rounded-xl">
                  <div>
                    <p className="text-[11px] uppercase text-slate-400 font-semibold">
                      Keluhan Utama
                    </p>
                    <p className="font-medium">{r.data.keluhan_utama}</p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase text-slate-400 font-semibold">
                      Diagnosis
                    </p>
                    <p className="font-bold text-slate-900">
                      {r.data.diagnosis}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase text-slate-400 font-semibold">
                      Riwayat Alergi
                    </p>
                    <p>{r.data.riwayat_alergi || "Tidak ada"}</p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase text-slate-400 font-semibold">
                      Resep Obat
                    </p>
                    <p>{r.data.resep_obat}</p>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {activeNav === "create" && (
        <div className="bg-white p-6 rounded-2xl border shadow-sm space-y-4">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              Form Pemeriksaan Poskestren
            </h3>
            <p className="text-xs text-slate-500">
              Data otomatis dienkripsi dengan kunci publik santri sebelum
              dikirim.
            </p>
          </div>
          <select
            required
            className="w-full border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm bg-white"
            value={selectedPatient}
            onChange={(e) => setSelectedPatient(e.target.value)}
          >
            <option value="">-- Pilih Santri yang Diperiksa --</option>
            {santriList.map((s) => (
              <option key={s.id} value={s.id}>
                {s.full_name} (@{s.username})
              </option>
            ))}
          </select>

          <form
            onSubmit={handleCreateRecord}
            className="grid sm:grid-cols-2 gap-4"
          >
            <input
              required
              placeholder="Keluhan Utama"
              className="border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm"
              value={medForm.keluhan_utama}
              onChange={(e) =>
                setMedForm({ ...medForm, keluhan_utama: e.target.value })
              }
            />
            <input
              placeholder="Riwayat Alergi (opsional)"
              className="border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm"
              value={medForm.riwayat_alergi}
              onChange={(e) =>
                setMedForm({ ...medForm, riwayat_alergi: e.target.value })
              }
            />
            <input
              required
              placeholder="Diagnosis Klinis"
              className="border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm"
              value={medForm.diagnosis}
              onChange={(e) =>
                setMedForm({ ...medForm, diagnosis: e.target.value })
              }
            />
            <input
              required
              placeholder="Resep Obat & Dosis"
              className="border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm"
              value={medForm.resep_obat}
              onChange={(e) =>
                setMedForm({ ...medForm, resep_obat: e.target.value })
              }
            />
            <button
              disabled={!selectedPatient}
              className="sm:col-span-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white font-semibold py-2.5 rounded-xl text-sm"
            >
              Simpan Rekam Medis Terenkripsi
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

// ==========================================
// 3. PORTAL ADMIN (INSTANSI & KEPATUHAN PRIVASI)
// ==========================================
function AdminPortal({ session, activeNav, setActiveNav }) {
  const [stats, setStats] = useState(null);
  const [users, setUsers] = useState([]);
  const [invites, setInvites] = useState([]);
  const [userSearch, setUserSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [invForm, setInvForm] = useState({
    role: "SANTRI",
    intended_name: "",
    identity_number: "",
  });
  const [targetSantri, setTargetSantri] = useState("");
  const [complianceResult, setComplianceResult] = useState(null);
  const [copiedCode, setCopiedCode] = useState("");
  const [lastSync, setLastSync] = useState("");
  const [toast, setToast] = useState("");

  const headers = {
    Authorization: `Bearer ${session.token}`,
    "Content-Type": "application/json",
  };

  const loadAdminData = useCallback(async () => {
    try {
      const [stRes, invRes, dirRes] = await Promise.all([
        fetch(`${API}/api/v1/admin/stats`, { headers }),
        fetch(`${API}/api/v1/admin/invitations`, { headers }),
        fetch(`${API}/api/v1/users/directory`, { headers }),
      ]);
      if (stRes.ok) setStats(await stRes.json());
      if (invRes.ok) setInvites(await invRes.json());
      if (dirRes.ok) setUsers(await dirRes.json());
      setLastSync(new Date().toLocaleTimeString("id-ID"));
    } catch {}
  }, [session.token]);

  useEffect(() => {
    loadAdminData();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") loadAdminData();
    }, POLL_INTERVAL_MS);
    window.addEventListener("focus", loadAdminData);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", loadAdminData);
    };
  }, [loadAdminData]);

  const handleCreateInvite = async (e) => {
    e.preventDefault();
    const res = await fetch(`${API}/api/v1/admin/invitations`, {
      method: "POST",
      headers,
      body: JSON.stringify(invForm),
    });
    if (res.ok) {
      const created = await res.json();
      setInvForm({ role: "SANTRI", intended_name: "", identity_number: "" });
      setToast(
        `Kode aktivasi ${created.code} diterbitkan untuk ${created.intended_name}.`,
      );
      loadAdminData();
    }
  };

  const copyCode = (code) => {
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(""), 1800);
  };

  const runIsolationSelfTest = async () => {
    if (!targetSantri) return;
    const res = await fetch(`${API}/api/v1/records/patient/${targetSantri}`, {
      headers,
    });
    setComplianceResult({ status: res.status, body: await res.json() });
  };

  const santriList = users.filter((u) => u.role === "SANTRI");
  const filteredUsers = users.filter((u) => {
    const matchRole = roleFilter === "ALL" || u.role === roleFilter;
    const q = userSearch.toLowerCase();
    return (
      matchRole &&
      (!q ||
        u.full_name.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q))
    );
  });

  const roleBadge = {
    SANTRI: "bg-emerald-50 text-emerald-700 border-emerald-200",
    MEDIS: "bg-sky-50 text-sky-700 border-sky-200",
    ADMIN: "bg-purple-50 text-purple-700 border-purple-200",
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-end gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900">
            Portal Administrasi Pesantren
          </h2>
          <p className="text-xs text-slate-500">
            Manajemen akun &amp; kepatuhan privasi • Sinkron:{" "}
            {lastSync || "..."}
          </p>
        </div>
        {activeNav === "main" && (
          <button
            onClick={() => setActiveNav("invites")}
            className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-4 py-2.5 rounded-xl shadow-sm"
          >
            + Terbitkan Kode Aktivasi
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <StatCard label="Total Pengguna" value={users.length} accent="slate" />
        <StatCard
          label="Akun Santri"
          value={users.filter((u) => u.role === "SANTRI").length}
          accent="emerald"
        />
        <StatCard
          label="Tenaga Medis"
          value={users.filter((u) => u.role === "MEDIS").length}
          accent="teal"
        />
        <StatCard
          label="Catatan Terenkripsi"
          value={stats?.total_encrypted_records ?? 0}
          accent="emerald"
        />
      </div>

      {toast && <ToastBanner text={toast} onClose={() => setToast("")} />}

      {activeNav === "main" && (
        <div className="bg-white p-6 rounded-2xl border shadow-sm space-y-4">
          <div className="flex flex-wrap justify-between items-center gap-3">
            <div>
              <h3 className="font-bold text-slate-900">
                Direktori Pengguna Terdaftar ({filteredUsers.length})
              </h3>
              <p className="text-xs text-slate-500">
                Daftar identitas akun aktif tanpa akses terhadap isi rekam
                medis.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                placeholder="Cari nama atau @username..."
                className="border border-slate-200 rounded-xl px-3.5 py-2 text-xs outline-none focus:border-emerald-500"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
              />
              <select
                className="border border-slate-200 rounded-xl px-3 py-2 text-xs bg-white"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
              >
                <option value="ALL">Semua Peran</option>
                <option value="SANTRI">Santri</option>
                <option value="MEDIS">Tenaga Medis</option>
                <option value="ADMIN">Admin</option>
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-100 text-slate-600">
                <tr>
                  <th className="p-3 rounded-tl-xl">Pengguna</th>
                  <th className="p-3">Username</th>
                  <th className="p-3">Peran</th>
                  <th className="p-3">Kunci Pemulihan</th>
                  <th className="p-3 rounded-tr-xl">Terdaftar</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {filteredUsers.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50">
                    <td className="p-3 font-semibold text-slate-900 flex items-center gap-2.5">
                      <span className="w-7 h-7 rounded-full bg-slate-200 text-slate-700 font-bold text-[10px] flex items-center justify-center">
                        {getInitials(u.full_name)}
                      </span>
                      {u.full_name}
                    </td>
                    <td className="p-3 font-mono text-emerald-700 font-semibold">
                      @{u.username}
                    </td>
                    <td className="p-3">
                      <span
                        className={`px-2.5 py-1 rounded-full border text-[10px] font-bold ${roleBadge[u.role]}`}
                      >
                        {u.role}
                      </span>
                    </td>
                    <td className="p-3">
                      {u.has_recovery_key ? (
                        <span className="text-emerald-600 font-semibold">
                          ✓ Aktif
                        </span>
                      ) : (
                        <span className="text-amber-600 font-medium">
                          Belum dibuat
                        </span>
                      )}
                    </td>
                    <td className="p-3 text-slate-500 whitespace-nowrap">
                      {new Date(u.created_at).toLocaleDateString("id-ID")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeNav === "invites" && (
        <div className="space-y-6">
          <div className="bg-white p-6 rounded-2xl border shadow-sm space-y-4">
            <div>
              <h3 className="font-bold text-slate-900">
                Terbitkan Kode Aktivasi Baru
              </h3>
              <p className="text-xs text-slate-500">
                Berikan kode ini kepada santri atau tenaga medis baru untuk
                mengaktifkan akun resmi.
              </p>
            </div>
            <form
              onSubmit={handleCreateInvite}
              className="grid sm:grid-cols-4 gap-3"
            >
              <select
                className="border border-slate-200 rounded-xl px-3 py-2.5 text-xs bg-white"
                value={invForm.role}
                onChange={(e) =>
                  setInvForm({ ...invForm, role: e.target.value })
                }
              >
                <option value="SANTRI">Peran: Santri / Wali</option>
                <option value="MEDIS">Peran: Tenaga Medis</option>
              </select>
              <input
                required
                placeholder="Nama Lengkap Resmi"
                className="border border-slate-200 rounded-xl px-3 py-2.5 text-xs"
                value={invForm.intended_name}
                onChange={(e) =>
                  setInvForm({ ...invForm, intended_name: e.target.value })
                }
              />
              <input
                placeholder="NIS Santri / No. STR"
                className="border border-slate-200 rounded-xl px-3 py-2.5 text-xs"
                value={invForm.identity_number}
                onChange={(e) =>
                  setInvForm({ ...invForm, identity_number: e.target.value })
                }
              />
              <button className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl py-2.5">
                Buat Kode Aktivasi
              </button>
            </form>
          </div>

          <div className="bg-white p-6 rounded-2xl border shadow-sm space-y-3">
            <h3 className="font-bold text-slate-900">Riwayat Kode Aktivasi</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 text-slate-600">
                  <tr>
                    <th className="p-3 rounded-tl-xl">Kode Aktivasi</th>
                    <th className="p-3">Peran</th>
                    <th className="p-3">Nama</th>
                    <th className="p-3">NIS / STR</th>
                    <th className="p-3 rounded-tr-xl">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {invites.map((inv) => (
                    <tr key={inv.code}>
                      <td className="p-3">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-emerald-700">
                            {inv.code}
                          </span>
                          {!inv.used_at && (
                            <button
                              onClick={() => copyCode(inv.code)}
                              className="text-[10px] bg-slate-100 hover:bg-emerald-100 px-2 py-0.5 rounded font-semibold text-slate-600"
                            >
                              {copiedCode === inv.code ? "✓ Tersalin" : "Salin"}
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="p-3">{inv.role}</td>
                      <td className="p-3 font-medium">{inv.intended_name}</td>
                      <td className="p-3 text-slate-500">
                        {inv.identity_number || "-"}
                      </td>
                      <td className="p-3">
                        {inv.used_at ? (
                          <span className="text-slate-400">Sudah Dipakai</span>
                        ) : (
                          <span className="text-emerald-600 font-semibold">
                            Aktif
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeNav === "audit" && (
        <div className="space-y-6">
          <div className="bg-white p-6 rounded-2xl border shadow-sm space-y-3">
            <h3 className="font-bold text-slate-900">
              Kebijakan Keamanan &amp; Privasi Aktif
            </h3>
            <div className="grid sm:grid-cols-3 gap-3 text-xs">
              <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-100">
                <p className="font-bold text-emerald-800">
                  Enkripsi Sisi Klien
                </p>
                <p className="text-slate-600 mt-1">
                  AES-256-GCM + RSA-OAEP 2048-bit aktif pada seluruh catatan
                  klinis.
                </p>
              </div>
              <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-100">
                <p className="font-bold text-emerald-800">
                  Isolasi Hak Akses (RBAC)
                </p>
                <p className="text-slate-600 mt-1">
                  Akun pengelola dibatasi hanya untuk administrasi dan statistik
                  agregat.
                </p>
              </div>
              <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-100">
                <p className="font-bold text-emerald-800">Audit Log Otomatis</p>
                <p className="text-slate-600 mt-1">
                  Seluruh akses dan penolakan tercatat transparan pada portal
                  santri.
                </p>
              </div>
            </div>
          </div>

          <div className="bg-white p-6 rounded-2xl border shadow-sm space-y-4">
            <div>
              <h3 className="font-bold text-slate-900">
                Diagnostik Isolasi Hak Akses (Compliance Self-Test)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Verifikasi berkala untuk memastikan konfigurasi server tetap
                menolak permintaan baca data klinis dari akun Administrator.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <select
                className="flex-1 border rounded-xl px-3.5 py-2.5 text-sm bg-white"
                value={targetSantri}
                onChange={(e) => setTargetSantri(e.target.value)}
              >
                <option value="">
                  -- Pilih Akun Santri untuk Verifikasi --
                </option>
                {santriList.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.full_name} (@{s.username})
                  </option>
                ))}
              </select>
              <button
                onClick={runIsolationSelfTest}
                disabled={!targetSantri}
                className="bg-slate-800 hover:bg-slate-900 disabled:opacity-40 text-white text-xs font-semibold px-5 py-2.5 rounded-xl"
              >
                Jalankan Uji Isolasi
              </button>
            </div>
            {complianceResult && (
              <pre className="bg-slate-950 text-emerald-400 p-4 rounded-xl text-xs overflow-x-auto">
                {JSON.stringify(complianceResult, null, 2)}
              </pre>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function StatCard({ label, value, accent = "emerald" }) {
  const colors = {
    emerald: "text-emerald-700",
    teal: "text-teal-700",
    red: "text-red-600",
    slate: "text-slate-800",
  };
  return (
    <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-sm">
      <p className="text-xs text-slate-500 font-medium">{label}</p>
      <p className={`text-2xl font-extrabold mt-1 ${colors[accent]}`}>
        {value}
      </p>
    </div>
  );
}

function ToastBanner({ text, onClose }) {
  return (
    <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs px-4 py-3 rounded-xl flex justify-between items-center shadow-sm">
      <span className="font-medium">{text}</span>
      <button
        onClick={onClose}
        className="font-bold px-2 hover:text-emerald-600"
      >
        ✕
      </button>
    </div>
  );
}

function EmptyState({ title, desc }) {
  return (
    <div className="bg-white p-10 rounded-2xl border border-dashed border-slate-300 text-center space-y-1">
      <p className="text-sm font-bold text-slate-700">{title}</p>
      <p className="text-xs text-slate-500">{desc}</p>
    </div>
  );
}
