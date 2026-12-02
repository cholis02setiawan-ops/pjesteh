"use client";

import { useEffect, useMemo, useState } from "react";
import { loadPolicies } from "@/lib/store";
import type { DepositPolicy } from "@/lib/data";
import { formatIDR } from "@/lib/money";
import {
  createReservation,
  loadReservations,
  payReservationDeposit,
  quoteDeposit,
  reservationStatusLabel,
  setReservationStatus,
  subscribeReservations,
  type Reservation,
} from "@/lib/reservations";

const AREAS = ["Lesehan", "Indoor", "Outdoor"];

export default function Reservasi() {
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  const [policies, setPolicies] = useState<DepositPolicy[]>([]);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [date, setDate] = useState(tomorrow);
  const [time, setTime] = useState("19:00");
  const [party, setParty] = useState(6);
  const [area, setArea] = useState("Lesehan");
  const [notes, setNotes] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const syncPolicies = () => setPolicies(loadPolicies());
    setPolicies(loadPolicies());
    setReservations(loadReservations());
    const unsubscribe = subscribeReservations(() => setReservations(loadReservations()));
    window.addEventListener("tehkita:products", syncPolicies);
    return () => {
      unsubscribe();
      window.removeEventListener("tehkita:products", syncPolicies);
    };
  }, []);

  const quote = useMemo(
    () => quoteDeposit({ partySize: party, area, date, policies }),
    [party, area, date, policies],
  );

  function submit() {
    if (!name.trim() || !phone.trim()) {
      setError("Nama dan nomor telepon wajib diisi.");
      return;
    }
    if (party < 1) {
      setError("Jumlah tamu minimal 1.");
      return;
    }
    const reservation = createReservation({
      name,
      phone,
      area,
      date,
      time,
      partySize: party,
      notes,
      policies,
    });
    setReservations(loadReservations());
    setNotice(
      `Reservasi ${reservation.code} dibuat. ${
        reservation.depositRequired > 0
          ? `DP ${formatIDR(reservation.depositRequired)} berstatus menunggu pembayaran (simulasi).`
          : "Tanpa DP, langsung terkonfirmasi."
      }`,
    );
    setError("");
    setName("");
    setPhone("");
    setNotes("");
  }

  const pending = reservations.filter((reservation) => reservation.status === "PENDING_DEPOSIT").length;
  const confirmed = reservations.filter((reservation) => reservation.status === "CONFIRMED").length;

  return (
    <div className="mx-auto max-w-[1080px] px-4 py-6">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-xl font-bold">Reservasi & uang muka</h1>
        <span className="rounded-full border bg-white px-3 py-1.5 text-xs">
          {reservations.length} reservasi · {pending} menunggu DP · {confirmed} terkonfirmasi
        </span>
        <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-800">
          Pembayaran DP disimulasikan
        </span>
      </div>
      <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-950">
        Prototipe lokal: reservasi dan status DP hanya tersimpan di browser ini, tidak masuk database, dan tidak
        mengunci meja. Jangan gunakan sebagai konfirmasi reservasi atau tagihan resmi.
      </div>
      <p className="mt-1 text-sm text-stone-600">
        Kebijakan DP diambil dari pengaturan admin. Reservasi menyimpan nominal DP saat dibuat, sehingga perubahan
        kebijakan berikutnya tidak mengubah tagihan lama.
      </p>

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-[1.05fr_0.95fr]">
        <div className="rounded-2xl border border-stone-200 bg-white p-4">
          <h2 className="text-sm font-semibold">Buat reservasi</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="text-sm">
              Nama tamu
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Nama pemesan"
                className="mt-1 w-full rounded-full border border-stone-200 px-3 py-2 text-sm"
              />
            </label>
            <label className="text-sm">
              Nomor telepon
              <input
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                placeholder="08xx"
                className="mt-1 w-full rounded-full border border-stone-200 px-3 py-2 text-sm"
              />
            </label>
            <label className="text-sm">
              Tanggal
              <input
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
                className="mt-1 w-full rounded-full border border-stone-200 px-3 py-2 text-sm"
              />
            </label>
            <label className="text-sm">
              Jam
              <input
                type="time"
                value={time}
                onChange={(event) => setTime(event.target.value)}
                className="mt-1 w-full rounded-full border border-stone-200 px-3 py-2 text-sm"
              />
            </label>
            <label className="text-sm">
              Jumlah orang
              <input
                type="number"
                min={1}
                value={party}
                onChange={(event) => setParty(Number.parseInt(event.target.value || "0", 10) || 0)}
                className="mt-1 w-full rounded-full border border-stone-200 px-3 py-2 text-sm"
              />
            </label>
            <label className="text-sm">
              Area
              <select
                value={area}
                onChange={(event) => setArea(event.target.value)}
                className="mt-1 w-full rounded-full border border-stone-200 px-3 py-2 text-sm"
              >
                {AREAS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="mt-3 block text-sm">
            Catatan
            <textarea
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              rows={2}
              placeholder="Kebutuhan khusus, kursi bayi, dll."
              className="mt-1 w-full rounded-xl border border-stone-200 px-3 py-2 text-sm"
            />
          </label>

          <div className="mt-3 rounded-xl border border-stone-200 bg-stone-50 p-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-sm font-semibold">{quote.policy?.name ?? "Tanpa DP"}</div>
                <p className="text-xs text-stone-600">{quote.explanation}</p>
              </div>
              <div className="text-right">
                <div className="text-[11px] text-stone-500">DP dihitung</div>
                <div className="text-lg font-bold">{formatIDR(quote.amount)}</div>
              </div>
            </div>
            {quote.policy && (
              <div className="mt-2 text-xs text-stone-600">
                Batas bayar {quote.policy.payment_window_minutes} menit · saat datang:{" "}
                {quote.policy.on_arrival === "DEDUCT"
                  ? "DP dipotong dari tagihan"
                  : quote.policy.on_arrival === "FORFEIT"
                    ? "DP hangus"
                    : "sebagian dipotong"}
              </div>
            )}
          </div>

          <button
            onClick={submit}
            className="mt-3 w-full rounded-full bg-teal-700 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
          >
            Buat reservasi
          </button>
          {notice && <p className="mt-2 rounded-xl bg-emerald-50 px-3 py-2 text-xs text-emerald-800">{notice}</p>}
          {error && <p className="mt-2 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>}
          <p className="mt-2 text-[11px] leading-4 text-stone-500">
            Tidak ada penguncian slot otomatis, kapasitas meja, atau pengingat WhatsApp di demo ini. DP juga tidak
            masuk ke gateway pembayaran.
          </p>
        </div>

        <div className="space-y-3">
          <div className="rounded-2xl border border-stone-200 bg-white p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Daftar reservasi</h2>
              <span className="text-xs text-stone-500">urut tanggal</span>
            </div>
            <div className="mt-2 space-y-2">
              {reservations.length === 0 ? (
                <div className="rounded-xl border border-dashed p-6 text-center text-sm text-stone-500">
                  Belum ada reservasi. Buat satu di formulir.
                </div>
              ) : (
                reservations.map((reservation) => (
                  <article key={reservation.id} className="rounded-xl border border-stone-200 p-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold">
                          {reservation.code} · {reservation.name}
                        </div>
                        <div className="text-xs text-stone-500">
                          {reservation.date} {reservation.time} · {reservation.partySize} orang ·{" "}
                          {reservation.area}
                        </div>
                        <div className="text-xs text-stone-500">
                          {reservation.policyName} · DP {formatIDR(reservation.depositRequired)}
                          {reservation.depositPaid > 0 ? " (lunas simulasi)" : ""}
                        </div>
                      </div>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                          reservation.status === "PENDING_DEPOSIT"
                            ? "border-amber-200 bg-amber-50 text-amber-800"
                            : reservation.status === "CONFIRMED"
                              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                              : reservation.status === "CANCELLED" || reservation.status === "NO_SHOW"
                                ? "border-red-200 bg-red-50 text-red-700"
                                : "border-stone-200 bg-stone-50 text-stone-700"
                        }`}
                      >
                        {reservationStatusLabel(reservation.status)}
                      </span>
                    </div>
                    {reservation.notes && <p className="mt-1 text-xs text-stone-600">{reservation.notes}</p>}
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {reservation.status === "PENDING_DEPOSIT" && (
                        <button
                          onClick={() => {
                            payReservationDeposit(reservation.id);
                            setReservations(loadReservations());
                          }}
                          className="rounded-full bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white"
                        >
                          Tandai DP lunas (simulasi)
                        </button>
                      )}
                      {reservation.status === "CONFIRMED" && (
                        <>
                          <button
                            onClick={() => {
                              setReservationStatus(reservation.id, "SEATED");
                              setReservations(loadReservations());
                            }}
                            className="rounded-full bg-stone-900 px-3 py-1.5 text-xs font-semibold text-white"
                          >
                            Tamu duduk
                          </button>
                          <button
                            onClick={() => {
                              setReservationStatus(reservation.id, "NO_SHOW");
                              setReservations(loadReservations());
                            }}
                            className="rounded-full border px-3 py-1.5 text-xs"
                          >
                            Tidak datang
                          </button>
                        </>
                      )}
                      {reservation.status === "SEATED" && (
                        <button
                          onClick={() => {
                            setReservationStatus(reservation.id, "COMPLETED");
                            setReservations(loadReservations());
                          }}
                          className="rounded-full bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"
                        >
                          Selesai
                        </button>
                      )}
                      {(reservation.status === "PENDING_DEPOSIT" ||
                        reservation.status === "CONFIRMED" ||
                        reservation.status === "SEATED") && (
                        <button
                          onClick={() => {
                            setReservationStatus(reservation.id, "CANCELLED");
                            setReservations(loadReservations());
                          }}
                          className="rounded-full border border-red-200 px-3 py-1.5 text-xs text-red-700"
                        >
                          Batalkan
                        </button>
                      )}
                    </div>
                  </article>
                ))
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-stone-200 bg-white p-4 text-xs leading-5 text-stone-600">
            <b>Kebijakan DP yang tersedia</b>
            <div className="mt-2 space-y-1">
              {policies.map((policy) => (
                <div key={policy.id} className="flex justify-between gap-2 border-t border-stone-100 py-1 first:border-0">
                  <span>
                    {policy.name}
                    <span className="block text-[11px] text-stone-500">{policy.scope}</span>
                  </span>
                  <span className="text-right">
                    {policy.calc_method === "PER_PAX"
                      ? `${formatIDR(policy.value)}/orang`
                      : policy.calc_method === "FLAT"
                        ? formatIDR(policy.value)
                        : policy.calc_method === "PERCENT"
                          ? `${policy.value}%`
                          : "—"}
                    <span className="block text-[11px] text-stone-500">min. {policy.min_party_size} orang</span>
                  </span>
                </div>
              ))}
            </div>
            <p className="mt-2 text-[11px]">Ubah kebijakan di halaman Admin → Kebijakan DP.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
