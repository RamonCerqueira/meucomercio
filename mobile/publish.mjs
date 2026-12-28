import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  rmSync,
  copyFileSync,
  appendFileSync,
  existsSync,
} from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

process.chdir(fileURLToPath(new URL("../", import.meta.url)));
mkdirSync("dist", { recursive: true });
mkdirSync("releases", { recursive: true });
const host = "root@153.75.244.238",
  root = "/var/www/meucomercio";
const base = "https://meucomercio.genioplay.com.br/android/";
const gitBin = join(process.env.ProgramFiles, "Git/usr/bin");
const options = [
  "-o",
  "StrictHostKeyChecking=yes",
  "-o",
  "BatchMode=yes",
  "-o",
  "ConnectTimeout=20",
  "-o",
  "ServerAliveInterval=20",
];
function run(bin, args, opts = {}) {
  return execFileSync(bin, args, {
    windowsHide: true,
    maxBuffer: 128 * 1024 * 1024,
    timeout: 180000,
    ...opts,
  });
}
function ssh(command) {
  return run(join(gitBin, "ssh.exe"), [
    ...options,
    host,
    "set -e; cd " + root + "; " + command,
  ]);
}
function log(s) {
  console.log(s);
  appendFileSync(
    "releases/android.log",
    new Date().toISOString() + " " + s + "\n",
  );
}
const hash = (b) => createHash("sha256").update(b).digest("hex");
async function publish() {
  const [build, revision, raw] = ssh(
    "cat .next/BUILD_ID; echo; git rev-parse HEAD; cat releases/current/version.json",
  )
    .toString()
    .trim()
    .split(/\r?\n/);
  const prev = JSON.parse(raw);
  if (
    !/^[\w-]+$/.test(build) ||
    !/^\w{40}$/.test(revision) ||
    !Number.isSafeInteger(prev.code) ||
    prev.code < 1
  )
    throw Error("Estado da VPS inválido");
  if (prev.build === build) {
    const response = await fetch(base + "version.json", {
      cache: "no-store",
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok || (await response.json()).sha256 !== prev.sha256)
      throw Error("Metadados públicos divergentes");
    console.log("Versão atual " + prev.version);
    return;
  }
  if (process.argv.includes("--check")) throw Error("Nova compilação pendente");
  const code = prev.code + 1,
    version = "1." + (code - 1);
  log("Preparando " + version + " para " + build);
  if (!existsSync("mobile/node_modules/@capacitor/android"))
    throw Error("Execute npm ci --prefix mobile");
  // Only web assets come from production. No downloaded build scripts run here.
  const archive = ssh(
    "cd .next; tar -czf - static server/app/index.html server/app/manifest.webmanifest.body",
  );
  const staging = "dist/android-web";
  rmSync(staging, { force: true, recursive: true });
  mkdirSync(staging);
  run(
    join(process.env.SystemRoot, "System32/tar.exe"),
    ["-xzf", "-", "-C", staging],
    { input: archive },
  );
  copyFileSync(staging + "/server/app/index.html", staging + "/index.html");
  copyFileSync(
    staging + "/server/app/manifest.webmanifest.body",
    staging + "/manifest.webmanifest",
  );
  const html = readFileSync(staging + "/index.html", "utf8");
  for (const [, p] of html.matchAll(
    /(?:href|src)="\/_next\/(static\/[^"?]+)"/g,
  )) {
    if (!existsSync(staging + "/" + p)) throw Error("Recurso ausente " + p);
  }
  run(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-ExecutionPolicy",
      "RemoteSigned",
      "-File",
      "mobile/release.ps1",
      "-Code",
      String(code),
      "-Version",
      version,
    ],
    {
      stdio: "inherit",
      timeout: 1800000,
      env: {
        ...process.env,
        JAVA_HOME:
          process.env.MC_JAVA_HOME ||
          join(
            process.env.ProgramFiles,
            "Eclipse Adoptium/jdk-21.0.5.11-hotspot",
          ),
        ANDROID_HOME:
          process.env.ANDROID_HOME ||
          join(process.env.LOCALAPPDATA, "Android/Sdk"),
      },
    },
  );
  const apk = "dist/MeuComercio.apk",
    data = readFileSync(apk),
    sha256 = hash(data);
  const metadata = {
    code,
    version,
    bytes: data.length,
    sha256,
    build,
    revision,
  };
  writeFileSync("dist/version.json", JSON.stringify(metadata) + "\n");
  const temp = "releases/pending-" + randomUUID();
  ssh("mkdir " + temp);
  run(join(gitBin, "scp.exe"), [
    ...options,
    apk,
    "dist/version.json",
    host + ":" + root + "/" + temp + "/",
  ]);
  ssh(
    'exec 9>releases/.lock; flock -x 9; test "$(cat .next/BUILD_ID)" = ' +
      build +
      '; test "$(readlink releases/current)" = ' +
      prev.code +
      '; echo "' +
      sha256 +
      "  " +
      temp +
      '/MeuComercio.apk" | sha256sum -c -; chmod 755 ' +
      temp +
      "; chmod 644 " +
      temp +
      "/*; mv -T " +
      temp +
      " releases/" +
      code +
      "; ln -s " +
      code +
      " " +
      temp +
      "; mv -Tf " +
      temp +
      " releases/current",
  );
  copyFileSync(apk, "releases/MeuComercio-" + version + ".apk");
  const response = await fetch(base + "MeuComercio.apk", {
    cache: "no-store",
    signal: AbortSignal.timeout(90000),
  });
  if (
    !response.ok ||
    hash(Buffer.from(await response.arrayBuffer())) !== sha256
  )
    throw Error("Verifique o download público");
  log("Publicado " + JSON.stringify(metadata));
}
try {
  await publish();
} catch (error) {
  log("Falha: " + error.message.slice(0, 350));
  process.exitCode = 1;
}
