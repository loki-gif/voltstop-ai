import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
await mkdir("tmp", { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
const admin = await browser.newPage();
const root = "http://127.0.0.1:";
const f = page.frameLocator("iframe");
const date = new Date(
  Date.now() + Math.floor(1000000 + Math.random() * 500000) * 60000,
);
const departure = new Date(+date - date.getTimezoneOffset() * 60000)
  .toISOString()
  .slice(0, 16)
  .replace("T", " ");
const click = async (p, text) =>
  p.getByText(text, { exact: true }).first().click({ timeout: 12000 });
const command = async (p, label) => {
  await click(p, label);
  await click(p, "Confirm action");
  console.log(label);
};
try {
  page.on("pageerror", (e) => console.log(e.message));
  await page.goto(root + 5173);
  await click(page, "Open planner");
  await f.getByLabel(/Local departure/).fill(departure);
  await click(f, "Plan my stop");
  await f.getByText("31 min saved", { exact: true }).waitFor();
  await click(f, "Review reservation");
  await click(f, "Confirm reservation");
  await f.getByText(/Reservation confirmed/).waitFor();
  await click(page, "Café");
  await f.getByLabel("Add Garden thali").click();
  await command(f, "Place simulated order");
  await f.getByText(/scheduled · Dine in/).waitFor();
  await admin.goto(root + 5175);
  await click(admin, "Operator");
  await click(admin, "Open planner");
  await command(admin, "Delay prep +6 min");
  await f.getByText(/Schedule conflict/).waitFor();
  await command(f, "Switch to takeaway");
  await f.getByText(/scheduled · Takeaway/).waitFor();
  await command(f, "Start simulated charge");
  await click(page, "Driver");
  await f.getByText("Pause", { exact: true }).waitFor();
  await command(f, "Pause");
  await f.getByText("Resume", { exact: true }).waitFor();
  await command(f, "Resume");
  await f.getByText("Pause", { exact: true }).waitFor();
  await command(admin, "Shorten ETA");
  await f.getByText("charging.eta_changed", { exact: true }).first().waitFor();
  await page.screenshot({ path: "tmp/live.png" });
  await f
    .getByText("Resume journey", { exact: true })
    .waitFor({ timeout: 95000 });
  await command(f, "Resume journey");
  await f.getByText(/Journey resumed/).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "tmp/summary.png" });
  for (const fr of page.frames())
    assert(
      await fr.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  console.log("Visit complete");
} catch (err) {
  for (const p of [page, admin])
    console.log(
      (await p.frames().at(-1).locator("body").innerText()).slice(0, 600),
    );
  throw err;
} finally {
  await browser.close();
}
