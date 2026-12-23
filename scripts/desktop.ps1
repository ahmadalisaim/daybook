param([switch]$Package)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot -Parent)
$env:PATH = "$(Join-Path $PWD '.tools/bin');$env:USERPROFILE\.cargo\bin;$env:PATH"
$task = if ($Package) { 'package' } else { 'desktop' }
if (Test-Path '.tools/package/bin/npm-cli.js') {
    node .tools/package/bin/npm-cli.js run $task
} else {
    npm run $task
}
exit $LASTEXITCODE
