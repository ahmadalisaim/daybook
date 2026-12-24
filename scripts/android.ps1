param([switch]$Dev)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
. ./scripts/android-env.ps1
if ($Dev) {
    node node_modules/@tauri-apps/cli/tauri.js android dev
    exit $LASTEXITCODE
}
New-Item -ItemType Directory -Force .tools/android | Out-Null
# Merge native output inside cmd so Windows PowerShell does not treat progress on stderr as exceptions.
& $env:ComSpec /d /c 'node node_modules/@tauri-apps/cli/tauri.js android build --target aarch64 --apk --ci 2>&1' | Tee-Object -FilePath .tools/android/build.log
$nativeExitCode = $LASTEXITCODE
if ($nativeExitCode -ne 0) {
    $buildLog = Get-Content .tools/android/build.log -Raw
    if ($buildLog -notmatch 'Failed to create a symbolic link' -or -not (Test-Path src-tauri/target/aarch64-linux-android/release/libdaybook_lib.so)) { throw 'Android build failed. See .tools/android/build.log.' }
    # Copy the already compiled library when Windows Developer Mode is disabled.
    $jniDirectory = Join-Path $PWD 'src-tauri/gen/android/app/src/main/jniLibs/arm64-v8a'
    New-Item -ItemType Directory -Force $jniDirectory | Out-Null
    Copy-Item -LiteralPath src-tauri/target/aarch64-linux-android/release/libdaybook_lib.so -Destination (Join-Path $jniDirectory 'libdaybook_lib.so') -Force
    & ./src-tauri/gen/android/gradlew.bat -p src-tauri/gen/android :app:assembleArm64Release -x rustBuildArm64Release --console=plain
    if ($LASTEXITCODE -ne 0) { throw 'Android Gradle packaging failed.' }
}
$signingPath = Join-Path $PWD '.tools/android/signing.json'
$keystorePath = Join-Path $PWD '.tools/android/daybook-release.jks'
if (-not (Test-Path $signingPath)) {
    $randomBytes = New-Object byte[] 32
    $generator = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $generator.GetBytes($randomBytes)
    $generator.Dispose()
    @{ password = [Convert]::ToBase64String($randomBytes) } | ConvertTo-Json | Set-Content -LiteralPath $signingPath
}
$env:DAYBOOK_SIGN_PASS = (Get-Content -LiteralPath $signingPath -Raw | ConvertFrom-Json).password
try {
    if (-not (Test-Path $keystorePath)) {
        & "$env:JAVA_HOME/bin/keytool.exe" -genkeypair -keystore $keystorePath -storetype JKS -alias daybook -keyalg RSA -keysize 3072 -validity 10000 -dname 'CN=Daybook, OU=Personal App, O=Daybook, C=DE' -storepass:env DAYBOOK_SIGN_PASS -keypass:env DAYBOOK_SIGN_PASS
        if ($LASTEXITCODE -ne 0) { throw 'Could not create Android signing key.' }
    }
    $apk = Get-ChildItem 'src-tauri/gen/android/app/build/outputs/apk' -Recurse -File -Filter '*release-unsigned.apk' | Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if (-not $apk) { throw 'Unsigned release APK was not found.' }
    $buildTools = Join-Path $env:ANDROID_HOME 'build-tools/36.0.0'
    New-Item -ItemType Directory -Force releases | Out-Null
    $version = (Get-Content package.json -Raw | ConvertFrom-Json).version
    $aligned = Join-Path $PWD '.tools/android/daybook-aligned.apk'
    $result = Join-Path $PWD "releases/Daybook-$version-android-arm64.apk"
    & "$buildTools/zipalign.exe" -f -P 16 4 $apk.FullName $aligned
    if ($LASTEXITCODE -ne 0) { throw 'APK alignment failed.' }
    & "$buildTools/apksigner.bat" sign --ks $keystorePath --ks-key-alias daybook --ks-pass env:DAYBOOK_SIGN_PASS --key-pass env:DAYBOOK_SIGN_PASS --out $result $aligned
    if ($LASTEXITCODE -ne 0) { throw 'APK signing failed.' }
    & "$buildTools/apksigner.bat" verify --verbose $result
    if ($LASTEXITCODE -ne 0) { throw 'APK signature verification failed.' }
    Write-Output "Signed APK: $result"
} finally { Remove-Item Env:DAYBOOK_SIGN_PASS -ErrorAction SilentlyContinue }
