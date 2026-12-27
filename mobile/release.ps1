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
node prepare.mjs
Test-Exit
node node_modules/@capacitor/cli/bin/capacitor sync android
Test-Exit
Push-Location android
try {
 & .\gradlew.bat --max-workers=2 :app:assembleRelease
 Test-Exit
} finally {Pop-Location}
if (!(Test-Path $vault)){
 if(Test-Path $key){throw 'Recupere a senha da chave existente.'}
 $bytes=New-Object byte[] 32
 [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
 ConvertTo-SecureString ([Convert]::ToBase64String($bytes)) -AsPlainText -Force | ConvertFrom-SecureString | Set-Content -LiteralPath $vault
}
$protected=Get-Content -LiteralPath $vault | ConvertTo-SecureString
try {
 $env:MC_KEY_PASS=[Net.NetworkCredential]::new('',$protected).Password
 if(!(Test-Path $key)){
 & $tool -genkeypair -storetype PKCS12 -keystore $key -storepass:env MC_KEY_PASS -keyalg RSA -keysize 3072 -validity 10000 -alias meucomercio -dname 'CN=Meu Comercio, O=GenioPlay, C=BR'
 Test-Exit
 }
 & $sign sign --ks $key --ks-pass env:MC_KEY_PASS --ks-key-alias meucomercio --out $out android/app/build/outputs/apk/release/app-release-unsigned.apk
 Test-Exit
} finally {Remove-Item Env:\MC_KEY_PASS -ErrorAction SilentlyContinue}
& $sign verify --verbose $out
Test-Exit
Get-FileHash -LiteralPath $out -Algorithm SHA256
} finally {Pop-Location}
