import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
await mkdir("tmp", { recursive: true });
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 980 } });
page.on("pageerror", (e) => console.error(e.message));
page.on("console", (msg) => {
  if (msg.type() === "error") console.error(msg.text().slice(0, 260));
});
page.setDefaultTimeout(30000);
const root = "http://127.0.0.1:";
const frame = page.frameLocator("iframe");
const departure = new Date(
  Date.now() + (30 + Math.floor(Math.random() * 500)) * 86400000,
);
const local = new Date(+departure - departure.getTimezoneOffset() * 60000)
  .toISOString()
  .slice(0, 16)
  .replace("T", " ");
const click = async (p, text) =>
  p.getByText(text, { exact: true }).first().click();
try {
  await page.goto(root + 5173);
  await click(page, "Open planner");
  await frame.getByText("Smart Stop Planner").waitFor();
  await frame.getByLabel(/Local departure/).fill(local);
  await click(frame, "Plan my stop");
  await frame.getByText("31 min saved", { exact: true }).waitFor();
  await frame.locator(".leaflet-control-zoom-in").click();
  await frame.locator(".leaflet-control-zoom-out").click();
  await page.screenshot({ path: "tmp/desktop.png" });
  console.log("Planner", page.frames()[1].url());
  const other = await browser.newPage();
  await other.goto(root + 5174);
  await click(other, "Ravi");
  await click(other, "Open planner");
  await other.getByLabel(/Local departure/).fill(local);
  await click(other, "Plan my stop");
  await other.getByText("31 min saved", { exact: true }).waitFor();
  await click(other, "Review reservation");
  await other.getByText("Confirm reservation").waitFor();
  const refresh = other.waitForResponse(
    (r) => r.url().endsWith("/plans") && r.status() === 201,
  );
  await click(frame, "Review reservation");
  await click(frame, "Confirm reservation");
  await frame.getByText(/Reservation confirmed/).waitFor();
  await refresh;
  await other.getByText(/Port no longer available/).waitFor();
  assert.equal(await other.getByText("Confirm reservation").count(), 0);
  console.log("CDC refreshed competing browser and withdrew stale proposal");
  await other.close();
  console.log("Confirmed");
  await click(page, "Driver");
  await frame.getByText("Reservation history").waitFor();
  await frame.getByText("Review reservation").waitFor();
  console.log("Driver", page.frames()[1].url());
  await click(page, "Café");
  await frame.getByText("Stop café").waitFor();
  await frame.getByText("Nearby dining").waitFor();
  console.log("Cafe", page.frames()[1].url());
  await page.setViewportSize({ width: 390, height: 844 });
  await click(page, "Planner");
  await frame.getByText("Review reservation").waitFor();
  await page.screenshot({ path: "tmp/mobile.png" });
  for (const f of page.frames())
    assert(
      await f.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  for (const port of [5174, 5175, 5176]) {
    await page.goto(root + port);
    await click(page, "Open planner");
    await page
      .getByText(
        port === 5176
          ? "Stop café"
          : port === 5175
            ? "Reservation history"
            : "Smart Stop Planner",
      )
      .waitFor();
    console.log("Standalone", port);
  }
} catch (e) {
  console.log(
    await Promise.all(
      page.frames().map((f) =>
        f
          .locator("body")
          .innerText()
          .then((t) => t.slice(0, 450)),
      ),
    ),
  );
  await page.screenshot({ path: "tmp/fail.png" });
  throw e;
} finally {
  await browser.close();
}
