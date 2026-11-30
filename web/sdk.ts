import { TypedDataEncoder } from "ethers";
export const CHAIN = 5042002;
export const RPC = "https://rpc.testnet.arc.io";
const common = ["nonce", "deadline", "keyEpoch"].map((name) => ({
  name,
  type: "uint256",
}));
export function typed(account: string, action: string) {
  const fields =
    action === "CancelWithdrawal"
      ? [{ name: "requestId", type: "bytes32" }]
      : [
          { name: "recipient", type: "address" },
          { name: "amount", type: "uint256" },
        ];
  if (!["Transfer", "QueueWithdrawal", "CancelWithdrawal"].includes(action))
    throw Error("Unknown action");
  return {
    domain: {
      name: "ArcPQSafe",
      version: "1",
      chainId: CHAIN,
      verifyingContract: account,
    },
    types: { [action]: [...fields, ...common] },
  };
}
export function digest(
  account: string,
  action: string,
  value: Record<string, string | number | bigint>,
) {
  const { domain, types } = typed(account, action);
  return TypedDataEncoder.hash(domain, types, value);
}
