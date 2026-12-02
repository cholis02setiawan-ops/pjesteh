"use client";

/**
 * Demo authentication for the browser-only admin panel.
 *
 * Passwords are stored as salted, iterated SHA-256 hashes instead of plain
 * text. This is still NOT production-grade authentication: the data lives in
 * localStorage and there is no server-side authorization. The production API
 * uses bcrypt + JWT (see apps/api).
 */

export type OwnerCred = {
  username: string;
  passwordHash: string;
  salt: string;
  iterations: number;
  createdAt: string;
};

export type Session = {
  username: string;
  loginAt: string;
  expiresAt: string;
};

const OWNER_KEY = "tehkita_owner";
const SESSION_KEY = "tehkita_session";
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const ITERATIONS = 3000;

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(value: number, amount: number): number {
  return (value >>> amount) | (value << (32 - amount));
}

export function sha256(message: string): string {
  const bytes = new TextEncoder().encode(message);
  const length = bytes.length;
  const total = (((length + 8) >> 6) + 1) << 6;
  const buffer = new Uint8Array(total);
  buffer.set(bytes);
  buffer[length] = 0x80;
  const view = new DataView(buffer.buffer);
  const bitLength = length * 8;
  view.setUint32(total - 8, Math.floor(bitLength / 0x100000000), false);
  view.setUint32(total - 4, bitLength >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;
  const w = new Uint32Array(64);

  for (let offset = 0; offset < total; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;

    for (let i = 0; i < 64; i++) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + s1 + ch + K[i] + w[i]) >>> 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (s0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + t1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) >>> 0;
    }

    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((value) => value.toString(16).padStart(8, "0"))
    .join("");
}

function randomSalt(): string {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== "undefined" && "getRandomValues" in crypto) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function hashPassword(password: string, salt: string, iterations = ITERATIONS): string {
  let digest = sha256(`${salt}:${password}`);
  for (let i = 0; i < iterations; i++) {
    digest = sha256(`${digest}:${salt}:${i}`);
  }
  return `iterated-sha256$${iterations}$${salt}$${digest}`;
}

function legacyHash(password: string): string {
  let hash = 0;
  for (let i = 0; i < password.length; i++) hash = (Math.imul(31, hash) + password.charCodeAt(i)) | 0;
  return `h_${Math.abs(hash).toString(36)}_${password.length}`;
}

export function verifyPassword(password: string, credential: OwnerCred): boolean {
  if (credential.passwordHash.startsWith("iterated-sha256$")) {
    return hashPassword(password, credential.salt, credential.iterations) === credential.passwordHash;
  }
  return legacyHash(password) === credential.passwordHash;
}

export function getOwner(): OwnerCred | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(OWNER_KEY);
    return raw ? (JSON.parse(raw) as OwnerCred) : null;
  } catch {
    return null;
  }
}

export function hasOwner(): boolean {
  return getOwner() !== null;
}

function writeSession(username: string): void {
  const now = Date.now();
  const session: Session = {
    username,
    loginAt: new Date(now).toISOString(),
    expiresAt: new Date(now + SESSION_TTL_MS).toISOString(),
  };
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function createOwner(username: string, password: string): void {
  const salt = randomSalt();
  const credential: OwnerCred = {
    username: username.trim(),
    passwordHash: hashPassword(password, salt),
    salt,
    iterations: ITERATIONS,
    createdAt: new Date().toISOString(),
  };
  localStorage.setItem(OWNER_KEY, JSON.stringify(credential));
  writeSession(credential.username);
}

export function login(username: string, password: string): boolean {
  const owner = getOwner();
  if (!owner || owner.username !== username.trim() || !verifyPassword(password, owner)) return false;

  if (!owner.passwordHash.startsWith("iterated-sha256$")) {
    const salt = randomSalt();
    const upgraded: OwnerCred = {
      ...owner,
      passwordHash: hashPassword(password, salt),
      salt,
      iterations: ITERATIONS,
    };
    localStorage.setItem(OWNER_KEY, JSON.stringify(upgraded));
  }
  writeSession(owner.username);
  return true;
}

export function logout(): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(SESSION_KEY);
}

export function getSession(): Session | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw) as Session;
    if (!session.expiresAt || new Date(session.expiresAt).getTime() <= Date.now()) {
      localStorage.removeItem(SESSION_KEY);
      return null;
    }
    return session;
  } catch {
    return null;
  }
}

export function isLoggedIn(): boolean {
  return getSession() !== null;
}

export function currentUser(): string | null {
  return getSession()?.username ?? null;
}

export function sessionExpiresAt(): string | null {
  return getSession()?.expiresAt ?? null;
}

export function changePassword(oldPassword: string, newPassword: string): boolean {
  const owner = getOwner();
  if (!owner || !verifyPassword(oldPassword, owner)) return false;
  const salt = randomSalt();
  const updated: OwnerCred = {
    ...owner,
    passwordHash: hashPassword(newPassword, salt),
    salt,
    iterations: ITERATIONS,
  };
  localStorage.setItem(OWNER_KEY, JSON.stringify(updated));
  return true;
}

export function resetAll(): void {
  if (typeof window === "undefined") return;
  Object.keys(localStorage)
    .filter((key) => key.startsWith("tehkita_"))
    .forEach((key) => localStorage.removeItem(key));
}
