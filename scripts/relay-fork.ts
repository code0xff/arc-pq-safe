// Runs CCTPRelay against real USDC and CCTP V2 on a local fork of Base Sepolia.
// Not part of `npm test` because it needs a public RPC: npx tsx scripts/relay-fork.ts
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import {
  Contract,
  ZeroHash,
  concat,
  JsonRpcProvider,
  Wallet,
  hexlify,
  parseUnits,
  randomBytes,
  zeroPadValue,
} from "ethers";
import {
  CREATE2_FACTORY,
  RELAY_ABI,
  RELAY_ADDRESS,
  RELAY_FEE,
  orderJson,
  relayOrder,
} from "../web/relay.ts";
import worker from "../relay/worker.ts";

const FORK = process.env.FORK_RPC ?? "https://sepolia.base.org";
const USDC = "0x036CbD53842c5426634e7929541eC2318f3dCF7e";
const HOLDER = "0x000000000000000000000000000000000000dEaD";
const port = 19549;
const anvil = spawn(
  process.env.ANVIL ?? "anvil",
  ["--fork-url", FORK, "--port", String(port), "--silent"],
  { stdio: "ignore" },
);
const provider = new JsonRpcProvider(`http://127.0.0.1:${port}`, 84532, {
  staticNetwork: true,
  cacheTimeout: -1,
  pollingInterval: 50,
});
try {
  for (let i = 0; ; i++) {
    try {
      await provider.getBlockNumber();
      break;
    } catch {
      if (i > 100) throw Error("anvil did not start");
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  // anvil's first account doubles as the relayer service key.
  const relayerKey =
    "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
  const relayer = new Wallet(relayerKey, provider);
  // Deploy the way scripts/relay-deploy.ts does, so the address matches.
  const { bytecode } = JSON.parse(
    fs.readFileSync("generated/CCTPRelay.json", "utf8"),
  );
  await (
    await relayer.sendTransaction({
      to: CREATE2_FACTORY,
      data: concat([ZeroHash, bytecode]),
    })
  ).wait();
  assert.notEqual(await provider.getCode(RELAY_ADDRESS), "0x");
  const relay = new Contract(RELAY_ADDRESS, RELAY_ABI, relayer);
  const usdc = new Contract(
    USDC,
    [
      "function balanceOf(address) view returns(uint256)",
      "function transfer(address,uint256) returns(bool)",
      "function name() view returns(string)",
    ],
    provider,
  );

  // A holder with USDC and no gas at all.
  const user = Wallet.createRandom().connect(provider);
  await provider.send("anvil_impersonateAccount", [HOLDER]);
  await provider.send("anvil_setBalance", [HOLDER, "0x56BC75E2D63100000"]);
  const holder = await provider.getSigner(HOLDER);
  await (
    await (usdc.connect(holder) as Contract).transfer(
      user.address,
      parseUnits("5", 6),
    )
  ).wait();
  assert.equal(await provider.getBalance(user.address), 0n);

  const bunker = Wallet.createRandom().address;
  const value = parseUnits("5", 6),
    relayFee = RELAY_FEE,
    maxFee = parseUnits("0.01", 6);
  const order = await relayOrder({
    signer: user,
    chainId: 84532,
    usdc: USDC,
    usdcName: await usdc.name(),
    relay: RELAY_ADDRESS,
    value,
    recipient: bunker,
    relayFee,
    maxFee,
    salt: hexlify(randomBytes(32)),
    validBefore: BigInt(Math.floor(Date.now() / 1000) + 3600),
  });

  // The relayer cannot change the recipient or raise its fee.
  for (const changed of [
    { ...order, recipient: zeroPadValue(Wallet.createRandom().address, 32) },
    { ...order, relayFee: relayFee * 2n },
  ])
    await assert.rejects(relay.relay.staticCall(changed));
  console.log("Changed recipient and fee refused");

  // Submit through the relayer service, as the app does.
  const env = {
    RELAYER_KEY: relayerKey,
    [`RPC_84532`]: `http://127.0.0.1:${port}`,
  };
  const call = (path: string, body?: string) =>
    worker.fetch(
      new Request("https://relay.test" + path, {
        method: body ? "POST" : "GET",
        headers: { origin: "http://localhost:14600" },
        body,
      }),
      env,
    );
  const quote = await (await call("/quote")).json();
  assert.equal(quote.relay, RELAY_ADDRESS);
  assert.ok(
    quote.chains.some((c) => c.chainId === 84532 && c.ready),
    "Base Sepolia fork not ready in quote",
  );
  const low = await call(
    "/relay",
    JSON.stringify({
      chainId: 84532,
      order: JSON.parse(orderJson({ ...order, relayFee: 1n })),
    }),
  );
  assert.equal(low.status, 400);
  const before = await usdc.balanceOf(relayer.address);
  const res = await call(
    "/relay",
    JSON.stringify({ chainId: 84532, order: JSON.parse(orderJson(order)) }),
  );
  const out = await res.json();
  assert.equal(res.status, 200, JSON.stringify(out));
  assert.equal(
    res.headers.get("access-control-allow-origin"),
    "http://localhost:14600",
  );
  const receipt = await provider.getTransactionReceipt(out.tx);
  assert.equal(receipt.status, 1);
  assert.equal(await usdc.balanceOf(user.address), 0n);
  assert.equal((await usdc.balanceOf(relayer.address)) - before, relayFee);
  // TokenMessengerV2 DepositForBurn: mintRecipient is the bunker on domain 26.
  const messenger = new Contract(
    "0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA",
    [
      "event DepositForBurn(address indexed burnToken, uint256 amount, address indexed depositor, bytes32 mintRecipient, uint32 destinationDomain, bytes32 destinationTokenMessenger, bytes32 destinationCaller, uint256 maxFee, uint32 indexed minFinalityThreshold, bytes hookData)",
    ],
    provider,
  );
  const burn = receipt.logs
    .map((l) => {
      try {
        return messenger.interface.parseLog(l);
      } catch {
        return null;
      }
    })
    .find((e) => e?.name === "DepositForBurn");
  assert.ok(burn, "no DepositForBurn event");
  assert.equal(burn.args.amount, value - relayFee);
  assert.equal(burn.args.mintRecipient, zeroPadValue(bunker, 32));
  assert.equal(burn.args.destinationDomain, 26n);
  console.log(
    `Relayed ${burn.args.amount} units to the bunker; gas used ${receipt.gasUsed}`,
  );
  // The same signature cannot be used twice.
  await assert.rejects(relay.relay.staticCall(order));
  console.log("Replay refused");
} finally {
  provider.destroy();
  anvil.kill();
}
