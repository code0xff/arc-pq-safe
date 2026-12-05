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
  await page.goto("http://localhost:14529/#/keys");
  // Test credentials exist only in this temporary browser context.
  const pass = "one-time-browser-test-password";
  await page.locator("#password").fill(pass);
  await page.locator("#generate").click();
  await page.waitForFunction(() =>
    document.querySelector("#savedKey").textContent.includes("0x"),
  );
  const exported = page.waitForEvent("download");
  await page.locator("#downloadKey").click();
  const download = await exported,
    backup = await readFile(await download.path());
  console.log("Encrypted backup exported");
  await page.locator("#backup").setInputFiles({
    name: "backup.json",
    mimeType: "application/json",
    buffer: backup,
  });
  await page.locator("#password").fill("wrong password");
  await page.locator("#restore").click();
  await page.waitForFunction(
    () => !document.querySelector<HTMLButtonElement>("#restore").disabled,
  );
  assert(!(await page.locator("#fingerprint").textContent()));
  await page.locator("#password").fill(pass);
  await page.locator("#restore").click();
  await page.waitForFunction(() =>
    document.querySelector("#fingerprint").textContent.includes("PQ key"),
  );
  console.log("Backup restored after wrong-password rejection");
  await page.locator('nav a[href="#/playground"]').click();
  await page.locator("#probe").click();
  await page.waitForFunction(
    () => document.querySelector("#proof").textContent.includes("Arc verified"),
    undefined,
    { timeout: 90000 },
  );
  console.log("Browser-generated signature verified on Arc Testnet");
  await page.locator('nav a[href="#/keys"]').click();
  await page.locator("#lock").click();
  await page.waitForFunction(
    () => document.querySelector("#feedback").textContent === "Locked.",
  );
  await page.locator('nav a[href="#/playground"]').click();
  await page.locator("#probe").click();
  await page.waitForFunction(() =>
    document.querySelector("#feedback").textContent.includes("Unlock"),
  );
  console.log("Signing blocked after lock");
} finally {
  await browser.close();
  srv.httpServer.close();
}
