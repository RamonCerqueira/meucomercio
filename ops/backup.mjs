import { execFileSync, spawn } from "node:child_process";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import {
  mkdirSync,
  readFileSync,
  renameSync,
  createWriteStream,
  appendFileSync,
  unlinkSync,
} from "node:fs";
import { pipeline } from "node:stream/promises";
import { once } from "node:events";
import { join } from "node:path";
const dir = "E:/Backups/GenioPlay";
mkdirSync(dir, { recursive: true });
process.chdir(dir);
const ssh = join(process.env.ProgramFiles, "Git/usr/bin/ssh.exe");
const args = [
  "-o",
  "BatchMode=yes",
  "-o",
  "StrictHostKeyChecking=yes",
  "-o",
  "ConnectTimeout=20",
  "-o",
  "ServerAliveInterval=20",
  "root@153.75.244.238",
];
const key = execFileSync(
  "powershell.exe",
  [
    "-NoProfile",
    "-NonInteractive",
    "-Command",
    "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Security; $p='E:/Backups/GenioPlay/key.dpapi'; if(!(Test-Path $p)){if(Get-ChildItem *.enc){throw 'Chave ausente'}; $b=New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [IO.File]::WriteAllBytes($p,[Security.Cryptography.ProtectedData]::Protect($b,$null,'CurrentUser'))}; $b=[Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($p),$null,'CurrentUser'); [Console]::OpenStandardOutput().Write($b,0,32)",
  ],
  { windowsHide: true },
);
if (key.length !== 32) throw Error("DPAPI");
function verify(file, db) {
  const data = readFileSync(file);
  const c = createDecipheriv("aes-256-gcm", key, data.subarray(0, 12));
  c.setAAD(Buffer.from(db));
  c.setAuthTag(data.subarray(-16));
  const dump = Buffer.concat([c.update(data.subarray(12, -16)), c.final()]);
  if (dump.toString("ascii", 0, 5) !== "PGDMP") throw Error("Formato");
  const name = "restore_check_" + randomBytes(10).toString("hex");
  const command =
    "set -e; sudo -u postgres createdb -T template0 " +
    name +
    "; trap 'sudo -u postgres dropdb " +
    name +
    "' EXIT; sudo -u postgres pg_restore --no-owner --no-acl --exit-on-error -d " +
    name +
    "; sudo -u postgres psql -XAt -d " +
    name +
    " -c \"select count(*) from pg_tables where schemaname='public'\"";
  const tables = Number(
    execFileSync(ssh, [...args, command], {
      input: dump,
      windowsHide: true,
      timeout: 900000,
    }),
  );
  if (!(tables > 0)) throw Error("Sem tabelas");
  console.log(db, tables, "tabelas restauradas");
}
for (const db of ["meucomercio", "genioplay_portal"]) {
  const file =
    db + "-" + new Date().toISOString().replaceAll(":", "-") + ".enc";
  const tmp = file + ".partial";
  try {
    if (process.argv[2] === "verify") {
      verify(process.argv[db === "meucomercio" ? 3 : 4], db);
      continue;
    }
    const iv = randomBytes(12);
    const c = createCipheriv("aes-256-gcm", key, iv);
    c.setAAD(Buffer.from(db));
    const out = createWriteStream(tmp, { flags: "wx" });
    out.write(iv);
    const child = spawn(
      ssh,
      [...args, "sudo -u postgres pg_dump -Fc --no-owner --no-acl " + db],
      { stdio: ["ignore", "pipe", "inherit"], windowsHide: true },
    );
    const [[code]] = await Promise.all([
      once(child, "close"),
      pipeline(child.stdout, c, out),
    ]);
    if (code !== 0) throw Error("pg_dump");
    appendFileSync(tmp, c.getAuthTag());
    verify(tmp, db);
    renameSync(tmp, file);
    appendFileSync("status.log", file + " OK\n");
  } catch (e) {
    try {
      unlinkSync(tmp);
    } catch {}
    appendFileSync("status.log", file + " ERRO\n");
    console.error(db, e.message.slice(0, 120));
    process.exitCode = 1;
  }
}
