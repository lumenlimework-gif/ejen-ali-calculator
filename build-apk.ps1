param(
  [ValidateSet("debug", "release")]
  [string]$BuildType = "debug"
)

$ErrorActionPreference = "Stop"

$Root      = Split-Path -Parent $MyInvocation.MyCommand.Path
$BuildDir  = Join-Path $Root "android-build"
$OutDir    = Join-Path $BuildDir "out"
$WebAssets = Join-Path $BuildDir "assets"

$Sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME }
       elseif ($env:ANDROID_SDK_ROOT) { $env:ANDROID_SDK_ROOT }
       else { "C:\Android\Sdk" }

$JavaBin = if ($env:JAVA_HOME -and (Test-Path (Join-Path $env:JAVA_HOME "bin\javac.exe"))) {
  Join-Path $env:JAVA_HOME "bin"
} elseif (Test-Path "C:\Program Files\OpenJDK\jdk-25\bin\javac.exe") {
  "C:\Program Files\OpenJDK\jdk-25\bin"
} else {
  $jc = Get-Command javac -ErrorAction SilentlyContinue
  if ($jc) { Split-Path -Parent $jc.Source } else { "" }
}

$BuildTools = Join-Path $Sdk "build-tools\34.0.0"
$AndroidJar = Join-Path $Sdk "platforms\android-34\android.jar"
$Aapt2      = Join-Path $BuildTools "aapt2.exe"
$D8         = Join-Path $BuildTools "d8.bat"
$Zipalign   = Join-Path $BuildTools "zipalign.exe"
$Apksigner  = Join-Path $BuildTools "apksigner.bat"
$Javac      = if ($JavaBin) { Join-Path $JavaBin "javac.exe" } else { "javac" }
$JarTool    = if ($JavaBin) { Join-Path $JavaBin "jar.exe" } else { "jar" }
$Keytool    = if ($JavaBin) { Join-Path $JavaBin "keytool.exe" } else { "keytool" }
$FinalApk   = Join-Path $Root "EjenAliCalculator.apk"

Write-Host "=== 1. Preparing output & web assets ==="
if (Test-Path $OutDir) { Remove-Item $OutDir -Recurse -Force }
New-Item -ItemType Directory -Path "$OutDir\compiled_res","$OutDir\gen","$OutDir\classes","$OutDir\dex" -Force | Out-Null

if (Test-Path $WebAssets) { Remove-Item $WebAssets -Recurse -Force }
New-Item -ItemType Directory -Path $WebAssets -Force | Out-Null
Copy-Item (Join-Path $Root "index.html") $WebAssets -Force
if (Test-Path (Join-Path $Root "manifest.webmanifest")) {
  Copy-Item (Join-Path $Root "manifest.webmanifest") $WebAssets -Force
}
Copy-Item (Join-Path $Root "css") $WebAssets -Recurse -Force
Copy-Item (Join-Path $Root "js") $WebAssets -Recurse -Force
if (Test-Path (Join-Path $Root "assets")) {
  Copy-Item (Join-Path $Root "assets") $WebAssets -Recurse -Force
}

Write-Host "=== 2. Compiling Android resources with aapt2 ==="
& $Aapt2 compile --dir (Join-Path $BuildDir "res") -o (Join-Path $OutDir "compiled_res\res.zip")
if ($LASTEXITCODE -ne 0) { throw "aapt2 compile failed" }

Write-Host "=== 3. Linking resources into base APK ==="
& $Aapt2 link `
  -I $AndroidJar `
  --manifest (Join-Path $BuildDir "AndroidManifest.xml") `
  --java (Join-Path $OutDir "gen") `
  -o (Join-Path $OutDir "unsigned.apk") `
  --auto-add-overlay `
  (Join-Path $OutDir "compiled_res\res.zip")
if ($LASTEXITCODE -ne 0) { throw "aapt2 link failed" }

Write-Host "=== 4. Compiling Java sources ==="
$JavaFiles = @()
$JavaFiles += Get-ChildItem (Join-Path $OutDir "gen") -Filter "*.java" -Recurse | Select-Object -ExpandProperty FullName
$JavaFiles += Get-ChildItem (Join-Path $BuildDir "src") -Filter "*.java" -Recurse | Select-Object -ExpandProperty FullName
& $Javac --release 11 -cp $AndroidJar -d (Join-Path $OutDir "classes") $JavaFiles
if ($LASTEXITCODE -ne 0) { throw "javac failed" }

Write-Host "=== 5. Converting classes to DEX with d8 ==="
$ClassesJar = Join-Path $OutDir "classes.jar"
& $JarTool --create --file $ClassesJar -C (Join-Path $OutDir "classes") .
if ($LASTEXITCODE -ne 0) { throw "jar failed" }
$D8Args = @("--lib", $AndroidJar, "--min-api", "24", "--output", (Join-Path $OutDir "dex"), $ClassesJar)
if ($BuildType -eq "release") { $D8Args = @("--release") + $D8Args }
& $D8 @D8Args
if ($LASTEXITCODE -ne 0) { throw "d8 failed" }

Write-Host "=== 6. Packing classes.dex + web assets ==="
python (Join-Path $BuildDir "pack_assets.py") (Join-Path $OutDir "unsigned.apk") $WebAssets (Join-Path $OutDir "dex\classes.dex")
if ($LASTEXITCODE -ne 0) { throw "pack_assets.py failed" }

Write-Host "=== 7. Aligning APK with zipalign ==="
& $Zipalign -f -p 4 (Join-Path $OutDir "unsigned.apk") (Join-Path $OutDir "aligned.apk")
if ($LASTEXITCODE -ne 0) { throw "zipalign failed" }

Write-Host "=== 8. Signing APK ==="
$Keystore = Join-Path $BuildDir "debug.keystore"
if (-not (Test-Path $Keystore)) {
  & $Keytool -genkeypair -v -keystore $Keystore -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 -storepass android -keypass android -dname "CN=Ejen Ali Calculator,O=Komuniti TCG Lokal,C=MY" | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "keytool failed" }
}
& $Apksigner sign --ks $Keystore --ks-pass pass:android --key-pass pass:android --out $FinalApk (Join-Path $OutDir "aligned.apk")
if ($LASTEXITCODE -ne 0) { throw "apksigner sign failed" }

Write-Host "=== 9. Verifying APK ==="
& $Apksigner verify --verbose $FinalApk
if ($LASTEXITCODE -ne 0) { throw "apksigner verify failed" }

$SizeKB = [Math]::Round((Get-Item $FinalApk).Length / 1KB, 1)
Write-Host ""
Write-Host "SUCCESS! $FinalApk ($SizeKB KB)"
