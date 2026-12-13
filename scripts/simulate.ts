import fs from "node:fs";
import solc from "solc";
import { execFileSync } from "node:child_process";
import { slh_dsa_sha2_128s as pq } from "@noble/post-quantum/slh-dsa.js";
import {
  Wallet,
  ContractFactory,
  getCreateAddress,
  AbiCoder,
  getBytes,
  hexlify,
  parseEther,
  toBeHex,
} from "ethers";
import { typed, digest, CHAIN, RPC } from "../web/sdk.ts";
function call(method, params) {
  const input = JSON.stringify({ jsonrpc: "2.0", id: 1, method, params });
  const res = JSON.parse(
    execFileSync(
      "curl",
      [
        "-fsS",
        "--max-time",
        "45",
        "--retry",
        "2",
        "-H",
        "Content-Type: application/json",
        "--data-binary",
        "@-",
        RPC,
      ],
      { input, encoding: "utf8" },
    ),
  );
  if (res.error) throw Error(JSON.stringify(res.error));
  return res.result;
}
if (Number(call("eth_chainId", [])) !== CHAIN) throw Error("Wrong chain");
const block = call("eth_getBlockByNumber", ["latest", false]);
const input = {
  language: "Solidity",
  sources: Object.fromEntries(
    ["Simulation.sol", "Accounts.sol"].map((n) => [
      n,
      { content: fs.readFileSync("contracts/" + n, "utf8") },
    ]),
  ),
  settings: {
    optimizer: { enabled: true, runs: 200 },
    evmVersion: "paris",
    outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } },
  },
};
const out = JSON.parse(
  solc.compile(JSON.stringify(input), {
    import: (n) => ({ contents: fs.readFileSync("node_modules/" + n, "utf8") }),
  }),
);
const a = out.contracts["Simulation.sol"].Simulation,
  f = new ContractFactory(a.abi, a.evm.bytecode.object);
const sender = Wallet.createRandom(),
  owner = Wallet.createRandom(),
  recipient = Wallet.createRandom().address;
const harness = getCreateAddress({ from: sender.address, nonce: 0 }),
  account = getCreateAddress({ from: harness, nonce: 1 });
const report = {
  kind: "eth_call with temporary sender balance override",
  chainId: CHAIN,
  block: block.number,
  blockHash: block.hash,
  results: [],
};
for (const vault of [false, true]) {
  const { publicKey, secretKey } = pq.keygen(),
    action = vault ? "Evacuate" : "Transfer";
  const v = {
    recipient,
    amount: parseEther("0.000001"),
    nonce: 0,
    keyEpoch: 0,
    deadline: Number(block.timestamp) + 3600,
  };
  const intent: Record<string, string | number | bigint> = vault
    ? { recoveryAddress: recipient, deadline: v.deadline, keyEpoch: 0 }
    : v;
  const { domain, types } = typed(account, action),
    ec = await owner.signTypedData(domain, types, intent),
    sig = pq.sign(getBytes(digest(account, action, intent)), secretKey);
  secretKey.fill(0);
  const { data } = await f.getDeployTransaction(
    vault,
    owner.address,
    publicKey,
    v,
    ec,
    sig,
  );
  const raw = call("eth_call", [
    { from: sender.address, value: toBeHex(v.amount), data },
    block.number,
    { [sender.address]: { balance: toBeHex(parseEther("100")), nonce: "0x0" } },
  ]);
  const [addr, received, nonce] = AbiCoder.defaultAbiCoder().decode(
    ["address", "uint256", "uint256"],
    raw,
  );
  if (addr !== account || received !== v.amount || nonce !== (vault ? 0n : 1n))
    throw Error("Simulation mismatch");
  report.results.push({
    action,
    recipientDelta: String(received),
    nonce: String(nonce),
    raw,
  });
  console.log(action, raw);
}
fs.writeFileSync("simulation-result.json", JSON.stringify(report, null, 2));
