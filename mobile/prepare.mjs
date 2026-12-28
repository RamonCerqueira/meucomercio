import {
  cpSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  rmSync,
} from "node:fs";
import { fileURLToPath } from "node:url";
process.chdir(fileURLToPath(new URL(".", import.meta.url)));
const code = Number(process.argv[2]);
if (!Number.isSafeInteger(code) || code < 2) throw Error("Versão inválida");
const root = "../dist/android-web";
const page = readFileSync(root + "/index.html", "utf8").replace(
  "<html ",
  '<html data-android-code="' + code + '" ',
);
if (!page.includes("data-android-code=")) throw Error("HTML inválido");
if (!page.includes("/_next/static/"))
  throw Error("Compile a interface primeiro");
rmSync("www/_next", { recursive: true, force: true });
mkdirSync("www", { recursive: true });
cpSync(root + "/static", "www/_next/static", { recursive: true });
for (const icon of [192, 512])
  cpSync("../public/loja-" + icon + ".png", "www/loja-" + icon + ".png");
cpSync(root + "/manifest.webmanifest", "www/manifest.webmanifest");
writeFileSync(
  "www/index.html",
  page.replace(
    "</body>",
    `<script>window.print=()=>window.Capacitor.Plugins.StorePrint.print().catch(()=>alert('Impressão indisponível. Verifique o serviço de impressão do Android.'))</script></body>`,
  ),
);
