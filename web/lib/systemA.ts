// Client for System A — the centralized Flask API.

const BASE = process.env.NEXT_PUBLIC_SYSTEM_A_URL || "http://127.0.0.1:5000";

export interface RecordA {
  id: number;
  nik?: string;
  nama: string;
  alamat_wallet: string;
  jumlah: number;
  status?: string;
}

export interface ManipulateResult {
  message: string;
  before: RecordA;
  after: RecordA;
  audit_trail: null;
}

async function req(path: string, init?: RequestInit) {
  const res = await fetch(`${BASE}${path}`, init);
  if (!res.ok && res.status !== 200 && res.status !== 201) {
    // still try to parse for error body
  }
  return res;
}

export async function health(): Promise<boolean> {
  try {
    const res = await fetch(`${BASE}/health`, { cache: "no-store" });
    return res.ok;
  } catch {
    return false;
  }
}

export async function listA(): Promise<RecordA[]> {
  const res = await req("/transactions", { cache: "no-store" });
  const body = await res.json();
  return body.data as RecordA[];
}

export async function registerA(
  nama: string,
  alamat_wallet: string,
  jumlah: number,
  nik?: string
): Promise<RecordA> {
  const res = await req("/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nama, alamat_wallet, jumlah, nik }),
  });
  const body = await res.json();
  return body.data as RecordA;
}

export async function manipulateA(
  id: number,
  alamat_wallet_baru: string,
  jumlah_baru: number
): Promise<ManipulateResult> {
  const res = await req(`/manipulate/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ alamat_wallet_baru, jumlah_baru }),
  });
  return (await res.json()) as ManipulateResult;
}

export async function resetA(): Promise<void> {
  await req("/reset", { method: "POST" });
}

export const SYSTEM_A_URL = BASE;
