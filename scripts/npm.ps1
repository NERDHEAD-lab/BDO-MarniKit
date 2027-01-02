# Prefer the optional project-local Windows toolchain for this process only.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$version = (Get-Content -Raw -LiteralPath (Join-Path $root '.nvmrc')).Trim()
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Unexpected .nvmrc version' }
$local = Join-Path $root ".local/node-v$version-win-x64"
$previous = $env:Path
Push-Location -LiteralPath $root
try {
  if (Test-Path -LiteralPath "$local/node.exe") {
    $env:Path = "$local;$previous"
  }
  if ((node.exe -p 'process.versions.node') -ne $version) {
    throw "Use Node.js $version or extract its Windows x64 archive into .local/."
  }
  & npm.cmd @args
  $code = $LASTEXITCODE
} finally {
  $env:Path = $previous
  Pop-Location
}
exit $code
