import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import {
  JsonRpcProvider,
  Wallet,
  ContractFactory,
  hexlify,
  randomBytes,
  ZeroAddress,
  keccak256,
  Interface,
  TypedDataEncoder,
} from "ethers";
import { typed, digest } from "../web/sdk.ts";
const endpoint = "http://127.0.0.1:19547";
const provider = new JsonRpcProvider(endpoint, 5042002, {
  staticNetwork: true,
  cacheTimeout: -1,
  pollingInterval: 50,
});
const pqAddress = "0x1800000000000000000000000000000000000004";
const pqAbi = new Interface([
  "function verifySlhDsaSha2128s(bytes,bytes,bytes) view returns(bool)",
]);
const owner = Wallet.createRandom(),
  key = hexlify(randomBytes(32)),
  signature = hexlify(randomBytes(7856));
let proc, gas, recipient;
before(async () => {
  proc = spawn(
    process.env.ANVIL || "node_modules/@foundry-rs/anvil-linux-amd64/bin/anvil",
    ["--silent", "--port", "19547", "--chain-id", "5042002"],
    { stdio: "ignore" },
  );
  for (let i = 0; i < 80; i++) {
    try {
      await provider.getBlockNumber();
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  gas = await provider.getSigner(0);
  recipient = await (await provider.getSigner(1)).getAddress();
});
after(() => {
  provider.destroy();
  proc?.kill();
});
async function deploy(name, ...args) {
  const a = JSON.parse(fs.readFileSync("generated/" + name + ".json", "utf8"));
  const c = await new ContractFactory(a.abi, a.bytecode, gas).deploy(...args);
  await c.waitForDeployment();
  return c as import("ethers").Contract;
}
async function fund(c) {
  await (await gas.sendTransaction({ to: c.target, value: 1000n })).wait();
}
async function intent(c, action, extra) {
  const n = await c.nonce();
  const value = {
    ...extra,
    nonce: n,
    keyEpoch: 0,
    deadline: (await provider.getBlock("latest")).timestamp + 2000,
  };
  const { domain, types } = typed(c.target, action);
  const ec = await owner.signTypedData(domain, types, value);
  const hash = digest(c.target, action, value);
  // Unit double accepts only this exact ABI-encoded (key, digest, signature) tuple.
  const expected = keccak256(
    pqAbi.encodeFunctionData("verifySlhDsaSha2128s", [key, hash, signature]),
  );
  await provider.send("anvil_setCode", [
    pqAddress,
    "0x366000600037366000207f" + expected.slice(2) + "1460005260206000f3",
  ]);
  return { value, ec, hash };
}
const payment = () => ({ recipient, amount: 10n });
test("wallet hybrid authorization, domain separation, replay and atomic failures", async () => {
  const c = await deploy("PQWallet", owner.address, key);
  await fund(c);
  const { value, ec } = await intent(c, "Transfer", payment());
  for (const [field, v] of [
    ["recipient", ZeroAddress],
    ["amount", 0],
    ["amount", 11],
    ["keyEpoch", 1],
    ["nonce", 1],
    ["deadline", 0],
  ]) {
    await assert.rejects(
      c.transferNative.staticCall({ ...value, [field]: v }, ec, signature),
    );
  }
  const { domain, types } = typed(await c.getAddress(), "Transfer");
  for (const altered of [
    { ...domain, chainId: 1 },
    { ...domain, verifyingContract: recipient },
  ]) {
    await assert.rejects(
      c.transferNative.staticCall(
        value,
        await owner.signTypedData(altered, types, value),
        signature,
      ),
    );
  }
  await assert.rejects(c.transferNative.staticCall(value, ec, "0x"));
  await assert.rejects(
    c.transferNative.staticCall(value, ec, hexlify(randomBytes(7856))),
  );
  await assert.rejects(c.transferNative.staticCall(value, "0x", signature));
  const before = await provider.getBalance(recipient);
  await (await c.transferNative(value, ec, signature)).wait();
  assert.equal(await c.nonce(), 1n);
  assert.equal(await provider.getBalance(recipient), before + 10n);
  await assert.rejects(c.transferNative.staticCall(value, ec, signature));
  const large = await intent(c, "Transfer", { recipient, amount: 10000 });
  await assert.rejects(
    c.transferNative.staticCall(large.value, large.ec, signature),
  );
  assert.equal(await c.nonce(), 1n);
});
test("vault permissionless execution, delay, expiry and cancellation", async () => {
  const c = await deploy("PQVault", owner.address, key, 3600);
  await fund(c);
  async function queue() {
    const p = await intent(c, "QueueWithdrawal", payment());
    await (await c.queueWithdrawal(p.value, p.ec, signature)).wait();
    return p.hash;
  }
  const id = await queue();
  await assert.rejects(c.executeWithdrawal.staticCall(id));
  await provider.send("evm_increaseTime", [3600]);
  await provider.send("evm_mine", []);
  await (await c.executeWithdrawal(id)).wait();
  await assert.rejects(c.executeWithdrawal.staticCall(id));
  const next = await queue(),
    s = await intent(c, "CancelWithdrawal", { requestId: next });
  await (
    await c.cancelWithdrawal(
      next,
      s.value.nonce,
      0,
      s.value.deadline,
      s.ec,
      signature,
    )
  ).wait();
  assert.equal((await c.requests(next)).amount, 0n);
  const stale = await queue();
  await provider.send("evm_increaseTime", [8 * 86400]);
  await provider.send("evm_mine", []);
  await assert.rejects(c.executeWithdrawal.staticCall(stale));
});
test("adapter rejects absent, reverting and noncanonical precompiles", async () => {
  const adapter = await deploy("ArcSLHDSA7913Verifier");
  for (const code of ["0x", "0x60006000fd", "0x600260005260206000f3"]) {
    await provider.send("anvil_setCode", [pqAddress, code]);
    assert.equal(await adapter.verify(key, key, signature), "0xffffffff");
  }
});

test("rollback on recipient refusal, exact single execution and factory policy", async () => {
  const factory = await deploy("PQAccountFactory");
  const r = await (await factory.create(owner.address, key, true, 3600)).wait();
  const created = factory.interface.parseLog(r.logs.at(-1));
  assert.equal(created.args.ecdsaSigner, owner.address);
  assert.equal(created.args.delay, 3600n);
  await assert.rejects(factory.create.staticCall(owner.address, key, true, 60));
  await assert.rejects(factory.create.staticCall(ZeroAddress, key, false, 0));
  const account = await deploy("PQVault", owner.address, key, 0);
  await fund(account);
  // A receiver with no payable fallback rejects native payment.
  const p = await intent(account, "QueueWithdrawal", {
    recipient: factory.target,
    amount: 1n,
  });
  await (await account.queueWithdrawal(p.value, p.ec, signature)).wait();
  await assert.rejects(account.executeWithdrawal.staticCall(p.hash));
  assert.equal((await account.requests(p.hash)).amount, 1n);
  assert.equal(await provider.getBalance(account.target), 1000n);
});
test("randomized payment values preserve nonce and balances across independent submissions", async () => {
  const c = await deploy("PQWallet", owner.address, key);
  await fund(c);
  const initial = await provider.getBalance(recipient);
  let sent = 0n;
  for (let i = 0; i < 12; i++) {
    const amount = 1n + BigInt(randomBytes(1)[0] % 30);
    const p = await intent(c, "Transfer", { recipient, amount });
    await assert.rejects(
      c.transferNative.staticCall(
        { ...p.value, amount: amount + 1n },
        p.ec,
        signature,
      ),
    );
    await (await c.transferNative(p.value, p.ec, signature)).wait();
    sent += amount;
    assert.equal(await c.nonce(), BigInt(i + 1));
    assert.equal(await provider.getBalance(c.target), 1000n - sent);
    assert.equal(await provider.getBalance(recipient), initial + sent);
  }
});
