# Run only in a fresh hosted Windows VM. Never use an existing installation or profile.
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted' -or $env:RUNNER_OS -ne 'Windows') {
  throw 'Requires a disposable GitHub-hosted Windows runner'
}

$setup = @(Get-ChildItem -LiteralPath "$PSScriptRoot\..\release" -Filter 'MarniKit-Setup-*-x64.exe' -File)
if ($setup.Count -ne 1) { throw 'Expected one Windows installer' }
$guid = 'd8e8d66b-2a7c-5a1d-851a-6b8578d3490f'
$appId = 'app.marnikit.desktop'
$run = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$key = "Software\Microsoft\Windows\CurrentVersion\Uninstall\$guid"
$location = Join-Path $env:RUNNER_TEMP 'MarniKit installation'
$moved = Join-Path $env:RUNNER_TEMP 'MarniKit moved'
$exe = Join-Path $location 'MarniKit.exe'
$remove = Join-Path $location 'Uninstall MarniKit.exe'
$homeDir = Join-Path $env:APPDATA 'MarniKit'
$downloads = Join-Path $env:LOCALAPPDATA 'marnikit-updater'
$menu = Join-Path ([Environment]::GetFolderPath('Programs')) 'MarniKit.lnk'
$desktop = Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) 'MarniKit.lnk'
$registration = "HKCU:\$key"
$installed = @($exe, $remove, $menu, $desktop, $registration, "HKCU:\Software\$guid")

function Assert-MarniPaths([string[]]$Paths, [bool]$Present) {
  foreach ($path in $Paths) {
    if ((Test-Path -LiteralPath $path) -ne $Present) { throw "Unexpected presence or absence of $path" }
  }
}
function Invoke-MarniSetup([string]$Program, [string]$Arguments) {
  $proc = Start-Process -FilePath $Program -ArgumentList $Arguments -WindowStyle Hidden -PassThru -Wait
  if ($proc.ExitCode -ne 0) { throw "Installer exit code $($proc.ExitCode)" }
}
function Get-MarniStartup {
  if (Test-Path -LiteralPath $run) { (Get-Item -LiteralPath $run).GetValue($appId) }
}

Assert-MarniPaths ($installed + @($location, $moved, $homeDir, $downloads, "HKLM:\$key", "HKLM:\Software\$guid")) $false
if ($null -ne (Get-MarniStartup)) { throw 'Startup value already exists' }
Invoke-MarniSetup $setup[0].FullName "/S /currentuser /D=$location"
Assert-MarniPaths $installed $true

$backup = Join-Path $homeDir 'portrait-backups\family\original.bmp'
$data = Join-Path $homeDir 'desktop.json'
$startup = '"' + $exe + '" --startup'
New-Item -ItemType Directory -Path (Split-Path -Parent $backup) -Force | Out-Null
foreach ($file in @($backup, $data)) { [IO.File]::WriteAllText($file, 'preserve') }
if (!(Test-Path -LiteralPath $run)) { New-Item -Path $run | Out-Null }
New-ItemProperty -LiteralPath $run -Name $appId -Value $startup -PropertyType String | Out-Null
foreach ($update in @($false, $true)) {
  if ($update) {
    # Hold the old bundle open through the start of setup. The installer must wait or retry.
    $lock = [IO.File]::OpenRead((Join-Path $location 'resources\app.asar'))
    try {
      $job = Start-Process -FilePath $setup[0].FullName -ArgumentList '/S /currentuser --updated' -WindowStyle Hidden -PassThru
      if ($job.WaitForExit(6000)) { throw 'Setup exited with the old bundle still locked' }
    } finally {
      $lock.Dispose()
    }
    if (!$job.WaitForExit(90000) -or $job.ExitCode -ne 0) { throw 'Update after file lock failed' }
  } else {
    Invoke-MarniSetup $setup[0].FullName '/S /currentuser'
  }
  Assert-MarniPaths $installed $true
  if ((Get-MarniStartup) -ne $startup) { throw 'Lost startup registration' }
  foreach ($file in @($backup, $data)) {
    if ([IO.File]::ReadAllText($file) -ne 'preserve') { throw 'Lost data during setup' }
  }
}
Invoke-MarniSetup $setup[0].FullName "/S /currentuser /D=$moved"
Assert-MarniPaths @($exe, $remove) $false
$exe = Join-Path $moved 'MarniKit.exe'
$remove = Join-Path $moved 'Uninstall MarniKit.exe'
Assert-MarniPaths @($exe, $remove) $true
if ((Get-MarniStartup) -ne ('"' + $exe + '" --startup')) { throw 'Startup still points at old folder' }
Invoke-MarniSetup $remove '/S /currentuser'
Assert-MarniPaths @($exe, $remove) $false
Assert-MarniPaths ($installed + @($downloads)) $false
if ($null -ne (Get-MarniStartup)) { throw 'Orphaned startup registration' }
foreach ($file in @($backup, $data)) {
  if ([IO.File]::ReadAllText($file) -ne 'preserve') { throw 'Silent uninstall lost user data' }
}
