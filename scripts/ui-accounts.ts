// Local UI integration. The standalone probe and constructor simulations exercise the real Arc precompile.
import { chromium } from "playwright";
import { preview } from "vite";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import {
  JsonRpcProvider,
  Interface,
  keccak256,
  getBytes,
  getAddress,
} from "ethers";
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
  const page = await browser.newPage(
    process.env.MOBILE
      ? { viewport: { width: 390, height: 844 }, colorScheme: "dark" }
      : { viewport: { width: 1180, height: 820 } },
  );
  page.setDefaultTimeout(60000);
  page.on("pageerror", (e) => console.error(e.message));
  async function request(method, params = []) {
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
  async function rpcRoute(route) {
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
  }
  await page.route("https://rpc.testnet.arc.io/**", rpcRoute);
  await page.goto("http://localhost:14530/#/wallet");
  const pass = "one-time-testing-password";
  const amount = 1000000000000n;
  // Set SHOTS to a directory to capture screenshots of each screen.
  const shot = async (name: string) => {
    if (process.env.SHOTS)
      await page.screenshot({ path: process.env.SHOTS + "/" + name + ".png" });
  };
  const waitIdle = () =>
    page.waitForFunction(() => !document.querySelector("[data-loading]"));
  // Move both the chain and the page clock past the Vault delay.
  let offset = 0;
  const passHour = async () => {
    offset += 3700;
    await provider.send("evm_increaseTime", [3700]);
    await provider.send("evm_mine", []);
    await page.clock.setSystemTime(Date.now() + offset * 1000);
  };
  /** The receive sheet is the only place that shows the account address. */
  async function accountAddress() {
    await page.locator('[data-action="receiveSheet"]').click();
    const address = await page
      .locator("#sheetBody [data-copy]")
      .getAttribute("data-copy");
    await page.waitForTimeout(400);
    await shot("receive");
    // The CCTP sheet opens from here; without a browser wallet it says so.
    await page.locator('[data-action="bridgeSheet"]').click();
    await page.locator('[data-action="bridgeConnect"]').click();
    await page.waitForSelector("[data-kind=error]", { timeout: 10000 });
    await shot("bridge-no-wallet");
    // With one, it lists the USDC held on every source network.
    await page.evaluate(`window.ethereum = {
      request: async ({ method }) =>
        method === "eth_requestAccounts"
          ? ["0x000000000000000000000000000000000000dEaD"]
          : null,
    }`);
    await page.locator('[data-action="bridgeConnect"]').click();
    await page.waitForFunction(
      () => document.querySelectorAll("#bridgeFrom label small").length === 5,
      undefined,
      { timeout: 30000 },
    );
    await page.waitForTimeout(400);
    await shot("bridge");
    console.log("Bridge balances listed");
    await page.evaluate("delete window.ethereum");
    await page.keyboard.press("Escape");
    await page.waitForSelector("#sheet", { state: "hidden" });
    return address;
  }
  async function sendFromDashboard(to: string) {
    await page.locator('[data-action="topupSheet"]').click();
    await page.locator("#topupAmount").fill("0.000001");
    await shot("topup");
    await page.locator("#topupBtn").click();
    await page.waitForSelector("#sheet", { state: "hidden" });
    const own = await accountAddress();
    await page.locator('[data-action="sendSheet"]').click();
    // Sending to the account itself is refused before anything is signed.
    await page.locator("#sendTo").fill(own);
    await page.locator("#sendAmount").fill("0.000001");
    await page.locator('form[data-submit="review"] button.primary').click();
    await page
      .locator("#feedback", { hasText: "the account you are sending from" })
      .waitFor();
    await shot("self");
    await page.locator("#sendTo").fill(to);
    await page.locator("#sendAmount").fill("0.000001");
    await page.locator('form[data-submit="review"] button.primary').click();
    await shot("review-" + to.slice(2, 6));
    await page.locator("#confirmSend").click();
    await page.waitForSelector("#sheetBody .result");
    await page.waitForTimeout(700);
    await shot("sent-" + to.slice(2, 6));
    await page.locator("#sheetBody .result [data-close]").click();
  }
  // 1. Password, keys and fee funding.
  await page.locator("#pw1").fill(pass);
  await page.locator("#pw2").fill(pass);
  await page.locator("#createWallet").click();
  const fee = (await page.locator("#feeAddress").textContent()).trim();
  await provider.send("anvil_setBalance", [fee, "0x8ac7230489e80000"]);
  // 2. The wizard notices the funds and moves on.
  await page.waitForSelector(".choice", { timeout: 30000 });
  console.log("Fee funding detected");
  for (const kind of ["Wallet", "Vault"]) {
    await page.locator(`.choice[data-kind="${kind}"]`).click();
    if (kind === "Vault") {
      assert.equal(await page.locator("[data-delay]").count(), 5);
      const refused = (text: string) =>
        page.waitForFunction(
          (t) => document.querySelector("#feedback").textContent.includes(t),
          text,
        );
      // A Vault needs a recovery address, and a period of 1 hour to 30 days.
      await page.locator("#deploy").click();
      await refused("recovery address");
      await page.locator('[data-delay="custom"]').click();
      await page.locator("#customDelay").fill("31");
      await page.locator("#recoveryInput").fill(getAddress(accounts[2]));
      await page.locator("#deploy").click();
      await refused("30 days");
      // One hour keeps the rest of this test short.
      await page.locator('[data-delay="3600"]').click();
      // The signing address itself is refused as a recovery address.
      await page.locator("#recoveryInput").fill(fee);
      await page.locator("#deploy").click();
      await page.waitForFunction(() =>
        document
          .querySelector("#feedback")
          .textContent.includes("different keys"),
      );
      await page.locator("#recoveryInput").fill(getAddress(accounts[2]));
    }
    await page.waitForTimeout(500);
    await shot("kind-" + kind);
    await page.locator("#deploy").click();
    if (kind === "Wallet") {
      await page.waitForSelector('[data-action="saveBackup"]');
      await page.waitForTimeout(500);
      await shot("backup");
      const saved = page.waitForEvent("download");
      await page.locator('[data-action="saveBackup"]').click();
      const backup = JSON.parse(
        (await readFile(await (await saved).path())).toString("utf8"),
      );
      assert.equal(backup.version, 2);
      assert.equal(backup.binding.kind, "Wallet");
      assert.equal(backup.address, getAddress(fee));
      await page.waitForTimeout(900);
      await shot("done");
      await page.locator('[data-action="toDashboard"]').click();
    }
    await page.waitForSelector("#balanceValue");
    const address = await accountAddress();
    const initial = await provider.getBalance(accounts[1]);
    await sendFromDashboard(accounts[1]);
    if (kind === "Vault") {
      const exec = page.locator('.req [data-action="executeReq"]');
      await exec.waitFor();
      assert(await exec.isDisabled());
      await page.waitForTimeout(800);
      await shot("vault-waiting");
      await passHour();
      await page.waitForFunction(
        () =>
          !document.querySelector<HTMLButtonElement>(
            '.req [data-action="executeReq"]',
          )?.disabled,
      );
      await shot("vault-pending");
      await exec.click();
      await page.waitForSelector(".requests .empty");
    }
    await waitIdle();
    assert.equal(await provider.getBalance(accounts[1]), initial + amount);
    assert.equal(await provider.getBalance(address), 0n);
    await page.waitForFunction(
      (k) =>
        document
          .querySelector("#feed")
          ?.textContent.includes(k === "Vault" ? "Withdrawal sent" : "Sent"),
      kind,
    );
    await page.waitForTimeout(1200);
    await page.locator(".feed-item").first().hover();
    await page.waitForTimeout(250);
    await shot("dashboard-" + kind);
    // Periodic refreshes must leave unchanged rows alone (no flicker).
    const rebuilt = await page.evaluate(async () => {
      let added = 0;
      const seen = new MutationObserver((list) => {
        for (const m of list)
          for (const n of m.addedNodes) if (n instanceof HTMLLIElement) added++;
      });
      for (const id of ["feed", "requests"])
        seen.observe(document.getElementById(id), { childList: true });
      await new Promise((r) => setTimeout(r, 9000));
      seen.disconnect();
      return added;
    });
    assert.equal(rebuilt, 0);
    console.log(kind + " wizard, top-up, two-key payment and activity passed");
    if (kind === "Wallet")
      await page.locator('[data-action="newAccount"]').click();
  }
  // 3. Change the recovery address, cancel it, change it again and apply it.
  const change = async () => {
    await page.locator('[data-action="recoverySheet"]').click();
    await page.locator("#newRecovery").fill(getAddress(accounts[3]));
    await page.locator('form[data-submit="changeRecovery"] .primary').click();
    await page.waitForSelector("#sheet", { state: "hidden" });
    await page.waitForSelector(".recovery-next");
  };
  await change();
  assert(await page.locator('[data-action="applyRecovery"]').isDisabled());
  await page.waitForTimeout(500);
  await shot("recovery-change");
  await page.locator('[data-action="cancelRecovery"]').click();
  await page.waitForSelector(".recovery-next", { state: "detached" });
  await change();
  await passHour();
  await page
    .locator('[data-action="applyRecovery"]:not([disabled])')
    .click({ timeout: 30000 });
  await page.waitForSelector(".recovery-next", { state: "detached" });
  // 4. The emergency exit moves the whole balance there at once.
  const rescued = await provider.getBalance(accounts[3]);
  await page.locator('[data-action="topupSheet"]').click();
  await page.locator("#topupAmount").fill("2.5");
  await page.locator("#topupBtn").click();
  await page.waitForSelector("#sheet", { state: "hidden" });
  await waitIdle();
  await page.locator('[data-action="evacuateSheet"]').click();
  await page.waitForTimeout(500);
  await shot("evacuate");
  await page.locator("#confirmEvacuate").click();
  await page.waitForSelector("#sheet", { state: "hidden" });
  assert.equal(
    (await provider.getBalance(accounts[3])) - rescued,
    2500000000000000000n,
  );
  await page.waitForFunction(() =>
    document
      .querySelector("#feed")
      ?.textContent.includes("Moved to recovery address"),
  );
  console.log("Recovery change and emergency exit passed");
  // 5. A trusted address waits once, then receives without the delay.
  const friend = getAddress(accounts[4]);
  await page.locator('[data-action="trustedSheet"]').click();
  await page.locator("#newTrusted").fill(friend);
  await page.locator('form[data-submit="addTrusted"] .primary').click();
  await page.waitForSelector("#sheet", { state: "hidden" });
  await page.waitForSelector(".trusted-list .wait");
  await page.waitForTimeout(500);
  await shot("trusted-waiting");
  await passHour();
  await page.locator('[data-action="topupSheet"]').click();
  await page.locator("#topupAmount").fill("1");
  await page.locator("#topupBtn").click();
  await page.waitForSelector("#sheet", { state: "hidden" });
  await waitIdle();
  const friendBefore = await provider.getBalance(friend);
  await page.locator('[data-action="sendSheet"]').click();
  await page.locator("#sendTo").fill(friend);
  await page.locator("#sendAmount").fill("0.25");
  await page.locator('form[data-submit="review"] .primary').click();
  await page.waitForFunction(() =>
    document.querySelector(".review")?.textContent.includes("trusted"),
  );
  await shot("trusted-review");
  await page.locator("#confirmSend").click();
  await page.waitForSelector(".result");
  await page.keyboard.press("Escape");
  assert.equal(
    (await provider.getBalance(friend)) - friendBefore,
    250000000000000000n,
  );
  console.log("Trusted address passed");
  // 6. The recovery wallet stops a theft from its own page.
  const vaultAddr = await accountAddress();
  await page.locator('[data-action="sendSheet"]').click();
  await page.locator("#sendTo").fill(getAddress(accounts[1]));
  await page.locator("#sendAmount").fill("0.5");
  await page.locator('form[data-submit="review"] .primary').click();
  await page.locator("#confirmSend").click();
  await page.waitForSelector(".result");
  await page.keyboard.press("Escape");
  const rescuer = getAddress(accounts[3]);
  const page2 = await browser.newPage(
    process.env.MOBILE
      ? { viewport: { width: 390, height: 844 }, colorScheme: "dark" }
      : { viewport: { width: 1180, height: 820 } },
  );
  page2.on("pageerror", (e) => console.error(e.message));
  await page2.route("https://rpc.testnet.arc.io/**", rpcRoute);
  // Stands in for MetaMask holding the recovery address (unlocked in anvil).
  await page2.addInitScript((from) => {
    let seq = 0;
    (window as unknown as { ethereum: unknown }).ethereum = {
      async request({ method, params }) {
        if (method === "eth_requestAccounts" || method === "eth_accounts")
          return [from];
        if (method === "wallet_switchEthereumChain") return null;
        const r = await fetch("https://rpc.testnet.arc.io", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: ++seq, method, params }),
        });
        const j = await r.json();
        if (j.error) throw Object.assign(Error(j.error.message), j.error);
        return j.result;
      },
    };
  }, rescuer);
  await page2.clock.setSystemTime(Date.now() + offset * 1000);
  await page2.goto("http://localhost:14530/#/rescue/" + vaultAddr);
  await page2.locator('form[data-submit="rescueConnect"] .primary').click();
  await page2.waitForSelector('[data-action="rescueCancel"]');
  await page2.waitForTimeout(500);
  if (process.env.SHOTS)
    await page2.screenshot({
      path: process.env.SHOTS + "/rescue.png",
      fullPage: true,
    });
  await page2.locator('[data-action="rescueCancel"]').click();
  await page2.waitForSelector('[data-action="rescueCancel"]', {
    state: "detached",
  });
  await page2.locator('[data-action="rescueEvacuate"]').click();
  await page2.waitForFunction(() =>
    document
      .querySelector("#feedback")
      .textContent.includes("Moved everything"),
  );
  assert.equal(await provider.getBalance(vaultAddr), 0n);
  await page2.close();
  console.log("Recovery wallet page passed");
  // 7. Lock and unlock with the saved backup.
  await page.locator("#lockBtn").click();
  await page.waitForTimeout(500);
  await shot("unlock");
  await page.locator("#pwUnlock").fill("wrong password!!");
  await page.locator("#unlockWallet").click();
  await page.waitForFunction(() =>
    document.querySelector("#feedback").textContent.includes("password"),
  );
  await page.locator("#pwUnlock").fill(pass);
  await page.locator("#unlockWallet").click();
  await page.waitForSelector("#balanceValue");
  console.log("Lock and unlock passed");

  // 8. The key view reads the keys stored in the smart account.
  await page.evaluate(() => (location.hash = "#/advanced"));
  await page.waitForFunction(() =>
    document.querySelector("#keyChain")?.textContent.includes("same two keys"),
  );
  if (process.env.SHOTS)
    await page
      .locator(".card.keys")
      .screenshot({ path: process.env.SHOTS + "/keys-card.png" });
  console.log("Key view passed");
} finally {
  await browser.close();
  previewServer.httpServer.close();
  provider.destroy();
  anvil.kill();
}
