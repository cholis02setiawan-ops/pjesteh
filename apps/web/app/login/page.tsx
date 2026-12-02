"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import {
  ApiError,
  apiRequest,
  clearApiSession,
  getApiSession,
  saveApiSession,
  TENANT_SLUG,
  type ApiUser,
} from "@/lib/api";

type LoginResponse = {
  accessToken: string;
  tokenType: "Bearer";
  expiresIn?: string;
  user: ApiUser;
};

export default function Login() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<ReturnType<typeof getApiSession>>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [tenantSlug, setTenantSlug] = useState(TENANT_SLUG);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setSession(getApiSession());
    setReady(true);
    const sync = () => setSession(getApiSession());
    window.addEventListener("tehkita:api-auth", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("tehkita:api-auth", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (username.trim().length < 2 || password.length === 0) {
      setError("Isi username dan password.");
      return;
    }

    setLoading(true);
    try {
      const result = await apiRequest<LoginResponse>("auth/login", {
        method: "POST",
        body: JSON.stringify({
          username: username.trim(),
          password,
          ...(tenantSlug.trim() ? { tenantSlug: tenantSlug.trim() } : {}),
        }),
      });
      saveApiSession(result.accessToken, result.user, result.expiresIn);
      setSession(getApiSession());
      setPassword("");
      router.push(result.user.role === "CASHIER" ? "/pos" : "/admin");
      router.refresh();
    } catch (cause) {
      setError(
        cause instanceof ApiError
          ? cause.message
          : "Tidak dapat terhubung ke API. Pastikan backend dan PostgreSQL sudah berjalan.",
      );
    } finally {
      setLoading(false);
    }
  }

  if (!ready) {
    return <div className="mx-auto max-w-[560px] px-4 py-10 text-sm text-stone-500">Memuat sesi…</div>;
  }

  if (session) {
    return (
      <main className="mx-auto max-w-[560px] px-4 py-10">
        <section className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-xl">✓</div>
          <h1 className="mt-4 text-xl font-bold">Masuk sebagai {session.user.fullName}</h1>
          <p className="mt-1 text-sm text-stone-600">
            {session.user.username} · {session.user.role} · {session.user.outlet ?? "Semua outlet"}
          </p>
          <div className="mt-2 text-xs text-stone-500">
            Sesi berakhir {new Date(session.expiresAt).toLocaleString("id-ID")}
          </div>
          <div className="mt-5 grid gap-2 sm:grid-cols-2">
            <Link
              href={session.user.role === "CASHIER" ? "/pos" : "/admin"}
              className="rounded-full bg-teal-700 py-2.5 text-center text-sm font-semibold text-white"
            >
              Buka {session.user.role === "CASHIER" ? "POS" : "dashboard"}
            </Link>
            <button
              onClick={() => {
                clearApiSession();
                setSession(null);
              }}
              className="rounded-full border border-stone-200 py-2.5 text-sm font-medium"
            >
              Keluar
            </button>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-[560px] px-4 py-10">
      <section className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-700 text-xl text-white">🍃</div>
        <h1 className="mt-4 text-xl font-bold">Login staf</h1>
        <p className="mt-1 text-sm leading-6 text-stone-600">
          Login diverifikasi oleh API menggunakan akun yang terdaftar di database.
        </p>

        <form onSubmit={submit} className="mt-5 space-y-3">
          <label className="block text-sm font-medium" htmlFor="login-tenant">
            Tenant
            <input
              id="login-tenant"
              value={tenantSlug}
              onChange={(event) => setTenantSlug(event.target.value)}
              autoComplete="organization"
              className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2.5 font-normal"
            />
          </label>
          <label className="block text-sm font-medium" htmlFor="login-username">
            Username
            <input
              id="login-username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoComplete="username"
              required
              className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2.5 font-normal"
            />
          </label>
          <label className="block text-sm font-medium" htmlFor="login-password">
            Password
            <input
              id="login-password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              required
              className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2.5 font-normal"
            />
          </label>
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-full bg-teal-700 py-3 text-sm font-semibold text-white hover:bg-teal-800 disabled:cursor-wait disabled:opacity-60"
          >
            {loading ? "Memeriksa akun…" : "Masuk"}
          </button>
        </form>

        {error && (
          <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}
        <div className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-950">
          Akun lokal hasil seed: <b>owner</b>, <b>admin</b>, <b>kasir</b>, atau <b>barista</b>. Password awal
          dapat dilihat di konfigurasi <code>SEED_PASSWORD</code>; ganti sebelum deployment publik.
        </div>
        <Link href="/" className="mt-4 inline-flex text-sm font-medium text-teal-800 underline">
          Kembali ke beranda
        </Link>
      </section>
    </main>
  );
}
