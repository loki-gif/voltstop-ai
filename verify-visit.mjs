import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
await mkdir("tmp", { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
const admin = await browser.newPage();
const root = "http://127.0.0.1:";
const f = page.frameLocator("iframe");
const singlePanel = async () => {
  const title = f.getByText("Volt AI Copilot", { exact: true });
  await title.first().waitFor();
  assert.equal(await title.count(), 1);
};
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
  const field = f.getByLabel(/Local departure/);
  await field.fill(departure.slice(0, 10) + " 13:00 PM");
  await click(f, "Plan my stop");
  await f.getByText(/Enter a future local date/).waitFor();
  const hour = date.getHours();
  await field.fill(
    departure.slice(0, 11) +
      String(hour % 12 || 12).padStart(2, "0") +
      departure.slice(13) +
      (hour >= 12 ? " PM" : " AM"),
  );
  await click(f, "Plan my stop");
  await f.getByText(/Enter a future local date/).waitFor({ state: "hidden" });
  await f.getByText("31 min saved", { exact: true }).waitFor();
  assert.equal(await field.inputValue(), departure);
  await click(f, "Review reservation");
  await click(f, "Confirm reservation");
  await f.getByText(/Reservation confirmed/).waitFor();
  await click(page, "Café");
  await f.getByLabel("Add Garden thali").click();
  await command(f, "Place simulated order");
  await f.getByText(/scheduled · Dine in/).waitFor();
  await singlePanel();
  const selected = (await f.getByText(/^Selected ·/).innerText())
    .split(" · ")
    .at(-1);
  await admin.goto(root + 5175);
  await click(admin, "Operator");
  await click(admin, "Open planner");
  await command(admin, "Delay prep +6 min");
  await f.getByText(/Schedule conflict/).waitFor();
  const banner = f.getByRole("alert").filter({ hasText: "Schedule conflict" });
  const message = await banner.innerText();
  for (const part of [
    "delayed by 6 min",
    "36 min",
    "37 min",
    "5 min",
    "-6 min",
    "1 min",
    "recovers 15 min",
    "+9 min",
  ])
    assert.ok(message.includes(part), part);
  await page.screenshot({ path: "tmp/meal-delay.png" });
  await click(page, "Driver");
  await banner.waitFor();
  await singlePanel();
  for (let i = 0; i < 3; i++) {
    await click(f, "Visit history");
    const old = f.getByText(/ · departed · /).first();
    if (!(await old.count())) {
      await click(f, "Visit history");
      break;
    }
    await old.click();
    await f
      .getByText(/Visit complete/)
      .first()
      .waitFor();
    await singlePanel();
    await click(f, "Current & upcoming");
    await f.getByText(new RegExp("reserved · " + selected.slice(0, 6))).click();
    await banner.waitFor();
    await singlePanel();
  }
  await click(f, "Ask Volt");
  await click(f, "Explain delay and suggest takeaway");
  await f.getByText(/Tool trace ·/).waitFor();
  await command(f, "Switch to takeaway");
  await f
    .getByText(/Takeaway confirmed · Schedule fits · Margin \+9 min/)
    .waitFor();
  await f
    .getByText(/Earlier assessment/)
    .first()
    .waitFor();
  assert.equal(await banner.count(), 0);
  await singlePanel();
  await click(f, "Close Copilot");
  await page.waitForTimeout(450);
  await page.screenshot({ path: "tmp/meal-resolved.png" });
  await click(page, "Café");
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
  await singlePanel();
  await page.screenshot({ path: "tmp/live.png" });
  await f
    .getByText("Resume journey", { exact: true })
    .waitFor({ timeout: 95000 });
  await command(f, "Resume journey");
  await f.getByText(/Journey resumed/).waitFor();
  await singlePanel();
  await f.getByText(/Visit clock frozen/).waitFor();
  await page.waitForTimeout(450);
  await page.screenshot({ path: "tmp/visit-frozen.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await f.getByText(/Journey resumed/).scrollIntoViewIfNeeded();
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
