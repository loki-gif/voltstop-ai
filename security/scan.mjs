// Node 24+ and Docker. Never mount the working directory or the Docker socket.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const job = process.argv[2];
if (!["secrets", "static", "dependencies", "infra"].includes(job))
  throw Error("unknown scan");
fs.mkdirSync("tmp", { recursive: true });
const tmp = fs.mkdtempSync(path.resolve("tmp", job + "-"));
const src = path.join(tmp, "src");
const output = path.resolve("tmp", "security", job);
fs.mkdirSync(src);
fs.mkdirSync(output, { recursive: true });
const report = { job, checks: {}, severity: {}, findings: [] };
let failed = false;
function run(cmd, args, ok = [0]) {
  const result = spawnSync(cmd, args, {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    timeout: 900000,
  });
  if (!ok.includes(result.status))
    throw Error(cmd + " exited " + result.status);
  return result.stdout;
}
const git = (...args) => run("git", args);
const docker = (...args) => run("docker", ["run", "--rm", ...args]);
const parse = (data) => JSON.parse(data);
const read = (f) => parse(fs.readFileSync(f, "utf8"));
const paths = git(
  "ls-files",
  "-z",
  "--cached",
  "--others",
  "--exclude-standard",
)
  .split("\0")
  .filter(Boolean);
for (const f of paths) {
  if (/(^|\/)\.env(?!\.example$)(\.|$)|\.(pem|key|pfx)$|(^|\/)\.npmrc$/.test(f))
    throw Error("Prohibited repository file");
  if (!fs.existsSync(f)) continue;
  if (!fs.lstatSync(f).isFile() || fs.realpathSync(f) !== path.resolve(f))
    throw Error("Unsafe path");
  fs.mkdirSync(path.dirname(path.join(src, f)), { recursive: true });
  fs.copyFileSync(f, path.join(src, f));
}
function finding(tool, id, pkg, version, severity, fix = "", location = "") {
  severity = severity.toUpperCase();
  report.severity[severity] = (report.severity[severity] ?? 0) + 1;
  report.findings.push({
    tool,
    id,
    package: pkg,
    version,
    severity,
    fix,
    location,
    action: fix ? "Review and upgrade" : "Review upstream and mitigate",
  });
  if (["HIGH", "CRITICAL", "ERROR"].includes(severity) || tool === "pip-audit")
    failed = true;
}
function check(name, fn) {
  const start = report.findings.length;
  try {
    fn();
    report.checks[name] = {
      status: "ran",
      count: report.findings.length - start,
    };
  } catch (e) {
    failed = true;
    report.checks[name] = { status: "failed to run" };
    console.error(name, "incomplete", e.name);
  }
}
const mount = ["-v", src + ":/src:ro", "-w", "/src"];
const trivy = "aquasec/trivy:0.77.0";
function trivyScan(mode, ...args) {
  const json = parse(
    docker(
      ...mount,
      "-v",
      "voltstop-trivy:/root/.cache",
      ...args,
      "--entrypoint",
      "trivy",
      trivy,
      mode,
      "--format",
      "json",
      ...(mode === "config" ? [] : ["--no-progress", "--scanners", "vuln"]),
      ...(mode === "image" ? ["--input", "/image.tar"] : ["."]),
    ),
  );
  for (const item of json.Results ?? []) {
    for (const v of item.Vulnerabilities ?? [])
      finding(
        "trivy-" + mode,
        v.VulnerabilityID,
        v.PkgName,
        v.InstalledVersion,
        v.Severity,
        v.FixedVersion,
      );
    for (const v of item.Misconfigurations ?? [])
      finding(
        "trivy-config",
        v.ID,
        item.Target,
        "",
        v.Severity,
        "",
        String(v.CauseMetadata?.StartLine ?? ""),
      );
  }
}
if (job === "secrets") {
  check("policy", () => {
    git("check-ignore", ".env");
    git("check-ignore", "apps/mobile/.env.local");
    if (
      /^[A-Z_]*(?:PASSWORD|TOKEN|SECRET|KEY)=.+/m.test(
        fs.readFileSync(".env.example", "utf8"),
      )
    )
      throw Error();
  });
  for (const name of ["working", "index", "history"])
    check(name, () => {
      const index = path.join(tmp, "index");
      if (name === "index")
        git(
          "checkout-index",
          "--all",
          "--prefix=" + index.replaceAll("\\", "/") + "/",
        );
      const history = name === "history";
      const args = [
        "run",
        "--rm",
        ...mount,
        "-v",
        path.resolve("security/gitleaks.toml") + ":/rules.toml:ro",
      ];
      if (history)
        args.push(
          "-v",
          path.resolve(".git") + ":/repo/.git:ro",
          "-e",
          "GIT_CONFIG_COUNT=1",
          "-e",
          "GIT_CONFIG_KEY_0=safe.directory",
          "-e",
          "GIT_CONFIG_VALUE_0=/repo",
        );
      if (name === "index") args.push("-v", index + ":/index:ro");
      args.push(
        "zricethezav/gitleaks:v8.30.1",
        history ? "git" : "dir",
        "--config=/rules.toml",
        "--redact=100",
        "--no-banner",
        "--report-format=json",
        "--report-path=-",
        "--exit-code=0",
        ...(history
          ? ["--log-opts=--all", "/repo"]
          : [name === "index" ? "/index" : "/src"]),
      );
      for (const v of parse(run("docker", args)) ?? []) {
        if (
          history &&
          v.Commit === "a1d91d50f217aa56ba7f52dfa8fe1263532b06de" &&
          v.File === ".env.example" &&
          v.StartLine === 38 &&
          v.RuleID === "generic-api-key"
        ) {
          report.reviewed = [
            "Historical empty AI_API_KEY at a1d91d5 .env.example line 38",
          ];
          continue;
        }
        finding("gitleaks", v.RuleID, name, "", "HIGH");
      }
    });
}
if (job === "static" || job === "dependencies")
  check("audit-image", () =>
    run("docker", [
      "build",
      "-q",
      "-t",
      "voltstop-audit:local",
      path.join(src, "security"),
    ]),
  );
if (job === "static") {
  check("bandit", () => {
    const data = parse(
      docker(
        ...mount,
        "voltstop-audit:local",
        "bandit",
        "--exit-zero",
        "-r",
        "backend",
        "-c",
        "security/bandit.yml",
        "-f",
        "json",
      ),
    );
    if (data.errors.length) throw Error();
    for (const v of data.results)
      finding(
        "bandit",
        v.test_id,
        v.filename,
        "",
        v.issue_severity,
        "",
        String(v.line_number),
      );
  });
  check("semgrep", () => {
    const data = parse(
      docker(
        ...mount,
        "-e",
        "SEMGREP_SEND_METRICS=off",
        "semgrep/semgrep:1.189.0",
        "semgrep",
        "scan",
        "--metrics=off",
        "--disable-version-check",
        "--jobs=2",
        "--config=security/semgrep.yml",
        "--json",
        "--no-git-ignore",
        ".",
      ),
    );
    if (data.errors.length || !data.paths.scanned.length) throw Error();
    report.files = data.paths.scanned.length;
    for (const v of data.results)
      finding(
        "semgrep",
        v.check_id,
        v.path,
        "",
        v.extra.severity,
        "",
        String(v.start.line),
      );
  });
}
if (job === "dependencies") {
  check("pip-audit", () => {
    const data = parse(
      run(
        "docker",
        [
          "run",
          "--rm",
          ...mount,
          "voltstop-audit:local",
          "pip-audit",
          "--no-deps",
          "--disable-pip",
          "-r",
          "backend/requirements.lock",
          "-f",
          "json",
        ],
        [0, 1],
      ),
    );
    if (
      !data.dependencies.length ||
      data.dependencies.some((d) => d.skip_reason)
    )
      throw Error();
    for (const d of data.dependencies)
      for (const v of d.vulns)
        finding(
          "pip-audit",
          v.id,
          d.name,
          d.version,
          "UNKNOWN",
          v.fix_versions.join(","),
        );
  });
  check("npm", () => {
    const cli =
      process.platform === "win32"
        ? [
            process.execPath,
            [
              path.join(
                path.dirname(process.execPath),
                "node_modules/npm/bin/npm-cli.js",
              ),
            ],
          ]
        : ["npm", []];
    const data = parse(
      run(
        cli[0],
        [...cli[1], "audit", "--json", "--package-lock-only"],
        [0, 1],
      ),
    );
    const lock = read("package-lock.json");
    report.npmCounts = data.metadata.vulnerabilities;
    for (const [pkg, d] of Object.entries(data.vulnerabilities)) {
      if (["high", "critical"].includes(d.severity)) failed = true;
      for (const v of d.via.filter((x) => typeof x === "object"))
        for (const node of d.nodes)
          finding(
            "npm",
            v.url.split("/").pop(),
            pkg,
            lock.packages[node]?.version,
            v.severity,
            d.fixAvailable?.name === pkg ? d.fixAvailable.version : "",
          );
    }
  });
  check("filesystem", () => {
    fs.copyFileSync(
      path.join(src, "backend/requirements.lock"),
      path.join(src, "backend/requirements.txt"),
    );
    trivyScan("fs");
  });
}
if (job === "infra") {
  check("compose", () => {
    // Inspect only a filtered checkout, using disposable substitutions.
    const envfile = path.join(tmp, "compose.test");
    fs.writeFileSync(
      envfile,
      [
        "POSTGRES_PASSWORD",
        "APP_PASSWORD",
        "CDC_PASSWORD",
        "CORE_SERVICE_TOKEN",
      ]
        .map((k) => k + "=" + crypto.randomUUID())
        .join("\n") +
        "\nLAN_IP=192.168.1.50\nEXPO_PUBLIC_API_URL=http://192.168.1.50:8000\n",
    );
    for (const mobile of [false, true]) {
      const args = [
        "compose",
        "--profile",
        "monitoring",
        "--env-file",
        envfile,
        "-f",
        path.join(src, "compose.yaml"),
      ];
      if (mobile) args.push("-f", path.join(src, "compose.lan.yaml"));
      const { services } = parse(
        run("docker", [...args, "config", "--format", "json"]),
      );
      for (const [service, s] of Object.entries(services)) {
        const python = [
          "bff",
          "mobile-bff",
          "worker",
          "core",
          "setup",
        ].includes(service);
        const bff = ["bff", "mobile-bff"].includes(service);
        if (
          s.privileged ||
          s.network_mode === "host" ||
          s.cap_add?.length ||
          s.image.endsWith(":latest") ||
          s.volumes?.some((x) => x.source?.includes("docker.sock"))
        )
          finding("compose", "runtime", service, "", "HIGH");
        if (!bff && s.environment?.AI_API_KEY !== undefined)
          finding("compose", "provider-exposure", service, "", "HIGH");
        if (
          python &&
          (!s.cap_drop?.includes("ALL") ||
            !s.security_opt?.some((x) => x.startsWith("no-new-privileges")))
        )
          finding("compose", "privileges", service, "", "HIGH");
        const expected = bff
          ? 8000
          : new Map([
              ["prometheus", 9090],
              ["alertmanager", 9093],
              ["grafana", 3000],
            ]).get(service);
        for (const port of s.ports ?? [])
          if (
            !expected ||
            port.target !== expected ||
            Number(port.published) !== expected ||
            port.host_ip !==
              (service === "mobile-bff" ? "192.168.1.50" : "127.0.0.1")
          )
            finding("compose", "published-port", service, "", "HIGH");
      }
    }
  });
  check("config", () => trivyScan("config"));
  check("image", () => {
    run("docker", [
      "build",
      "-q",
      "-t",
      "voltstop-review:local",
      path.join(src, "backend"),
    ]);
    const tar = path.join(tmp, "image.tar");
    run("docker", ["save", "-o", tar, "voltstop-review:local"]);
    try {
      trivyScan("image", "-v", tar + ":/image.tar:ro");
    } finally {
      fs.unlinkSync(tar);
    }
  });
}
report.gate = failed ? "failed" : "passed";
fs.writeFileSync(
  path.join(output, "summary.json"),
  JSON.stringify(report, null, 2),
);
console.log(job, report.checks, report.severity, report.gate);
if (failed) process.exitCode = 1;
