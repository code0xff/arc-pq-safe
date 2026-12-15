import { TypedDataEncoder } from "ethers";
export const CHAIN = 5042002;
export const RPC = "https://rpc.testnet.arc.io";
type Field = { name: string; type: string };
const uints = (...names: string[]): Field[] =>
  names.map((name) => ({ name, type: "uint256" }));
const common = uints("nonce", "deadline", "keyEpoch");
const recovery = { name: "recoveryAddress", type: "address" };
const payment = [{ name: "recipient", type: "address" }, ...uints("amount")];
const ACTIONS = {
  Transfer: [...payment, ...common],
  QueueWithdrawal: [...payment, ...common],
  CancelWithdrawal: [{ name: "requestId", type: "bytes32" }, ...common],
  ChangeRecovery: [recovery, ...common],
  TrustedTransfer: [...payment, ...common],
  AddTrusted: [{ name: "trusted", type: "address" }, ...common],
  RemoveTrusted: [{ name: "trusted", type: "address" }, ...common],
  // No sequential nonce: a stolen key must not be able to block an evacuation.
  Evacuate: [recovery, ...uints("deadline", "keyEpoch")],
};
export type Action = keyof typeof ACTIONS;
export function typed(account: string, action: string) {
  if (!Object.hasOwn(ACTIONS, action)) throw Error("Unknown action");
  return {
    domain: {
      name: "ArcPQSafe",
      version: "1",
      chainId: CHAIN,
      verifyingContract: account,
    },
    types: { [action]: ACTIONS[action as Action] },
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
