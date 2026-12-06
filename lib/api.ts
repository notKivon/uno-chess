import "server-only";
import { NextResponse } from "next/server";

export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ"; // no I or O

export function makeCode(len = 4) {
  let s = "";
  for (let i = 0; i < len; i++) s += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  return s;
}

export function normalizeCode(raw: string) {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
}

export function cleanName(raw: unknown, fallback: string) {
  const s = typeof raw === "string" ? raw.trim().replace(/\s+/g, " ").slice(0, 20) : "";
  return s || fallback;
}

export const newToken = () => crypto.randomUUID();

export const err = (message: string, status = 400) => NextResponse.json({ error: message }, { status });
