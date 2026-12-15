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
let proc, gas, recipient, rescuer;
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
  // Holds the separate keys behind a Vault's recovery address.
  rescuer = await provider.getSigner(2);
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
  const value = {
    ...extra,
    ...(action === "Evacuate" ? {} : { nonce: await c.nonce() }),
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
  const c = await deploy("PQVault", owner.address, key, 3600, rescuer.address);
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
  const r = await (
    await factory.create(owner.address, key, true, 3600, recipient)
  ).wait();
  const created = factory.interface.parseLog(r.logs.at(-1));
  assert.equal(created.args.ecdsaSigner, owner.address);
  assert.equal(created.args.delay, 3600n);
  await assert.rejects(
    factory.create.staticCall(owner.address, key, true, 60, recipient),
  );
  for (const delay of [3600, 7200, 3 * 86400, 30 * 86400])
    await factory.create.staticCall(owner.address, key, true, delay, recipient);
  for (const args of [
    [ZeroAddress, key, false, 0, ZeroAddress],
    [owner.address, key, true, 0, recipient], // a Vault always has a delay
    [owner.address, key, true, 3599, recipient], // 1 hour to 30 days
    [owner.address, key, true, 30 * 86400 + 1, recipient],
    [owner.address, key, true, 3600, ZeroAddress], // a Vault needs recovery
    [owner.address, key, true, 3600, owner.address], // recovery needs other keys
    [owner.address, key, false, 0, recipient],
  ])
    await assert.rejects(factory.create.staticCall(...args));
  const account = await deploy(
    "PQVault",
    owner.address,
    key,
    3600,
    rescuer.address,
  );
  await fund(account);
  // A receiver with no payable fallback rejects native payment.
  const p = await intent(account, "QueueWithdrawal", {
    recipient: factory.target,
    amount: 1n,
  });
  await (await account.queueWithdrawal(p.value, p.ec, signature)).wait();
  await provider.send("evm_increaseTime", [3600]);
  await provider.send("evm_mine", []);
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

const mineAfter = async (seconds) => {
  await provider.send("evm_increaseTime", [seconds]);
  await provider.send("evm_mine", []);
};
const evacuateArgs = ({ value, ec }) =>
  [
    value.recoveryAddress,
    value.keyEpoch,
    value.deadline,
    ec,
    signature,
  ] as const;
const changeArgs = ({ value, ec }) =>
  [
    value.recoveryAddress,
    value.nonce,
    value.keyEpoch,
    value.deadline,
    ec,
    signature,
  ] as const;

test("evacuation is immediate, fixed to the recovery address and survives nonce races", async () => {
  const c = await deploy("PQVault", owner.address, key, 86400, recipient);
  await fund(c);
  const other = Wallet.createRandom().address;
  const wrong = await intent(c, "Evacuate", { recoveryAddress: other });
  await assert.rejects(c.evacuate.staticCall(...evacuateArgs(wrong)));
  // Someone else with the keys queues a theft and burns nonces.
  const theft = await intent(c, "QueueWithdrawal", {
    recipient: other,
    amount: 1000n,
  });
  const e = await intent(c, "Evacuate", { recoveryAddress: recipient });
  const evacuationVerifier = await provider.getCode(pqAddress);
  await intent(c, "QueueWithdrawal", { recipient: other, amount: 1000n });
  await (await c.queueWithdrawal(theft.value, theft.ec, signature)).wait();
  assert.equal(await c.nonce(), 1n);
  await provider.send("anvil_setCode", [pqAddress, evacuationVerifier]);
  const [to, epoch, deadline, ec] = evacuateArgs(e);
  await assert.rejects(c.evacuate.staticCall(to, epoch, deadline, ec, "0x"));
  await assert.rejects(
    c.evacuate.staticCall(to, epoch, deadline, "0x", signature),
  );
  await assert.rejects(
    c.evacuate.staticCall(to, epoch, deadline + 1, ec, signature),
  );
  const before = await provider.getBalance(recipient);
  await (await c.evacuate(...evacuateArgs(e))).wait();
  assert.equal(await provider.getBalance(recipient), before + 1000n);
  assert.equal(await provider.getBalance(c.target), 0n);
  // The same approval cannot sweep a later deposit.
  await fund(c);
  await assert.rejects(c.evacuate.staticCall(...evacuateArgs(e)));
  await mineAfter(3000);
  await assert.rejects(c.evacuate.staticCall(...evacuateArgs(e)));
});
test("recovery changes wait for the delay and can be cancelled", async () => {
  const c = await deploy("PQVault", owner.address, key, 3600, rescuer.address);
  await fund(c);
  const none = await intent(c, "Evacuate", { recoveryAddress: ZeroAddress });
  await assert.rejects(c.evacuate.staticCall(...evacuateArgs(none)));
  for (const bad of [ZeroAddress, owner.address, await c.getAddress()]) {
    const p = await intent(c, "ChangeRecovery", { recoveryAddress: bad });
    await assert.rejects(c.changeRecovery.staticCall(...changeArgs(p)));
  }
  const change = async (recoveryAddress) => {
    const p = await intent(c, "ChangeRecovery", { recoveryAddress });
    await (await c.changeRecovery(...changeArgs(p))).wait();
  };
  await change(recipient);
  assert.equal(await c.recoveryAddress(), rescuer.address);
  await assert.rejects(c.applyRecovery.staticCall());
  await mineAfter(3600);
  await (await c.applyRecovery()).wait();
  assert.equal(await c.recoveryAddress(), recipient);
  await assert.rejects(c.applyRecovery.staticCall());
  // A hostile change leaves the current address usable until it applies.
  const thief = Wallet.createRandom().address;
  await change(thief);
  const hijack = await intent(c, "Evacuate", { recoveryAddress: thief });
  await assert.rejects(c.evacuate.staticCall(...evacuateArgs(hijack)));
  await change(recipient);
  assert.equal(await c.pendingRecovery(), ZeroAddress);
  await mineAfter(3600);
  await assert.rejects(c.applyRecovery.staticCall());
  const e = await intent(c, "Evacuate", { recoveryAddress: recipient });
  await (await c.evacuate(...evacuateArgs(e))).wait();
  assert.equal(await provider.getBalance(c.target), 0n);
});

test("the recovery address can stop pending actions and evacuate, but not pay others", async () => {
  const c = await deploy("PQVault", owner.address, key, 3600, rescuer.address);
  await fund(c);
  const asRescuer = c.connect(rescuer) as typeof c;
  const thief = Wallet.createRandom().address;
  // Nobody else can use the recovery functions.
  for (const fn of ["recoveryEvacuate", "recoveryCancelChange"])
    await assert.rejects(c[fn].staticCall());
  const q = await intent(c, "QueueWithdrawal", {
    recipient: thief,
    amount: 1000n,
  });
  const r = await (await c.queueWithdrawal(q.value, q.ec, signature)).wait();
  const id = c.interface.parseLog(r.logs.at(-1)).args.requestId;
  await assert.rejects(c.recoveryCancelWithdrawal.staticCall(id));
  // Waiting requests are listed on chain, however old they are.
  const q2 = await intent(c, "QueueWithdrawal", { recipient, amount: 1n });
  const r2 = await (await c.queueWithdrawal(q2.value, q2.ec, signature)).wait();
  const id2 = c.interface.parseLog(r2.logs.at(-1)).args.requestId;
  assert.deepEqual([...(await c.pendingRequests())[0]], [id, id2]);
  await (await asRescuer.recoveryCancelWithdrawal(id)).wait();
  const [ids, list] = await c.pendingRequests();
  assert.deepEqual([...ids], [id2]);
  assert.equal(list[0].amount, 1n);
  await (await asRescuer.recoveryCancelWithdrawal(id2)).wait();
  assert.equal((await c.pendingRequests())[0].length, 0);
  await mineAfter(3600);
  await assert.rejects(c.executeWithdrawal.staticCall(id));
  // A hostile recovery change is stopped by the current recovery address.
  const p = await intent(c, "ChangeRecovery", { recoveryAddress: thief });
  await (await c.changeRecovery(...changeArgs(p))).wait();
  await (await asRescuer.recoveryCancelChange()).wait();
  assert.equal(await c.pendingRecovery(), ZeroAddress);
  await assert.rejects(asRescuer.recoveryCancelChange.staticCall());
  // A hostile trusted address is removed before it becomes usable.
  const t = await intent(c, "AddTrusted", { trusted: thief });
  await (await c.addTrusted(...trustedArgs(t))).wait();
  await (await asRescuer.recoveryRemoveTrusted(thief)).wait();
  assert.equal(await c.trustedAfter(thief), 0n);
  const before = await provider.getBalance(rescuer.address);
  const e = await (await asRescuer.recoveryEvacuate()).wait();
  assert.equal(
    await provider.getBalance(rescuer.address),
    before + 1000n - e.fee,
  );
  await assert.rejects(asRescuer.recoveryEvacuate.staticCall());
});
const trustedArgs = ({ value, ec }) =>
  [
    value.trusted,
    value.nonce,
    value.keyEpoch,
    value.deadline,
    ec,
    signature,
  ] as const;
test("trusted addresses wait once, then receive without the delay", async () => {
  const c = await deploy("PQVault", owner.address, key, 3600, rescuer.address);
  await fund(c);
  const pay = async () => {
    const p = await intent(c, "TrustedTransfer", payment());
    return c.transferTrusted.staticCall(p.value, p.ec, signature);
  };
  await assert.rejects(pay()); // not listed
  for (const bad of [ZeroAddress, await c.getAddress()]) {
    const t = await intent(c, "AddTrusted", { trusted: bad });
    await assert.rejects(c.addTrusted.staticCall(...trustedArgs(t)));
  }
  const add = async (a) => {
    const t = await intent(c, "AddTrusted", { trusted: a });
    await (await c.addTrusted(...trustedArgs(t))).wait();
  };
  await add(recipient);
  const dup = await intent(c, "AddTrusted", { trusted: recipient });
  await assert.rejects(c.addTrusted.staticCall(...trustedArgs(dup)));
  await assert.rejects(pay()); // still waiting
  await mineAfter(3600);
  const p = await intent(c, "TrustedTransfer", payment());
  // A Vault withdrawal signature cannot be replayed as a trusted payment.
  const queued = await intent(c, "QueueWithdrawal", payment());
  await assert.rejects(
    c.transferTrusted.staticCall(queued.value, queued.ec, signature),
  );
  await provider.send("anvil_setCode", [
    pqAddress,
    "0x366000600037366000207f" +
      keccak256(
        pqAbi.encodeFunctionData("verifySlhDsaSha2128s", [
          key,
          p.hash,
          signature,
        ]),
      ).slice(2) +
      "1460005260206000f3",
  ]);
  const before = await provider.getBalance(recipient);
  await (await c.transferTrusted(p.value, p.ec, signature)).wait();
  assert.equal(await provider.getBalance(recipient), before + 10n);
  // The list is readable and capped.
  for (let i = 0; i < 9; i++) await add(Wallet.createRandom().address);
  const [list, times] = await c.trustedList();
  assert.equal(list.length, 10);
  assert.equal(times.length, 10);
  const extra = await intent(c, "AddTrusted", {
    trusted: Wallet.createRandom().address,
  });
  await assert.rejects(c.addTrusted.staticCall(...trustedArgs(extra)));
  // The owner removes one at once.
  const rm = await intent(c, "RemoveTrusted", { trusted: recipient });
  await (await c.removeTrusted(...trustedArgs(rm))).wait();
  assert.equal(await c.trustedAfter(recipient), 0n);
  assert.equal((await c.trustedList())[0].length, 9);
  await assert.rejects(pay());
});
