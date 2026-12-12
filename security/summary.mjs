// Local aggregate. Preserve each scanner's counts rather than adding duplicate CVEs.
import fs from "node:fs";

const root = "tmp/security";
const jobs = ["secrets", "static", "dependencies", "infra"].map((name) =>
  JSON.parse(fs.readFileSync(root + "/" + name + "/summary.json", "utf8")),
);
const rows = jobs.flatMap(({ findings }) => findings);
const counts = new Map();
for (const r of rows) {
  const count = counts.get(r.tool) ?? {
    CRITICAL: 0,
    HIGH: 0,
    MEDIUM: 0,
    LOW: 0,
    UNKNOWN: 0,
  };
  let severity = r.severity === "MODERATE" ? "MEDIUM" : r.severity;
  count[severity] = (count[severity] ?? 0) + 1;
  counts.set(r.tool, count);
}
console.table(Object.fromEntries(counts));
const report = [
  "# Local security review",
  "",
  ...jobs.map(
    (j) =>
      "- " +
      j.job +
      " gate **" +
      j.gate +
      "** · " +
      Object.entries(j.checks)
        .map(
          ([n, v]) => n + " " + (v.status === "ran" ? v.count : "INCOMPLETE"),
        )
        .join(", "),
  ),
  "",
  "Counts are scanner rows. The same advisory can appear more than once.",
  "",
  "| Source | Identifier | Component | Installed | Severity | Fixed | Recommendation |",
  "|---|---|---|---|---|---|---|",
];
for (const row of rows) {
  const cells = [
    row.tool,
    row.id,
    row.package,
    row.version,
    row.severity,
    row.fix || "—",
    row.action,
  ];
  report.push(
    "| " +
      cells
        .map((s) => String(s).replace(/[^A-Za-z0-9@_ .:+/—,-]/g, ""))
        .join(" | ") +
      " |",
  );
}
fs.writeFileSync(root + "/review.md", report.join("\n") + "\n");
if (jobs.some((j) => j.gate !== "passed")) process.exitCode = 1;
