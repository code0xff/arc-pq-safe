/* Gasless CCTP: the holder signs an EIP-3009 ReceiveWithAuthorization to the
   CCTPRelay contract, and a relayer submits it. The nonce binds the Arc
   recipient, the relayer's fee and the CCTP fee limit (see contracts/Relay.sol). */
import {
  AbiCoder,
  Signature,
  ZeroHash,
  getCreate2Address,
  keccak256,
  zeroPadValue,
  type Signer,
} from "ethers";
import artifact from "../generated/CCTPRelay.json";

export const RELAY_ABI = artifact.abi;
/** Deployed with the standard CREATE2 factory and a zero salt, so the address
 * is the same on every network. */
export const CREATE2_FACTORY = "0x4e59b44847b379578588920cA78FbF26c0B4956C";
export const RELAY_ADDRESS = getCreate2Address(
  CREATE2_FACTORY,
  ZeroHash,
  keccak256(artifact.bytecode),
);
/** Flat relayer fee per network, in USDC units (6 decimals): 0.05 USDC. */
export const RELAY_FEE = 50_000n;
/** The relayer service (relay/worker.ts). */
export const RELAYER_URL =
  import.meta.env?.VITE_RELAYER_URL ?? "https://arq-relay.workers.dev";

export type Order = {
  usdc: string;
  from: string;
  value: bigint;
  validBefore: bigint;
  recipient: string; // bytes32
  relayFee: bigint;
  maxFee: bigint;
  salt: string;
  v: number;
  r: string;
  s: string;
};

export const relayNonce = (
  recipient: string,
  relayFee: bigint,
  maxFee: bigint,
  salt: string,
) =>
  keccak256(
    AbiCoder.defaultAbiCoder().encode(
      ["bytes32", "uint256", "uint256", "bytes32"],
      [recipient, relayFee, maxFee, salt],
    ),
  );

export async function relayOrder(p: {
  signer: Signer;
  chainId: number;
  usdc: string;
  usdcName: string;
  relay: string;
  value: bigint;
  recipient: string; // address
  relayFee: bigint;
  maxFee: bigint;
  salt: string;
  validBefore: bigint;
}): Promise<Order> {
  const from = await p.signer.getAddress();
  const recipient = zeroPadValue(p.recipient, 32);
  const nonce = relayNonce(recipient, p.relayFee, p.maxFee, p.salt);
  const sig = Signature.from(
    await p.signer.signTypedData(
      {
        name: p.usdcName,
        version: "2",
        chainId: p.chainId,
        verifyingContract: p.usdc,
      },
      {
        ReceiveWithAuthorization: [
          { name: "from", type: "address" },
          { name: "to", type: "address" },
          { name: "value", type: "uint256" },
          { name: "validAfter", type: "uint256" },
          { name: "validBefore", type: "uint256" },
          { name: "nonce", type: "bytes32" },
        ],
      },
      {
        from,
        to: p.relay,
        value: p.value,
        validAfter: 0,
        validBefore: p.validBefore,
        nonce,
      },
    ),
  );
  return {
    usdc: p.usdc,
    from,
    value: p.value,
    validBefore: p.validBefore,
    recipient,
    relayFee: p.relayFee,
    maxFee: p.maxFee,
    salt: p.salt,
    v: sig.v,
    r: sig.r,
    s: sig.s,
  };
}

/** Order fields as JSON (bigints as strings) for the relayer. */
export const orderJson = (o: Order) =>
  JSON.stringify(o, (_, v) => (typeof v === "bigint" ? v.toString() : v));
