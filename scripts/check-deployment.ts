// Re-check mined receipts and account state without access to any signing key.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { Contract, getAddress, keccak256 } from "ethers";
import { CurlRpcProvider } from "./rpc.ts";
import { RPC, CHAIN } from "../web/sdk.ts";
const record = JSON.parse(
  readFileSync(process.argv[2] || "deployments/1797144150339.json", "utf8"),
);
const provider = new CurlRpcProvider(process.env.ARC_TESTNET_RPC_URL || RPC);
const artifact = (name) =>
  JSON.parse(readFileSync("generated/" + name + ".json", "utf8"));
try {
  assert.equal(Number((await provider.getNetwork()).chainId), CHAIN);
  for (const name of ["PQAccountFactory", "ArcSLHDSA7913Verifier"]) {
    const addr = record.accounts[name];
    assert.equal(
      keccak256(await provider.getCode(addr)),
      artifact(name).runtimeHash,
    );
  }
  const receipts = new Map();
  // Read in small groups to avoid loading a public endpoint with concurrent calls.
  for (let i = 0; i < record.transactions.length; i += 3) {
    const group = record.transactions.slice(i, i + 3);
    const results = await Promise.all(
      group.map((t) => provider.getTransactionReceipt(t.hash)),
    );
    results.forEach((r, k) => {
      assert.equal(r.status, 1);
      assert.equal(r.blockNumber, group[k].block);
      assert.equal(String(r.fee), group[k].fee);
      receipts.set(group[k].action, r);
    });
  }
  for (const [name, action, event] of [
    ["PQWallet", "Transfer", "NativeTransferred"],
    ["PQVault", "Evacuate", "Evacuated"],
  ]) {
    const addr = getAddress(record.accounts[name]),
      c = new Contract(addr, artifact(name).abi, provider);
    const deposit = receipts.get("Deposit " + name),
      settlement = receipts.get(action);
    assert.equal(
      await provider.getBalance(addr, deposit.blockNumber),
      1000000000000n,
    );
    assert.equal(await provider.getBalance(addr, settlement.blockNumber), 0n);
    assert.equal(
      await c.nonce({ blockTag: settlement.blockNumber }),
      name === "PQVault" ? 2n : 1n,
    );
    const entry = settlement.logs
      .filter((l) => l.address === addr)
      .map((l) => c.interface.parseLog(l))
      .find((e) => e.name === event);
    assert.equal(
      name === "PQVault" ? entry.args.recoveryAddress : entry.args.recipient,
      name === "PQVault" ? record.accounts.PQWallet : record.gasPayer,
    );
    assert.equal(entry.args.amount, 1000000000000n);
    console.log(name, addr, event, settlement.hash);
  }
  console.log(
    receipts.size + " confirmed transaction receipts match the report.",
  );
} finally {
  provider.destroy();
}
