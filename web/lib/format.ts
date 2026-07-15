// Small display helpers shared by the dashboard cards.

/** Format an aid amount as Indonesian Rupiah, e.g. 1000000 -> "Rp 1.000.000". */
export function rupiah(n: number | bigint): string {
  const v = typeof n === "bigint" ? Number(n) : n;
  return "Rp " + v.toLocaleString("id-ID");
}

/** Shorten a wallet address for display, e.g. 0x1234…abcd. */
export function shortWallet(addr: string): string {
  if (!addr) return "";
  if (addr.length <= 14) return addr;
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

/** A random-looking 40-hex Ethereum-style address for System A mock recipients. */
export function randomAddress(): string {
  let s = "0x";
  const hex = "0123456789abcdef";
  for (let i = 0; i < 40; i++) s += hex[Math.floor(Math.random() * 16)];
  return s;
}
