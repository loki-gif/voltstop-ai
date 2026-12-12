// Confirm that Grafana provisioned each panel and its datasource can answer it.
import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
const url = "http://127.0.0.1:3000";
async function api(path) {
  const res = await fetch(url + "/api/" + path);
  assert.equal(res.status, 200, path);
  return res.json();
}
mkdirSync("tmp", { recursive: true });
const result = {};
assert.equal((await api("datasources/uid/volt-prom/health")).status, "OK");
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage({
    viewport: { width: 1600, height: 2100 },
  });
  for (const uid of ["volt-overview", "volt-technical"]) {
    const { dashboard, meta } = await api("dashboards/uid/" + uid);
    assert.ok(meta.provisioned);
    const panels = [];
    for (const p of dashboard.panels) {
      let finite = 0;
      for (const target of p.targets) {
        const end = Math.floor(Date.now() / 1000);
        const answer = await api(
          "datasources/proxy/uid/volt-prom/api/v1/query_range?start=" +
            (end - 900) +
            "&end=" +
            end +
            "&step=5&query=" +
            encodeURIComponent(target.expr),
        );
        assert.equal(answer.status, "success");
        finite += answer.data.result
          .flatMap((s) => s.values)
          .filter((pair) => Number.isFinite(Number(pair[1]))).length;
      }
      panels.push({ title: p.title, samples: finite });
    }
    console.log(
      uid,
      panels.length,
      "panels, empty",
      panels.filter((p) => !p.samples),
    );
    result[uid] = panels;
    await page.goto(url + meta.url + "?kiosk&theme=dark");
    await page
      .getByText(panels[0].title, { exact: true })
      .first()
      .waitFor({ timeout: 60000 });
    await page
      .getByText(panels.at(-1).title, { exact: true })
      .first()
      .scrollIntoViewIfNeeded();
    await page.waitForTimeout(6000);
    console.log((await page.locator("body").innerText()).slice(0, 700));
    const bottom = await page
      .getByText(panels.at(-1).title, { exact: true })
      .first()
      .boundingBox();
    assert.ok(bottom);
    await page.screenshot({
      path: "tmp/" + uid + ".png",
      clip: {
        x: 0,
        y: 0,
        width: 1600,
        height: Math.ceil(bottom.y + (uid === "volt-overview" ? 312 : 200)),
      },
    });
  }
  writeFileSync(
    "tmp/dashboard-evidence.json",
    JSON.stringify(result, null, 2) + "\n",
  );
  assert.ok(
    Object.values(result)
      .flat()
      .every((x) => x.samples > 0),
    "Missing samples. Generate real application traffic before checking.",
  );
} finally {
  await browser.close();
}
