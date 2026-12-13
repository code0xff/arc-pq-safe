import { CurlRpcProvider } from "./rpc.ts";
import { hkdfSync } from "node:crypto";
// Run only with a funded, disposable Arc Testnet gas account.
import {
  Wallet,
  ContractFactory,
  Contract,
  parseEther,
  getBytes,
  hexlify,
  ZeroAddress,
} from "ethers";
import { slh_dsa_sha2_128s as pq } from "@noble/post-quantum/slh-dsa.js";
import fs from "node:fs";
import { typed, digest, RPC, CHAIN } from "../web/sdk.ts";
if (!process.env.DEPLOYER_PRIVATE_KEY)
  throw Error(
    "Set DEPLOYER_PRIVATE_KEY locally to a funded disposable Arc Testnet signer.",
  );
const rpc = new CurlRpcProvider(process.env.ARC_TESTNET_RPC_URL || RPC);
if ((await rpc.getNetwork()).chainId !== BigInt(CHAIN))
  throw Error("Incorrect chain");
const gas = new Wallet(process.env.DEPLOYER_PRIVATE_KEY, rpc);
if ((await rpc.getBalance(gas.address)) === 0n)
  throw Error("Fund " + gas.address + " with testnet USDC");
const report = {
  chainId: CHAIN,
  gasPayer: gas.address,
  transactions: [],
  accounts: {},
};
const path = "deployments/" + Date.now() + ".json";
fs.mkdirSync("deployments", { recursive: true });
async function record(action, tx) {
  const r = await tx.wait();
  if (r.status !== 1) throw Error(action + " reverted");
  report.transactions.push({
    action,
    hash: r.hash,
    block: r.blockNumber,
    gasUsed: String(r.gasUsed),
    fee: String(r.fee),
  });
  fs.writeFileSync(path, JSON.stringify(report, null, 2));
  return r;
}
const artifact = (name) =>
  JSON.parse(fs.readFileSync("generated/" + name + ".json", "utf8"));
async function deploy(name) {
  const a = artifact(name);
  const c = await new ContractFactory(a.abi, a.bytecode, gas).deploy();
  report.accounts[name] = c.target;
  await record("Deploy " + name, c.deploymentTransaction());
  return c;
}
const factory = await deploy("PQAccountFactory");
await deploy("ArcSLHDSA7913Verifier");
const amount = parseEther("0.000001");
for (const name of ["PQWallet", "PQVault"]) {
  const isVault = name === "PQVault";
  // Reproducible only with the disposable gas key and the public factory address.
  // This derivation is specific to the automated test fixture; UI keys are independent.
  const seed = new Uint8Array(
    hkdfSync(
      "sha256",
      getBytes(gas.privateKey),
      getBytes(await factory.getAddress()),
      "ArcPQSafe/live-test/5042002/" + name,
      48,
    ),
  );
  const { publicKey, secretKey } = pq.keygen(seed);
  seed.fill(0);
  const key = hexlify(publicKey),
    owner = gas.address;
  // The Vault evacuates into the Wallet created just before it.
  const recovery = isVault ? report.accounts["PQWallet"] : ZeroAddress;
  const r = await record(
    "Create " + name,
    await factory.getFunction("create")(
      owner,
      key,
      isVault,
      isVault ? 3600 : 0,
      recovery,
    ),
  );
  const event = r.logs
    .map((l) => factory.interface.parseLog(l))
    .find((l) => l?.name === "AccountCreated");
  const addr = event.args.account,
    c = new Contract(addr, artifact(name).abi, gas);
  if ((await c.pqPublicKey()) !== key || (await c.ecdsaSigner()) !== owner)
    throw Error("Key mismatch");
  report.accounts[name] = addr;
  // Complete all signatures before funding. Save the public signed bundles for retry.
  const common = {
    keyEpoch: "0",
    deadline: String((await rpc.getBlock("latest")).timestamp + 86400),
  };
  const payment = { recipient: gas.address, amount: String(amount) };
  const sign = async (action: string, value: Record<string, string>) => {
    const hash = digest(addr, action, value),
      { domain, types } = typed(addr, action);
    const bundle = {
      version: 1,
      chainId: CHAIN,
      account: addr,
      action,
      value,
      digest: hash,
      ec: await gas.signTypedData(domain, types, value),
      pq: hexlify(pq.sign(getBytes(hash), secretKey)),
    };
    fs.writeFileSync(
      path + "." + name + "." + action + ".bundle.json",
      JSON.stringify(bundle),
    );
    return bundle;
  };
  const deposit = async () => {
    await record(
      "Deposit " + name,
      await gas.sendTransaction({ to: addr, value: amount }),
    );
    if ((await rpc.getBalance(addr)) !== amount)
      throw Error("Unexpected deposit balance");
  };
  if (!isVault) {
    const b = await sign("Transfer", { ...payment, nonce: "0", ...common });
    await deposit();
    await record("Transfer", await c.transferNative(b.value, b.ec, b.pq));
  } else {
    // The delay is one hour, so the run cancels a request and then evacuates.
    const q = await sign("QueueWithdrawal", {
      ...payment,
      nonce: "0",
      ...common,
    });
    const x = await sign("CancelWithdrawal", {
      requestId: q.digest,
      nonce: "1",
      ...common,
    });
    const e = await sign("Evacuate", { recoveryAddress: recovery, ...common });
    await deposit();
    await record(
      "QueueWithdrawal",
      await c.queueWithdrawal(q.value, q.ec, q.pq),
    );
    await record(
      "CancelWithdrawal",
      await c.cancelWithdrawal(q.digest, 1, 0, x.value.deadline, x.ec, x.pq),
    );
    await record(
      "Evacuate",
      await c.evacuate(recovery, 0, e.value.deadline, e.ec, e.pq),
    );
    if ((await rpc.getBalance(recovery)) !== amount)
      throw Error("Recovery balance mismatch");
  }
  secretKey.fill(0);
  if (
    (await rpc.getBalance(addr)) !== 0n ||
    (await c.nonce()) !== (isVault ? 2n : 1n)
  )
    throw Error("Settlement mismatch");
}
console.log(path);
rpc.destroy();
