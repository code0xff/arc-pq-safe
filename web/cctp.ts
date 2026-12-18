/* Deposits from other test networks through Circle CCTP V2.
   USDC is burned on the source chain with the smart account as the
   recipient, Circle signs an attestation, and the fee key submits it on Arc,
   which mints the USDC straight into the account. */
import { connectChain } from "./injected.ts";
import {
  Contract,
  JsonRpcProvider,
  zeroPadValue,
  ZeroHash,
  type Signer,
} from "ethers";

export const IRIS = "https://iris-api-sandbox.circle.com";
export const ARC_DOMAIN = 26;
// CCTP V2 uses the same addresses on every testnet, Arc included.
const TOKEN_MESSENGER = "0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA";
const MESSAGE_TRANSMITTER = "0xE737e5cEBEEBa77EFE34D4aa090756590b1CE275";
// Fast transfer: Circle attests after soft finality, for a small fee.
const FAST = 1000;

export type Source = {
  id: string;
  name: string;
  chainId: number;
  domain: number;
  usdc: string;
  rpc: string;
  explorer: string;
  native: string;
};
export const SOURCES: Source[] = [
  {
    id: "base",
    name: "Base Sepolia",
    chainId: 84532,
    domain: 6,
    usdc: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
    rpc: "https://sepolia.base.org",
    explorer: "https://sepolia.basescan.org",
    native: "ETH",
  },
  {
    id: "eth",
    name: "Ethereum Sepolia",
    chainId: 11155111,
    domain: 0,
    usdc: "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238",
    rpc: "https://ethereum-sepolia-rpc.publicnode.com",
    explorer: "https://sepolia.etherscan.io",
    native: "ETH",
  },
  {
    id: "arb",
    name: "Arbitrum Sepolia",
    chainId: 421614,
    domain: 3,
    usdc: "0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d",
    rpc: "https://sepolia-rollup.arbitrum.io/rpc",
    explorer: "https://sepolia.arbiscan.io",
    native: "ETH",
  },
  {
    id: "op",
    name: "OP Sepolia",
    chainId: 11155420,
    domain: 2,
    usdc: "0x5fd84259d66Cd46123540766Be93DFE6D43130D7",
    rpc: "https://sepolia.optimism.io",
    explorer: "https://sepolia-optimism.etherscan.io",
    native: "ETH",
  },
  {
    id: "avax",
    name: "Avalanche Fuji",
    chainId: 43113,
    domain: 1,
    usdc: "0x5425890298aed601595a70AB815c96711a31Bc65",
    rpc: "https://api.avax-test.network/ext/bc/C/rpc",
    explorer: "https://testnet.snowtrace.io",
    native: "AVAX",
  },
];

/** A burn that has happened but whose USDC has not yet been minted on Arc. */
export type Pending = {
  source: string;
  tx: string;
  amount: string; // 6-decimal units, as a string for JSON
  recipient: string;
  at: number;
};
const KEY = "arq-cctp-pending";
export const loadPending = (): Pending[] => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]");
  } catch {
    return [];
  }
};
export const savePending = (list: Pending[]) =>
  localStorage.setItem(KEY, JSON.stringify(list));
export const dropPending = (tx: string) =>
  savePending(loadPending().filter((p) => p.tx !== tx));

/** Connects the browser wallet and switches it to the source network. */
export const connect = (src: Source) =>
  connectChain({
    chainId: src.chainId,
    name: src.name,
    rpc: src.rpc,
    explorer: src.explorer,
    native: src.native,
  });

export async function usdcBalance(src: Source, s: Signer) {
  const token = new Contract(
    src.usdc,
    ["function balanceOf(address) view returns(uint256)"],
    s,
  );
  return (await token.balanceOf(await s.getAddress())) as bigint;
}

export async function usdcName(src: Source, s: Signer) {
  return (await new Contract(
    src.usdc,
    ["function name() view returns(string)"],
    s,
  ).name()) as string;
}

/** USDC and gas held by `owner` on every source network, read over public RPCs.
 * A network that does not answer gets null. */
export async function balances(owner: string) {
  return Promise.all(
    SOURCES.map(async (src) => {
      const p = new JsonRpcProvider(src.rpc, src.chainId, {
        staticNetwork: true,
      });
      try {
        const token = new Contract(
          src.usdc,
          ["function balanceOf(address) view returns(uint256)"],
          p,
        );
        const [usdc, gas] = await Promise.all([
          token.balanceOf(owner) as Promise<bigint>,
          p.getBalance(owner),
        ]);
        return { src, usdc, gas };
      } catch {
        return { src, usdc: null, gas: null };
      } finally {
        p.destroy();
      }
    }),
  );
}

/** The highest fee Circle may take for a fast transfer, with some margin. */
export async function fastFee(src: Source, amount: bigint) {
  const r = await fetch(
    `${IRIS}/v2/burn/USDC/fees/${src.domain}/${ARC_DOMAIN}`,
  );
  if (!r.ok) throw Error("Could not read the transfer fee");
  const fees: { finalityThreshold: number; minimumFee: number }[] =
    await r.json();
  const bps = fees.find((f) => f.finalityThreshold === FAST)?.minimumFee ?? 1;
  // minimumFee is in basis points; allow 50% for movement while we wait.
  return (amount * BigInt(Math.ceil(bps * 150))) / 1_000_000n + 1n;
}

export async function approveIfNeeded(src: Source, s: Signer, amount: bigint) {
  const token = new Contract(
    src.usdc,
    [
      "function allowance(address,address) view returns(uint256)",
      "function approve(address,uint256) returns(bool)",
    ],
    s,
  );
  const owner = await s.getAddress();
  if ((await token.allowance(owner, TOKEN_MESSENGER)) >= amount) return false;
  const tx = await token.approve(TOKEN_MESSENGER, amount);
  await tx.wait();
  return true;
}

export async function burn(
  src: Source,
  s: Signer,
  amount: bigint,
  maxFee: bigint,
  recipient: string,
) {
  const messenger = new Contract(
    TOKEN_MESSENGER,
    [
      "function depositForBurn(uint256 amount, uint32 destinationDomain, bytes32 mintRecipient, address burnToken, bytes32 destinationCaller, uint256 maxFee, uint32 minFinalityThreshold)",
    ],
    s,
  );
  const tx = await messenger.depositForBurn(
    amount,
    ARC_DOMAIN,
    zeroPadValue(recipient, 32),
    src.usdc,
    ZeroHash, // anyone may finish the transfer on Arc
    maxFee,
    FAST,
  );
  const r = await tx.wait();
  if (r?.status !== 1) throw Error("The transfer failed on " + src.name);
  return tx.hash as string;
}

/** Circle's signed message, or null while it is still being prepared. */
export async function attestation(src: Source, tx: string) {
  const r = await fetch(
    `${IRIS}/v2/messages/${src.domain}?transactionHash=${tx}`,
  );
  if (r.status === 404) return null;
  if (!r.ok) throw Error("Circle is not answering right now");
  const body: {
    messages?: { status: string; message: string; attestation: string }[];
  } = await r.json();
  const m = body.messages?.[0];
  return m?.status === "complete" ? m : null;
}

/** Submits the attestation on Arc; returns false if it was already used. */
export async function mint(arcSigner: Signer, message: string, att: string) {
  const transmitter = new Contract(
    MESSAGE_TRANSMITTER,
    [
      "function receiveMessage(bytes message, bytes attestation) returns(bool)",
      "function usedNonces(bytes32) view returns(uint256)",
    ],
    arcSigner,
  );
  // The nonce sits at bytes 12..44 of a V2 message.
  const nonce = "0x" + message.slice(2 + 24, 2 + 88);
  if ((await transmitter.usedNonces(nonce)) !== 0n) return false;
  const tx = await transmitter.receiveMessage(message, att);
  const r = await tx.wait();
  if (r?.status !== 1) throw Error("Arc refused the transfer");
  return true;
}
