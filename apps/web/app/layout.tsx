import type { Metadata } from "next";
import "./globals.css";
import { SiteNav } from "@/components/SiteNav";

export const metadata: Metadata = {
  title: "Esteh Platform",
  description:
    "Platform operasional kedai es teh. Alur transaksi utama memakai API; fitur prototipe ditandai sebagai lokal.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className="antialiased">
      <body className="flex min-h-dvh flex-col">
        <a
          href="#konten"
          className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-full focus:bg-stone-900 focus:px-4 focus:py-2 focus:text-sm focus:text-white"
        >
          Lewati ke konten
        </a>
        <SiteNav />
        <main id="konten" className="flex-1">
          {children}
        </main>
        <footer className="border-t border-stone-200 py-6 text-center text-xs text-stone-500">
          <div className="mx-auto max-w-[1280px] px-6">
            Esteh Platform · Alur utama memakai API dan database yang dikonfigurasi · Prototipe lokal diberi label.
          </div>
        </footer>
      </body>
    </html>
  );
}
