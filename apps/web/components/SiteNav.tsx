"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { apiRequest, clearApiSession, DEFAULT_OUTLET_CODE, getApiSession } from "@/lib/api";

const links = [
  { href: "/", label: "Beranda" },
  { href: `/m/${encodeURIComponent(DEFAULT_OUTLET_CODE)}/M03`, label: "Menu QR" },
  { href: "/pos", label: "POS" },
  { href: "/kds", label: "Dapur" },
  { href: "/reservasi", label: "Reservasi · lokal" },
  { href: "/delivery", label: "Antar · lokal" },
  { href: "/courier", label: "Kurir · lokal" },
  { href: "/admin", label: "Admin" },
];

export function SiteNav() {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<{ name: string; role: string; isDemo: boolean } | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [apiStatus, setApiStatus] = useState<"checking" | "online" | "offline">("checking");

  useEffect(() => {
    const sync = () => {
      const session = getApiSession();
      setUser(
        session
          ? { name: session.user.fullName, role: session.user.role, isDemo: session.mode === "demo" }
          : null,
      );
      setExpiresAt(session?.expiresAt ?? null);
    };
    sync();
    window.addEventListener("storage", sync);
    window.addEventListener("focus", sync);
    window.addEventListener("tehkita:api-auth", sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("focus", sync);
      window.removeEventListener("tehkita:api-auth", sync);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const checkApi = async () => {
      try {
        const health = await apiRequest<{ status: string; database: string }>("health");
        if (active) {
          setApiStatus(health.status === "ok" && health.database === "up" ? "online" : "offline");
        }
      } catch {
        if (active) setApiStatus("offline");
      }
    };
    void checkApi();
    const timer = window.setInterval(() => void checkApi(), 30_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  const active = (href: string) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <>
    <header className="sticky top-0 z-40 border-b border-stone-200 bg-[#fdfcf8]/95 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-[1280px] items-center gap-3 px-4 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-700 text-sm font-bold text-white">
            TK
          </span>
          <span className="leading-none">
            <span className="block text-sm font-bold tracking-tight">TEH KITA</span>
            <span
              className={`block text-[10px] font-medium tracking-[0.1em] ${
                apiStatus === "online"
                  ? "text-emerald-700"
                  : apiStatus === "offline"
                    ? "text-amber-700"
                    : "text-stone-500"
              }`}
              aria-live="polite"
            >
              {apiStatus === "online" ? "API + DB AKTIF" : apiStatus === "offline" ? "API OFFLINE" : "MEMERIKSA API"}
            </span>
          </span>
        </Link>

        <nav className="hidden min-w-0 flex-1 items-center gap-0.5 overflow-x-auto lg:flex" aria-label="Navigasi utama">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={`whitespace-nowrap rounded-full px-3 py-1.5 text-sm transition ${
                active(link.href)
                  ? "bg-teal-700 font-medium text-white"
                  : "text-stone-700 hover:bg-stone-100 hover:text-stone-900"
              }`}
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          {user ? (
            <div className="hidden items-center gap-2 sm:flex">
              <span
                className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs text-emerald-800"
                title={expiresAt ? `Sesi berakhir ${new Date(expiresAt).toLocaleString("id-ID")}` : undefined}
              >
                {user.name} · {user.role}
              </span>
              <button
                onClick={() => {
                  clearApiSession();
                  router.push("/login");
                  router.refresh();
                }}
                className="rounded-full border border-stone-200 bg-white px-3 py-1.5 text-xs hover:bg-stone-50"
              >
                Keluar
              </button>
            </div>
          ) : (
            <Link
              href="/login"
              className="hidden rounded-full border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium hover:bg-stone-50 sm:inline-flex"
            >
              Login staf
            </Link>
          )}
          <Link
            href="/pos"
            className="rounded-full bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-teal-800 sm:text-sm"
          >
            Buka POS
          </Link>
        </div>
      </div>

      <div className="border-t border-stone-100 lg:hidden">
        <nav className="flex gap-1 overflow-x-auto px-4 py-2" aria-label="Navigasi seluler">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={`whitespace-nowrap rounded-full border px-3 py-1.5 text-xs ${
                active(link.href)
                  ? "border-teal-700 bg-teal-700 text-white"
                  : "border-stone-200 bg-stone-50 text-stone-700"
              }`}
            >
              {link.label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
    {user?.isDemo && (
      <aside
        role="status"
        className="border-b border-amber-300 bg-amber-50 px-4 py-2 text-center text-xs leading-5 text-amber-950"
      >
        <strong>Mode demo lokal:</strong> sesi simulasi tanpa token API. Data server tidak dimuat; perubahan API diblokir.
      </aside>
    )}
    </>
  );
}
