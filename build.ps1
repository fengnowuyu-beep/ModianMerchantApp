# 摩点·听枫商家版 Android APK 一键构建、对齐、签名与验签脚本
# 仅复用本机既有 D:\Tools\dsh-android 工具链，不向 C 盘安装任何依赖。
# 签名密钥读取优先级：
#   1. 环境变量 MODIAN_KS_PATH / MODIAN_KS_ALIAS / MODIAN_KS_PASS
#   2. 本地未入库配置 keystore/signing.local.json（供维护者打正式 Release 包）
#   3. 自动生成未入库的本地测试密钥 keystore/debug-local.jks（供开源克隆者直接编译自测）
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

$VersionCode = 5
$VersionName = "1.2.1"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$JdkBin = if ($env:JAVA_HOME -and (Test-Path "$env:JAVA_HOME\bin\javac.exe")) { "$env:JAVA_HOME\bin" } else { "D:\Tools\dsh-android\jdk\bin" }
$SdkRoot = if ($env:ANDROID_SDK_ROOT -and (Test-Path "$env:ANDROID_SDK_ROOT\platforms")) { $env:ANDROID_SDK_ROOT } elseif ($env:ANDROID_HOME -and (Test-Path "$env:ANDROID_HOME\platforms")) { $env:ANDROID_HOME } else { "D:\Tools\dsh-android\sdk" }
$BuildTools = "$SdkRoot\build-tools\35.0.0"
$AndroidJar = "$SdkRoot\platforms\android-35\android.jar"

$Aapt2 = "$BuildTools\aapt2.exe"
$D8 = "$BuildTools\d8.bat"
$ZipAlign = "$BuildTools\zipalign.exe"
$ApkSigner = "$BuildTools\apksigner.bat"
$Javac = "$JdkBin\javac.exe"
$Keytool = "$JdkBin\keytool.exe"
$JarExe = "$JdkBin\jar.exe"
$PythonCmd = Get-Command python -ErrorAction SilentlyContinue
$Python = if ($PythonCmd) { $PythonCmd.Source } else { "E:\Software\Python310\python.exe" }

foreach ($tool in @($Aapt2, $D8, $ZipAlign, $ApkSigner, $Javac, $Keytool, $JarExe, $AndroidJar, $Python)) {
    if (-not (Test-Path $tool)) {
        throw "缺少构建工具或库: $tool"
    }
}

$BuildDir = Join-Path $Root "build"
$DistDir = Join-Path $Root "dist"
$KeystoreDir = Join-Path $Root "keystore"
$SigningConfigPath = Join-Path $KeystoreDir "signing.local.json"
$OutApk = Join-Path $DistDir "ModianMerchant-v$VersionName.apk"

if (Test-Path $BuildDir) { Remove-Item -Recurse -Force $BuildDir }
New-Item -ItemType Directory -Force -Path "$BuildDir\gen", "$BuildDir\classes", "$BuildDir\dex", $DistDir, $KeystoreDir | Out-Null

# 1. 解析签名密钥配置（无硬编码正式私钥密码）
$KeystorePath = ""
$KeyAlias = ""
$StorePass = ""
$KeyPass = ""

if ($env:MODIAN_KS_PATH -and $env:MODIAN_KS_ALIAS -and $env:MODIAN_KS_PASS) {
    $KeystorePath = $env:MODIAN_KS_PATH
    $KeyAlias = $env:MODIAN_KS_ALIAS
    $StorePass = $env:MODIAN_KS_PASS
    $KeyPass = if ($env:MODIAN_KEY_PASS) { $env:MODIAN_KEY_PASS } else { $env:MODIAN_KS_PASS }
    Write-Host "[1/7] 使用环境变量指定的签名密钥: $KeystorePath" -ForegroundColor Cyan
} elseif (Test-Path $SigningConfigPath) {
    $cfg = Get-Content -Raw -Encoding UTF8 $SigningConfigPath | ConvertFrom-Json
    $candidate = Join-Path $KeystoreDir $cfg.keystoreFile
    if (Test-Path $candidate) {
        $KeystorePath = $candidate
        $KeyAlias = $cfg.keyAlias
        $StorePass = $cfg.storePass
        $KeyPass = $cfg.keyPass
        Write-Host "[1/7] 使用本地私有正式签名密钥: $($cfg.keystoreFile)" -ForegroundColor Cyan
    }
}

if (-not $KeystorePath) {
    $KeystorePath = Join-Path $KeystoreDir "debug-local.jks"
    $KeyAlias = "debugkey"
    $StorePass = "android"
    $KeyPass = "android"
    if (-not (Test-Path $KeystorePath)) {
        Write-Host "[1/7] 未检测到私有正式密钥，生成本地开发测试密钥: debug-local.jks" -ForegroundColor Yellow
        & $Keytool -genkeypair `
            -keystore $KeystorePath `
            -storetype JKS `
            -alias $KeyAlias `
            -storepass $StorePass `
            -keypass $KeyPass `
            -keyalg RSA `
            -keysize 2048 `
            -validity 3650 `
            -dname "CN=LocalDebug, OU=Community, O=OpenSource, L=Local, S=Local, C=CN"
        if ($LASTEXITCODE -ne 0) { throw "keytool 失败" }
    } else {
        Write-Host "[1/7] 复用本地开发测试密钥: debug-local.jks" -ForegroundColor Yellow
    }
}

# 2. aapt2 compile 资源
Write-Host "[2/7] 编译 Android 资源 (aapt2 compile)..." -ForegroundColor Cyan
$ResZip = Join-Path $BuildDir "res.zip"
& $Aapt2 compile --dir (Join-Path $Root "res") -o $ResZip
if ($LASTEXITCODE -ne 0) { throw "aapt2 compile 失败" }

# 3. aapt2 link 生成 base.apk 与 R.java
Write-Host "[3/7] 链接资源与 Manifest (aapt2 link v$VersionName)..." -ForegroundColor Cyan
$BaseApk = Join-Path $BuildDir "base.apk"
& $Aapt2 link `
    -I $AndroidJar `
    --manifest (Join-Path $Root "AndroidManifest.xml") `
    -A (Join-Path $Root "assets") `
    --java (Join-Path $BuildDir "gen") `
    --min-sdk-version 24 `
    --target-sdk-version 34 `
    --version-code $VersionCode `
    --version-name $VersionName `
    --auto-add-overlay `
    -o $BaseApk `
    $ResZip
if ($LASTEXITCODE -ne 0) { throw "aapt2 link 失败" }

# 4. javac 编译全部 Java 源码 + R.java
Write-Host "[4/7] 编译 Java 源码 (javac -source 8 -target 8)..." -ForegroundColor Cyan
$JavaFiles = @()
$JavaFiles += Get-ChildItem -Recurse -Filter "*.java" (Join-Path $Root "src") | ForEach-Object { $_.FullName }
$JavaFiles += Get-ChildItem -Recurse -Filter "*.java" (Join-Path $BuildDir "gen") | ForEach-Object { $_.FullName }

$JavacArgs = @(
    "-encoding", "UTF-8",
    "-source", "8",
    "-target", "8",
    "-Xlint:-options",
    "-bootclasspath", $AndroidJar,
    "-d", (Join-Path $BuildDir "classes")
) + $JavaFiles
& $Javac @JavacArgs
if ($LASTEXITCODE -ne 0) { throw "javac 失败" }

# 5. d8 转 DEX（打包 classes.jar 防 Windows 命令行超长，兼容 Android 7 / API 24）
Write-Host "[5/7] 转换为 DEX (d8 --min-api 24)..." -ForegroundColor Cyan
$env:JAVA_HOME = Split-Path -Parent $JdkBin
$env:PATH = "$JdkBin;$env:PATH"
$ClassesDir = Join-Path $BuildDir "classes"
$ClassesJar = Join-Path $BuildDir "classes.jar"
& $JarExe cf $ClassesJar -C $ClassesDir .
if ($LASTEXITCODE -ne 0) { throw "jar 打包 classes 失败" }
& $D8 --release --min-api 24 --lib $AndroidJar --output (Join-Path $BuildDir "dex") $ClassesJar
if ($LASTEXITCODE -ne 0) { throw "d8 失败" }

# 6. 用 Python zipfile 精确合并 classes.dex（保留 resources.arsc 的 ZIP_STORED 不压缩属性）
Write-Host "[6/7] 合并 DEX 并对齐 (zipalign)..." -ForegroundColor Cyan
$UnsignedApk = Join-Path $BuildDir "unsigned.apk"
$DexDir = Join-Path $BuildDir "dex"
& $Python -c @"
import os, zipfile
base = r'$BaseApk'
out = r'$UnsignedApk'
dex_dir = r'$DexDir'
with zipfile.ZipFile(base, 'r') as zin, zipfile.ZipFile(out, 'w') as zout:
    for item in zin.infolist():
        data = zin.read(item.filename)
        zi = zipfile.ZipInfo(item.filename, date_time=item.date_time)
        zi.compress_type = item.compress_type
        zi.external_attr = item.external_attr
        zout.writestr(zi, data)
    for fn in sorted(os.listdir(dex_dir)):
        if fn.endswith('.dex'):
            p = os.path.join(dex_dir, fn)
            with open(p, 'rb') as f:
                zout.writestr(fn, f.read(), compress_type=zipfile.ZIP_DEFLATED)
print('Merged APK OK')
"@
if ($LASTEXITCODE -ne 0) { throw "APK 合并失败" }

$AlignedApk = Join-Path $BuildDir "aligned.apk"
& $ZipAlign -p -f 4 $UnsignedApk $AlignedApk
if ($LASTEXITCODE -ne 0) { throw "zipalign 失败" }

# 7. apksigner 签名并验签
Write-Host "[7/7] 签名与验签 (apksigner)..." -ForegroundColor Cyan
& $ApkSigner sign `
    --ks $KeystorePath `
    --ks-key-alias $KeyAlias `
    --ks-pass "pass:$StorePass" `
    --key-pass "pass:$KeyPass" `
    --v1-signing-enabled true `
    --v2-signing-enabled true `
    --v3-signing-enabled true `
    --out $OutApk `
    $AlignedApk
if ($LASTEXITCODE -ne 0) { throw "apksigner sign 失败" }

& $ApkSigner verify --verbose $OutApk
if ($LASTEXITCODE -ne 0) { throw "apksigner verify 失败" }

$SizeKB = [math]::Round((Get-Item $OutApk).Length / 1024, 1)
Write-Host "`n=== BUILD SUCCESS: $OutApk ($SizeKB KB) ===" -ForegroundColor Green
