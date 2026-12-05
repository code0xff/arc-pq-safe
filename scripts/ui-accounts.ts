// Local UI integration. The standalone probe and constructor simulations exercise the real Arc precompile.
import { chromium } from "playwright";
import { preview } from "vite";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { JsonRpcProvider, Interface, keccak256, getBytes } from "ethers";
import { slh_dsa_sha2_128s as pq } from "@noble/post-quantum/slh-dsa.js";
import assert from "node:assert/strict";
const anvil = spawn(
  process.env.ANVIL || "node_modules/@foundry-rs/anvil-linux-amd64/bin/anvil",
  ["--silent", "--port", "19548", "--chain-id", "5042002"],
  { stdio: "ignore" },
);
const provider = new JsonRpcProvider("http://127.0.0.1:19548", 5042002, {
  staticNetwork: true,
  cacheTimeout: -1,
});
const previewServer = await preview({
  preview: { port: 14530, strictPort: true },
  logLevel: "error",
});
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ["--no-sandbox"],
});
const pqAddr = "0x1800000000000000000000000000000000000004";
const verifier = new Interface([
  "function verifySlhDsaSha2128s(bytes,bytes,bytes) view returns(bool)",
]);
try {
  const accounts = await provider.send("eth_accounts", []);
  const page = await browser.newPage();
  page.setDefaultTimeout(60000);
  page.on("dialog", (d) => d.accept());
  async function request(method, params = []) {
    if (method === "eth_requestAccounts") return [accounts[0]];
    if (method === "eth_accounts") return [accounts[0]];
    if (method === "eth_call" && params[0].to?.toLowerCase() === pqAddr) {
      const data = params[0].data,
        [key, msg, sig] = verifier.decodeFunctionData(
          "verifySlhDsaSha2128s",
          data,
        );
      const ok = pq.verify(getBytes(sig), getBytes(msg), getBytes(key));
      if (ok) {
        const hash = keccak256(data);
        await provider.send("anvil_setCode", [
          pqAddr,
          "0x366000600037366000207f" + hash.slice(2) + "1460005260206000f3",
        ]);
      }
      return verifier.encodeFunctionResult("verifySlhDsaSha2128s", [ok]);
    }
    return provider.send(method, params);
  }
  await page.exposeFunction("walletRequest", ({ method, params }) =>
    request(method, params),
  );
  await page.addInitScript(() => {
    window.ethereum = {
      request: window.walletRequest,
      on() {},
      removeListener() {},
    };
  });
  await page.route("https://rpc.testnet.arc.io/**", async (route) => {
    const body = route.request().postDataJSON();
    async function handle({ id, method, params }) {
      try {
        return { jsonrpc: "2.0", id, result: await request(method, params) };
      } catch (e) {
        return {
          jsonrpc: "2.0",
          id,
          error: { code: -32000, message: e.shortMessage ?? e.message },
        };
      }
    }
    await route.fulfill({
      json: Array.isArray(body)
        ? await Promise.all(body.map(handle))
        : await handle(body),
    });
  });
  await page.goto("http://localhost:14530/#/keys");
  const pass = "one-time-testing-password";
  async function click(id) {
    await page.locator("#" + id).click();
    await page.waitForFunction(
      (id) => !(document.getElementById(id) as HTMLButtonElement).disabled,
      id,
    );
  }
  await page.locator("#password").fill(pass);
  await click("generate");
  const exported = page.waitForEvent("download");
  await click("downloadKey");
  const backup = await readFile(await (await exported).path());
  await page.locator("#backup").setInputFiles({
    name: "key.json",
    mimeType: "application/json",
    buffer: backup,
  });
  await page.locator("#password").fill(pass);
  await click("restore");
  for (const kind of ["Wallet", "Vault"]) {
    await page.locator('nav a[href="#/create"]').click();
    await page.locator("#kind").selectOption(kind);
    await page.locator("#delay").selectOption("0");
    await click("deploy");
    assert.match(await page.locator("#feedback").textContent(), /^Deployed /);
    const address = await page.locator("#address").inputValue();
    await page.locator('nav a[href="#/payments"]').click();
    await page.locator("#amount").fill("0.000001");
    await click("deposit");
    assert.equal(await provider.getBalance(address), 1000000000000n);
    await page.locator("#recipient").fill(accounts[1]);
    const signed = page.waitForEvent("download");
    await click("sign");
    const bytes = await readFile(await (await signed).path());
    const b = JSON.parse(bytes.toString("utf8"));
    await page.locator("#bundle").setInputFiles({
      name: "signed.json",
      mimeType: "application/json",
      buffer: bytes,
    });
    const initial = await provider.getBalance(accounts[1]);
    await click("submit");
    assert.match(await page.locator("#feedback").textContent(), /^Confirmed /);
    if (kind === "Vault") {
      await page.locator("#request").fill(b.digest);
      await click("status");
      await click("execute");
    }
    assert.equal(
      await provider.getBalance(accounts[1]),
      initial + 1000000000000n,
    );
    assert.equal(await provider.getBalance(address), 0n);
    await page.locator('nav a[href="#/accounts"]').click();
    await click("activity");
    assert.match(
      await page.locator("#history").textContent(),
      kind === "Vault" ? /WithdrawalExecuted/ : /NativeTransferred/,
    );
    console.log(
      kind +
        " UI deployment, deposit, signed export/import, transfer and activity passed",
    );
  }
} finally {
  await browser.close();
  previewServer.httpServer.close();
  provider.destroy();
  anvil.kill();
}
