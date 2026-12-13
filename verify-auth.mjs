import { chromium } from "playwright";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(14000);
  const url = "http://127.0.0.1:5173";
  const email = randomUUID() + "@example.invalid",
    password = randomUUID();
  const frame = page.frameLocator("iframe");
  let ready = false;
  page.on("websocket", (socket) =>
    socket.on("framereceived", ({ payload }) => {
      if (String(payload).includes('"ready"')) ready = true;
    }),
  );
  page.on("response", (r) => {
    if (r.status() >= 400 && r.url().includes("/api/"))
      console.log(new URL(r.url()).pathname, r.status());
  });
  async function submit(label) {
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByText(label, { exact: true }).click();
    await frame.getByText("Smart Stop Planner").waitFor();
  }
  await page.goto(url);
  await submit("Register as driver");
  const cookies = await page.context().cookies();
  for (const suffix of ["access", "refresh"]) {
    const c = cookies.find((item) => item.name === "__Host-volt-" + suffix);
    assert(c?.httpOnly && c.secure && c.sameSite === "Strict");
  }
  await frame.getByText("Plan my stop", { exact: true }).click();
  await frame.getByText("31 min saved", { exact: true }).waitFor();
  assert(ready);
  console.log("Cookie registration, Planner, authenticated WS ready");
  await page.getByLabel("Account settings").click();
  await page.getByLabel("Display name").fill("Traveler");
  await page.getByText("Save name").click();
  await page.getByText("Name saved").waitFor();
  await page.getByText("Close", { exact: true }).click();
  await page.reload();
  await page.getByText("TRAVELER").waitFor();
  await frame.getByText("Smart Stop Planner").waitFor();
  const next = await page.context().cookies();
  assert(
    next.find((c) => c.name.endsWith("-refresh"))?.value !==
      cookies.find((c) => c.name.endsWith("-refresh"))?.value,
  );
  for (const [name, port] of [
    ["Driver", 5175],
    ["Café", 5176],
  ]) {
    await page.getByText(name, { exact: true }).first().click();
    await frame
      .locator("#root")
      .getByText(/No visits yet/)
      .first()
      .waitFor();
    assert(page.frames().some((f) => f.url().includes(":" + port)));
  }
  await page.getByLabel("Sign out").click();
  await page.getByLabel("Email").waitFor();
  assert(
    !(await page.context().cookies()).some((c) => c.name.endsWith("-refresh")),
  );
  await submit("Sign in");
  await page.getByLabel("Sign out").click();
  await page.getByLabel("Email").waitFor();
  console.log(
    "Restore, rotation, Driver and Café, logout and password login passed",
  );
} finally {
  await browser.close();
}
