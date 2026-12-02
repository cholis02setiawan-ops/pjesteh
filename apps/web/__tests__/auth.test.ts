import { describe, expect, it } from "vitest";
import { hashPassword, sha256, verifyPassword, type OwnerCred } from "@/lib/auth";

describe("sha256", () => {
  it("matches the standard test vectors", () => {
    expect(sha256("")).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    expect(sha256("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
    expect(sha256("The quick brown fox jumps over the lazy dog")).toBe(
      "d7a8fbb307d7809469ca9abcb0082e4f8d5651e46d3cdb762d02d0bf37c9e592",
    );
  });
});

describe("hashPassword", () => {
  it("is deterministic for the same salt and rejects a different password", () => {
    const salt = "0123456789abcdef0123456789abcdef";
    const hash = hashPassword("correct horse battery staple", salt, 2);
    const credential: OwnerCred = {
      username: "owner",
      passwordHash: hash,
      salt,
      iterations: 2,
      createdAt: new Date().toISOString(),
    };

    expect(hash.startsWith("iterated-sha256$2$")).toBe(true);
    expect(verifyPassword("correct horse battery staple", credential)).toBe(true);
    expect(verifyPassword("wrong password", credential)).toBe(false);
  });

  it("changes when the salt changes", () => {
    expect(hashPassword("same", "salt-a", 1)).not.toBe(hashPassword("same", "salt-b", 1));
  });
});
