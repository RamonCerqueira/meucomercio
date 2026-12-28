param([Parameter(Mandatory)][int]$Code,[Parameter(Mandatory)][string]$Version)
$ErrorActionPreference='Stop'
Push-Location $PSScriptRoot
try {
$dir=Join-Path $env:LOCALAPPDATA 'GenioPlay\MeuComercio\signing'
New-Item -ItemType Directory -Path $dir -Force | Out-Null
$vault=Join-Path $dir 'android.dpapi'
$key=Join-Path $dir 'release.p12'
$tool=Join-Path $env:JAVA_HOME 'bin\keytool.exe'
$sign=Join-Path $env:ANDROID_HOME 'build-tools\35.0.0\apksigner.bat'
$out=Join-Path $PSScriptRoot '..\dist\MeuComercio.apk'
function Test-Exit {if ($LASTEXITCODE -ne 0){throw "Falha na etapa de compilação ou assinatura ($LASTEXITCODE)"}}
if(!(Test-Path $vault) -or !(Test-Path $key)){throw 'Recupere a chave original antes de publicar.'}
node prepare.mjs $Code
Test-Exit
node node_modules/@capacitor/cli/bin/capacitor sync android
Test-Exit
Push-Location android
try {
 & .\gradlew.bat --max-workers=2 :app:assembleRelease "-PmcCode=$Code" "-PmcVersion=$Version"
 Test-Exit
} finally {Pop-Location}
$protected=Get-Content -LiteralPath $vault | ConvertTo-SecureString
try {
 $env:MC_KEY_PASS=[Net.NetworkCredential]::new('',$protected).Password
 & $sign sign --ks $key --ks-pass env:MC_KEY_PASS --ks-key-alias meucomercio --out $out android/app/build/outputs/apk/release/app-release-unsigned.apk
 Test-Exit
} finally {Remove-Item Env:\MC_KEY_PASS -ErrorAction SilentlyContinue}
$cert=& $sign verify --print-certs $out
Test-Exit
if(!($cert -match 'certificate SHA-256 digest: 579af62c45d1526006a639efa752319669bde9caebfe97dbdbd8679f6a5f9478$')){throw 'Assinatura diferente da original'}
$info=& (Join-Path $env:ANDROID_HOME 'build-tools\35.0.0\aapt.exe') dump badging $out
Test-Exit
if(!$info[0].Contains("name='br.com.genioplay.meucomercio' versionCode='$Code' versionName='$Version'")){throw 'Identificador ou versão divergente'}
Get-FileHash -LiteralPath $out -Algorithm SHA256
} finally {Pop-Location}
