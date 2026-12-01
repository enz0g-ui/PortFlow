const { readFileSync, existsSync } = require("node:fs");
const { resolve } = require("node:path");

function loadDotenv(file) {
  const p = resolve(__dirname, file);
  if (!existsSync(p)) return {};
  const out = {};
  for (const raw of readFileSync(p, "utf-8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

const dotenv = {
  ...loadDotenv(".env"),
  ...loadDotenv(".env.production"),
  ...loadDotenv(".env.local"),
};

// Dossier de build servi (écrit par scripts/deploy.sh). Sans ce fichier : .next.
const activePath = resolve(__dirname, ".next-active");
const distDir = existsSync(activePath) ? readFileSync(activePath, "utf-8").trim() : ".next";

module.exports = {
  apps: [
    {
      name: "port-flow-web",
      script: "node_modules/next/dist/bin/next",
      args: "start",
      instances: 1,
      exec_mode: "fork",
      env: {
        ...dotenv,
        NODE_ENV: "production",
        PORT: 3000,
        NEXT_DIST_DIR: distDir || ".next",
      },
      // 2G : valeur de prod depuis longtemps (modif locale du serveur, reportee ici le 24/10/2026).
      max_memory_restart: "2G",
      // Horodate chaque ligne des logs PM2 (diagnostic des reconnexions AIS).
      time: true,
      autorestart: true,
      watch: false,
    },
  ],
};
