import { chromium } from "playwright";
import { preview } from "vite";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const run = promisify(execFile);
const srv = await preview({
  preview: { port: 14529, strictPort: true },
  logLevel: "error",
});
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ["--no-sandbox"],
});
try {
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.error(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") console.error(m.text());
  });
  // Forward browser JSON-RPC over curl so hosted development proxies are supported.
  await page.route("https://rpc.testnet.arc.io/**", async (route) => {
    const { stdout } = await run("curl", [
      "-fsS",
      "--retry",
      "2",
      "--max-time",
      "30",
      "-H",
      "Content-Type: application/json",
      "--data-binary",
      route.request().postData(),
      "https://rpc.testnet.arc.io",
    ]);
    await route.fulfill({ contentType: "application/json", body: stdout });
  });
  await page.goto("http://localhost:14529/#/wallet");
  // Test credentials exist only in this temporary browser context.
  const pass = "one-time-browser-test-password";
  await page.locator("#pw1").fill(pass);
  await page.locator("#pw2").fill(pass);
  await page.locator("#createWallet").click();
  await page.waitForSelector("#feeAddress", { timeout: 60000 });
  console.log("Wallet keys created; funding step shown");
  await page.locator('nav a[href="#/advanced"]').click();
  const exported = page.waitForEvent("download");
  await page.locator("#downloadKey").click();
  const download = await exported,
    backup = await readFile(await download.path());
  assert.equal(JSON.parse(backup.toString("utf8")).version, 2);
  console.log("Encrypted backup exported");
  await page.locator("#lockBtn").click();
  await page.locator("#backup").setInputFiles({
    name: "backup.json",
    mimeType: "application/json",
    buffer: backup,
  });
  await page.locator("#restorePassword").fill("wrong password");
  await page.locator("#restore").click();
  await page.waitForFunction(() =>
    document.querySelector("#feedback").textContent.includes("password"),
  );
  assert(await page.locator("#lockBtn").isHidden());
  await page.locator("#restorePassword").fill(pass);
  await page.locator("#restore").click();
  await page.waitForSelector("#lockBtn", { state: "visible" });
  console.log("Backup restored after wrong-password rejection");
  await page.locator("#probe").click();
  await page.waitForFunction(
    () =>
      document
        .querySelector("#proof")
        .textContent.includes("refused the changed"),
    undefined,
    { timeout: 90000 },
  );
  console.log("Browser-generated signature verified on Arc Testnet");
  const anatomy = await page.evaluate(() => ({
    parts: [...document.querySelectorAll("#anatomy .hex")].map(
      (p) => p.textContent.replace(/\s/g, "").length / 2,
    ),
    key: document.querySelector("#keyView .pk")?.textContent ?? "",
  }));
  assert(anatomy.parts.reduce((a, b) => a + b, 0) === 7856);
  assert(anatomy.parts.length === 9 && anatomy.key.includes("PK.root"));
  console.log("Signature breakdown and key view shown");
  const shots = process.env.SHOT_DIR;
  if (shots) {
    await page.locator("#anatomy").screenshot({ path: shots + "/anatomy.png" });
    await page.locator(".card.keys").screenshot({ path: shots + "/keys.png" });
  }
  await page.locator("#lockBtn").click();
  await page.locator("#advLocked").waitFor();
  assert(await page.locator("#probe").isDisabled());
  console.log("Signing blocked after lock");
  // Every static string has a Korean translation.
  const missing = await page.evaluate(async () => {
    document.querySelector<HTMLButtonElement>('[data-set-lang="ko"]').click();
    return [...document.querySelectorAll<HTMLElement>("[data-t]")]
      .filter((el) => el.dataset.en && el.innerHTML.trim() === el.dataset.en)
      .map((el) => el.dataset.en)
      .filter((k) => !/^(Wallet|Vault|ArQ Bunker)$/.test(k));
  });
  assert.deepEqual(missing, []);
  console.log("Korean translation complete");
  // The explainer plays by itself, and stays on a step the reader picks.
  await page.locator('nav a[href="#/home"]').click();
  // The blast door needs both keys, and holds against a forged ECDSA key.
  const isOpen = () =>
    page.locator("#door").evaluate((d) => d.classList.contains("open"));
  await page.locator('[data-key="ec"]').click();
  assert.equal(await isOpen(), false);
  await page.locator('[data-key="pq"]').click();
  assert.equal(await isOpen(), true);
  await page.locator(".door-attack").click();
  await page.locator("#door.alarm").waitFor({ timeout: 10000 });
  assert.equal(await isOpen(), false);
  console.log("Blast door opens with two keys only");
  await page.locator('a[href="#understand"]').click();
  const current = (n: number) =>
    page.locator(`#story [data-step="${n}"][aria-pressed="true"]`);
  await current(1).waitFor({ timeout: 15000 });
  await page.locator('#story [data-step="2"]').click();
  await page.waitForTimeout(8000);
  assert(await current(2).isVisible());
  assert.match(await page.locator(".scene.on").innerText(), /차단됨/);
  console.log("Explainer plays and stops on the chosen step");
} finally {
  await browser.close();
  srv.httpServer.close();
}
