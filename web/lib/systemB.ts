// Client for System B — the DanaBantuan smart contract.
//
// Supports two connection modes so the live demo can never be blocked by a wallet popup:
//   * "metamask" — real MetaMask signing (the authentic story; required for Sepolia)
//   * "dev"      — a built-in Hardhat test account talking straight to the local node
//                  (zero setup, works offline, ideal as a stage fallback)

import { ethers } from "ethers";

export interface Deployment {
  network: string;
  chainId: number;
  address: string;
  admin: string;
  deployTxHash: string | null;
  deployBlock?: number;
  tokenName?: string;
  tokenSymbol?: string;
  tokenDecimals?: number;
  deployedAt: string;
  abi: ethers.InterfaceAbi;
}

export interface RecipientB {
  nik: string;
  name: string;
  wallet: string;
  amount: bigint;
  status: number; // 1 Registered, 2 Verified, 3 Disbursed
  registeredAt: bigint;
  verifiedAt: bigint;
  disbursedAt: bigint;
  exists: boolean;
}

export const STATUS_LABEL: Record<number, string> = {
  0: "None",
  1: "Registered",
  2: "Verified",
  3: "Disbursed",
};

export type ConnMode = "metamask" | "dev";

// Well-known Hardhat local dev accounts. PUBLIC test keys — valid ONLY on a local chain,
// never on a real network. Account #0 is the deployer/admin, #1 is a stand-in "attacker".
const LOCAL_ADMIN_PK = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
const LOCAL_ATTACKER_PK = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d";
const LOCAL_RPC = "http://127.0.0.1:8545";

export async function getDeployment(): Promise<Deployment> {
  const res = await fetch("/deployment.json", { cache: "no-store" });
  if (!res.ok) throw new Error("No deployment.json found. Deploy System B first.");
  return (await res.json()) as Deployment;
}

function isLocal(dep: Deployment) {
  return dep.chainId === 31337;
}

/** A read-only provider suitable for the deployed network. */
function readProvider(dep: Deployment): ethers.Provider {
  if (isLocal(dep)) return new ethers.JsonRpcProvider(LOCAL_RPC);
  const eth = (globalThis as any).ethereum;
  if (eth) return new ethers.BrowserProvider(eth);
  throw new Error("MetaMask required to read this network.");
}

/** Read-only contract (free calls: list, counts). */
export function readContract(dep: Deployment): ethers.Contract {
  return new ethers.Contract(dep.address, dep.abi, readProvider(dep));
}

export interface Connection {
  mode: ConnMode;
  address: string;
  isAdmin: boolean;
  contract: ethers.Contract; // connected with the signer (admin)
  attackerContract: ethers.Contract | null; // only in dev mode
}

/** Establish a writable connection in the chosen mode. */
export async function connect(dep: Deployment, mode: ConnMode): Promise<Connection> {
  if (mode === "dev") {
    if (!isLocal(dep)) throw new Error("Dev-wallet mode is only available on the local chain.");
    const provider = new ethers.JsonRpcProvider(LOCAL_RPC);
    const admin = new ethers.Wallet(LOCAL_ADMIN_PK, provider);
    const attacker = new ethers.Wallet(LOCAL_ATTACKER_PK, provider);
    // Wrap the admin in a NonceManager so rapid successive writes (e.g. "Seed 5")
    // get strictly-increasing nonces instead of racing on a stale pending-nonce.
    const managedAdmin = new ethers.NonceManager(admin);
    return {
      mode,
      address: admin.address,
      isAdmin: admin.address.toLowerCase() === dep.admin.toLowerCase(),
      contract: new ethers.Contract(dep.address, dep.abi, managedAdmin),
      attackerContract: new ethers.Contract(dep.address, dep.abi, attacker),
    };
  }

  // MetaMask
  const eth = (globalThis as any).ethereum;
  if (!eth) throw new Error("MetaMask not detected. Install it, or use Dev-Wallet mode.");
  await eth.request({ method: "eth_requestAccounts" });
  const provider = new ethers.BrowserProvider(eth);
  const signer = await provider.getSigner();
  const address = await signer.getAddress();
  return {
    mode,
    address,
    isAdmin: address.toLowerCase() === dep.admin.toLowerCase(),
    contract: new ethers.Contract(dep.address, dep.abi, signer),
    attackerContract: null,
  };
}

// ---- Actions ----

export async function getAllRecipients(dep: Deployment): Promise<RecipientB[]> {
  const c = readContract(dep);
  const list = await c.getAllRecipients();
  return list.map((r: any) => ({
    nik: r.nik,
    name: r.name,
    wallet: r.wallet,
    amount: r.amount,
    status: Number(r.status),
    registeredAt: r.registeredAt,
    verifiedAt: r.verifiedAt,
    disbursedAt: r.disbursedAt,
    exists: r.exists,
  }));
}

export interface TxResult {
  hash: string;
  gasUsed: string;
  feeEth: string;
  blockNumber: number;
}

async function summarize(tx: ethers.ContractTransactionResponse): Promise<TxResult> {
  const receipt = await tx.wait();
  const fee = receipt ? receipt.gasUsed * (receipt.gasPrice ?? 0n) : 0n;
  return {
    hash: tx.hash,
    gasUsed: receipt ? receipt.gasUsed.toString() : "0",
    feeEth: ethers.formatEther(fee),
    blockNumber: receipt ? receipt.blockNumber : 0,
  };
}

export async function registerRecipient(
  conn: Connection,
  nik: string,
  name: string,
  wallet: string,
  amount: bigint
): Promise<TxResult> {
  const tx = await conn.contract.registerRecipient(nik, name, wallet, amount);
  return summarize(tx);
}

export async function verifyRecipient(conn: Connection, wallet: string): Promise<TxResult> {
  const tx = await conn.contract.verifyRecipient(wallet);
  return summarize(tx);
}

export async function disburse(conn: Connection, wallet: string): Promise<TxResult> {
  const tx = await conn.contract.disburseFunds(wallet);
  return summarize(tx);
}

function extractReason(err: any): string {
  return (
    err?.reason ||
    err?.revert?.args?.[0] ||
    err?.shortMessage ||
    err?.info?.error?.message ||
    "Transaction reverted"
  );
}

/**
 * Attempt to tamper — DESIGNED to fail, proving System B's immutability.
 *
 * We do two things:
 *   1. A static call to capture the exact revert reason (no gas, no tx).
 *   2. Actually BROADCAST the failing transaction (with an explicit gasLimit so it isn't
 *      pre-empted by gas estimation) so the blocked attempt is permanently recorded
 *      on-chain as a FAILED transaction — a real, clickable trace on Etherscan.
 *
 * `asAttacker` uses the non-admin wallet (dev mode only) to demonstrate onlyAdmin;
 * otherwise the admin attempts to overwrite an existing record (immutability).
 */
function isCleanReason(r: string): boolean {
  return !!r && !/coalesce|CALL_EXCEPTION|missing revert|could not|unknown/i.test(r);
}

export async function attemptTamper(
  conn: Connection,
  targetWallet: string,
  asAttacker: boolean
): Promise<{ reverted: boolean; reason: string; hash: string | null }> {
  const c = asAttacker && conn.attackerContract ? conn.attackerContract : conn.contract;

  // A sensible default reason in case the node's error payload can't be decoded cleanly.
  let reason = asAttacker
    ? "onlyAdmin — only the admin wallet is allowed to write"
    : "record is immutable — an existing recipient cannot be overwritten";

  // 1. Try to capture the exact revert reason without sending anything.
  try {
    await c.registerRecipient.staticCall("0000", "Tampered", targetWallet, 1n);
    // If it somehow does NOT revert, fall through and let the broadcast reveal it.
  } catch (err: any) {
    const r = extractReason(err);
    if (isCleanReason(r)) reason = r;
  }

  // 2. Broadcast the failing tx to leave a permanent on-chain trace.
  try {
    const tx = await c.registerRecipient("0000", "Tampered", targetWallet, 1n, { gasLimit: 200000n });
    try {
      await tx.wait();
      return { reverted: false, reason: "", hash: tx.hash }; // should be impossible
    } catch {
      return { reverted: true, reason, hash: tx.hash }; // mined as a FAILED transaction
    }
  } catch (sendErr: any) {
    // Broadcast didn't yield a hash (e.g. node threw at send, or wallet cancelled).
    // Keep the clean staticCall reason rather than a raw ethers error string.
    const r = extractReason(sendErr);
    return { reverted: true, reason: isCleanReason(r) ? r : reason, hash: null };
  }
}

// ---- Audit log: the permanent, on-chain trail of every successful action ----

export interface AuditEntry {
  kind: "register" | "verify" | "disburse" | "mint" | "transfer";
  fn: string; // the contract function / event that produced this entry
  description: string;
  actor: string; // who caused it
  wallet: string; // subject recipient/holder
  amount?: string; // human-readable amount
  txHash: string;
  block: number;
  timestamp: number; // unix seconds (0 if unknown)
}

export async function getAuditLog(dep: Deployment): Promise<AuditEntry[]> {
  const c = readContract(dep);
  const provider = readProvider(dep);
  const fromBlock = dep.deployBlock ?? 0;

  const [registered, verified, disbursed, transfers] = await Promise.all([
    c.queryFilter(c.filters.RecipientRegistered(), fromBlock),
    c.queryFilter(c.filters.RecipientVerified(), fromBlock),
    c.queryFilter(c.filters.FundDisbursed(), fromBlock),
    c.queryFilter(c.filters.Transfer(), fromBlock),
  ]);

  const entries: AuditEntry[] = [];

  for (const ev of registered as ethers.EventLog[]) {
    const [wallet, , name, amount, registeredBy, timestamp] = ev.args; // (wallet, nik, name, amount, by, ts)
    entries.push({
      kind: "register",
      fn: "registerRecipient()",
      description: `Registered "${name}" for ${amount.toLocaleString()} aid`,
      actor: registeredBy,
      wallet,
      amount: amount.toString(),
      txHash: ev.transactionHash,
      block: ev.blockNumber,
      timestamp: Number(timestamp),
    });
  }

  for (const ev of verified as ethers.EventLog[]) {
    const [wallet, by, timestamp] = ev.args;
    entries.push({
      kind: "verify",
      fn: "verifyRecipient()",
      description: `Verified eligibility`,
      actor: by,
      wallet,
      txHash: ev.transactionHash,
      block: ev.blockNumber,
      timestamp: Number(timestamp),
    });
  }

  for (const ev of disbursed as ethers.EventLog[]) {
    const [wallet, amount, disbursedBy, timestamp] = ev.args;
    entries.push({
      kind: "disburse",
      fn: "disburseFunds()",
      description: `Disbursed ${amount.toLocaleString()} & minted ${amount.toLocaleString()} DBT`,
      actor: disbursedBy,
      wallet,
      amount: amount.toString(),
      txHash: ev.transactionHash,
      block: ev.blockNumber,
      timestamp: Number(timestamp),
    });
  }

  // Only include user-to-user transfers (mints from 0x0 are already shown via register).
  const blockCache = new Map<number, number>();
  for (const ev of transfers as ethers.EventLog[]) {
    const [from, to, value] = ev.args;
    if (from === ethers.ZeroAddress) continue; // mint — represented by the register entry
    let ts = blockCache.get(ev.blockNumber) ?? 0;
    if (!ts) {
      const blk = await provider.getBlock(ev.blockNumber);
      ts = blk?.timestamp ?? 0;
      blockCache.set(ev.blockNumber, ts);
    }
    entries.push({
      kind: "transfer",
      fn: "transfer() [ERC-20]",
      description: `Transferred ${(value / 10n ** 18n).toLocaleString()} DBT`,
      actor: from,
      wallet: to,
      amount: (value / 10n ** 18n).toString(),
      txHash: ev.transactionHash,
      block: ev.blockNumber,
      timestamp: ts,
    });
  }

  // Newest first.
  return entries.sort((a, b) => b.block - a.block || b.timestamp - a.timestamp);
}

export function explorerUrl(dep: Deployment, hash: string): string | null {
  if (dep.chainId === 11155111) return `https://sepolia.etherscan.io/tx/${hash}`;
  if (dep.chainId === 1) return `https://etherscan.io/tx/${hash}`;
  return null; // local chain has no public explorer
}

export function isLocalChain(dep: Deployment) {
  return isLocal(dep);
}
