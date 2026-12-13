import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 1360, height: 950 },
  });
  const frame = page.frameLocator("iframe");
  const click = (text) =>
    frame.getByText(text, { exact: true }).first().click();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("http://127.0.0.1:5173");
  await page.getByText("Open planner").click();
  const departure = new Date(
    Date.now() + (540 + Math.floor(Math.random() * 200)) * 86400000,
  );
  const local = new Date(+departure - departure.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16)
    .replace("T", " ");
  await frame.getByLabel(/Local departure/).fill(local);
  await click("Plan my stop");
  await frame.getByText("31 min saved", { exact: true }).first().waitFor();
  await click("Ask Volt");
  await click("Propose a booking A60 Garden");
  await frame.getByText(/Review charger reservation only/).waitFor();
  await frame.getByText(/propose_booking ·/).waitFor();
  await click("Confirm booking");
  await frame.getByText(/Confirmed · View/).waitFor();
  console.log("Booking confirmed and trace reloaded");
  await page.setViewportSize({ width: 390, height: 844 });
  await click("Order one meal");
  await frame.getByText(/Review simulated order/).waitFor();
  await frame
    .getByText(
      /Charging time left: 36 minutes\. Meal and walks: 31 minutes\. Safety buffer: 5 minutes\./,
    )
    .waitFor();
  await click("Confirm order");
  await frame.getByText(/Confirmed · View/).waitFor();
  await click("Charging and dining status");
  // Both status tools return the combined visit snapshot. Validate its contents.
  const status = frame.getByText(/^(charging|dining) · ok · [\d.]+ ms/).first();
  await status.waitFor();
  await click("Show tool results");
  const snapshot = JSON.parse((await status.innerText()).split(" ms · ")[1]);
  assert.equal(snapshot.meal, "scheduled");
  assert.equal(snapshot.remaining, 2160);
  assert.equal(snapshot.dining_seconds, 1860);
  for (const key of ["remaining", "dining_seconds"]) {
    assert.ok(Number.isFinite(snapshot[key]) && snapshot[key] > 0, key);
  }
  assert.deepEqual(errors, []);
  console.log("Mobile viewport order confirmation and visit status passed");
} finally {
  await browser.close();
}
