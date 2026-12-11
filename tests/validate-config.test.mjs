import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const ROOT = path.resolve(import.meta.dirname, "..");

function readText(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

function collectPrometheusDatasourceUids(node, uids = []) {
  if (!node || typeof node !== "object") return uids;
  if (Array.isArray(node)) {
    for (const item of node) collectPrometheusDatasourceUids(item, uids);
    return uids;
  }
  if (
    node.datasource &&
    typeof node.datasource === "object" &&
    node.datasource.type === "prometheus"
  ) {
    uids.push(node.datasource.uid);
  }
  for (const val of Object.values(node)) {
    collectPrometheusDatasourceUids(val, uids);
  }
  return uids;
}

test("required infrastructure and documentation files exist", () => {
  const requiredFiles = [
    ".env.example",
    ".gitignore",
    "README.md",
    "docker-compose.yml",
    "docs/architecture.png",
    "prometheus/prometheus.yml",
    "prometheus/alert.rules.yml",
    "grafana/provisioning/datasources/datasource.yml",
    "grafana/provisioning/dashboards/dashboards.yml",
    "grafana/dashboards/infrastructure-overview.json",
    "grafana/dashboards/docker-monitoring.json",
    "grafana/dashboards/alerts-health.json",
    "sample-app/Dockerfile",
    "sample-app/index.html",
    "sample-app/nginx.conf",
  ];

  for (const relPath of requiredFiles) {
    const abs = path.join(ROOT, relPath);
    assert.equal(fs.existsSync(abs), true, `Missing required file: ${relPath}`);
    assert.ok(fs.statSync(abs).size > 0, `File is empty: ${relPath}`);
  }
});

test("gitignore protects .env files and secrets while preserving .env.example", () => {
  const gitignore = readText(".gitignore");
  for (const rule of [".env", ".env.*", "!.env.example", "prometheus_data/", "grafana_data/", "*.key", "*.pem"]) {
    assert.ok(gitignore.includes(rule), `.gitignore missing required rule: ${rule}`);
  }
});

test("docker-compose.yml externalizes Grafana password and uses .env placeholders", () => {
  const compose = readText("docker-compose.yml");
  assert.match(
    compose,
    /GF_SECURITY_ADMIN_PASSWORD=\$\{GF_SECURITY_ADMIN_PASSWORD:\?/,
    "GF_SECURITY_ADMIN_PASSWORD must require an explicit env variable without a hardcoded default"
  );
  assert.match(compose, /GF_SECURITY_ADMIN_USER=\$\{GF_SECURITY_ADMIN_USER:-admin\}/);
  assert.match(compose, /GF_SERVER_ROOT_URL=http:\/\/localhost:\$\{GRAFANA_PORT:-3001\}/);
  assert.match(readText(".env.example"), /^GF_SECURITY_ADMIN_PASSWORD=.+/m);
});

test("README.md documents .env setup without exposing hardcoded credentials", () => {
  const readme = readText("README.md");
  assert.match(readme, /\.env\.example/);
  assert.match(readme, /GF_SECURITY_ADMIN_PASSWORD/);
  assert.doesNotMatch(readme, /Password:\s*`[^`]+`/i);
});

test("Grafana dashboards are valid JSON and match provisioned prometheus datasource UID", () => {
  const datasourceCfg = readText("grafana/provisioning/datasources/datasource.yml");
  const uidMatch = datasourceCfg.match(/uid:\s*([a-zA-Z0-9_-]+)/);
  assert.ok(uidMatch, "datasource.yml must declare a uid");
  const expectedUid = uidMatch[1];

  const expectedPanels = {
    "grafana/dashboards/infrastructure-overview.json": 12,
    "grafana/dashboards/docker-monitoring.json": 9,
    "grafana/dashboards/alerts-health.json": 11,
  };

  for (const [relPath, minPanels] of Object.entries(expectedPanels)) {
    const parsed = JSON.parse(readText(relPath));
    const metricPanels = parsed.panels.filter((p) => p.type !== "row");
    assert.equal(metricPanels.length, minPanels, `${relPath} metric panel count mismatch`);
    const uids = collectPrometheusDatasourceUids(parsed);
    assert.ok(uids.length > 0, `${relPath} should reference prometheus datasources`);
    for (const uid of uids) {
      assert.equal(uid, expectedUid, `${relPath} has mismatched datasource uid: ${uid}`);
    }
  }
});

test("Prometheus scrape config and alert rules define expected jobs and rule groups", () => {
  const promCfg = readText("prometheus/prometheus.yml");
  assert.match(promCfg, /scrape_interval:\s*5s/);
  assert.match(promCfg, /alert\.rules\.yml/);
  for (const target of ["prometheus:9090", "node-exporter:9100", "cadvisor:8080"]) {
    assert.ok(promCfg.includes(target), `prometheus.yml missing target ${target}`);
  }

  const alertCfg = readText("prometheus/alert.rules.yml");
  for (const group of ["host_alerts", "container_alerts", "prometheus_alerts"]) {
    assert.ok(alertCfg.includes(`- name: ${group}`), `Missing alert group: ${group}`);
  }
  const alertMatches = alertCfg.match(/^\s*-\s+alert:/gm) || [];
  assert.equal(alertMatches.length, 13, "Expected 13 alert rules in alert.rules.yml");
});

test("sample-app uses IPv4 loopback healthcheck and defines Nginx health endpoints", () => {
  const dockerfile = readText("sample-app/Dockerfile");
  const nginxConf = readText("sample-app/nginx.conf");
  assert.match(dockerfile, /http:\/\/127\.0\.0\.1\//);
  assert.ok(nginxConf.includes("location /health"));
  assert.ok(nginxConf.includes("location /nginx_status"));
});

test("docker compose config validates interpolation with .env.example and fails fast without password", () => {
  execFileSync("docker", ["compose", "--env-file", ".env.example", "config", "--quiet"], {
    cwd: ROOT,
    stdio: "pipe",
  });

  const cleanEnv = { ...process.env };
  delete cleanEnv.GF_SECURITY_ADMIN_PASSWORD;
  assert.throws(
    () =>
      execFileSync("docker", ["compose", "config", "--quiet"], {
        cwd: ROOT,
        env: cleanEnv,
        stdio: "pipe",
      }),
    /GF_SECURITY_ADMIN_PASSWORD/
  );
});
