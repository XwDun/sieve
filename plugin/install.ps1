# Sieve installer for DSH (DeepSeek Harness).
#
#   .\install.ps1 -Native     recommended on DSH 0.2.x: install as a profile bundle (needs pnpm)
#   .\install.ps1             write a --patch overlay and print the boot command
#   .\install.ps1 -Install    also append the overlay entry to profiles\<profile>\cordis.patch.yml
#
# DSH loads plugins as ESM specifiers. On Windows an overlay entry must therefore
# be a file:/// URL; a bare C:\ path fails with ERR_UNSUPPORTED_ESM_URL_SCHEME.
# The bundle path avoids that: package.json declares dsh.bundle.patch, so the
# profile records dsh-sieve in dsh.profile.bundles and loads it by package name.

param(
    [switch]$Native,
    [switch]$Install,
    [string]$Profile = 'web'
)

$ErrorActionPreference = 'Stop'

$entry = Join-Path $PSScriptRoot 'src\index.ts'
if (-not (Test-Path $entry)) { throw "plugin entry not found: $entry" }

$uri = ([Uri](Resolve-Path $entry).Path).AbsoluteUri

$dshHome = if ($env:DSH_HOME -and (Test-Path $env:DSH_HOME)) { $env:DSH_HOME } else { Join-Path $env:USERPROFILE '.dsh' }
$profileDir = Join-Path $dshHome "profiles\$Profile"
if (-not (Test-Path $profileDir)) { throw "DSH profile not found: $profileDir (start it once with 'dsh --profile $Profile' to create it)" }

if ($Native) {
    $pnpm = Get-Command pnpm -ErrorAction SilentlyContinue
    if (-not $pnpm) {
        Write-Warning "pnpm not found; falling back to the --patch overlay. Install pnpm (npm install -g --allow-scripts=pnpm pnpm@latest) for the bundle path."
    } else {
        Write-Host "installing $PSScriptRoot into profile '$Profile' as a bundle ..."
        & dsh plugin --profile $Profile add $PSScriptRoot
        if ($LASTEXITCODE -eq 0) {
            Write-Host "installed as a profile bundle; boot with:  dsh --profile $Profile"
            exit 0
        }
        Write-Warning "dsh plugin add failed (exit $LASTEXITCODE); falling back to the --patch overlay."
    }
}

$patchPath = Join-Path $profileDir 'sieve.patch.yml'
$yaml = @"
- insert:
    - id: sieve
      name: '$uri'
      config: {}
"@
[IO.File]::WriteAllText($patchPath, $yaml, (New-Object System.Text.UTF8Encoding($false)))
Write-Host "patch written: $patchPath"
Write-Host "boot with:  dsh --patch `"$patchPath`" --profile $Profile"

if ($Install) {
    $target = Join-Path $profileDir 'cordis.patch.yml'
    $existing = if (Test-Path $target) { [IO.File]::ReadAllText($target) } else { "[]`n" }
    if ($existing -match 'sieve') {
        Write-Host 'cordis.patch.yml already mentions sieve; left unchanged.'
    } else {
        $base = $existing.Trim()
        if ($base -eq '[]' -or $base.Length -eq 0) {
            [IO.File]::WriteAllText($target, $yaml, (New-Object System.Text.UTF8Encoding($false)))
        } else {
            [IO.File]::AppendAllText($target, "`n$yaml", (New-Object System.Text.UTF8Encoding($false)))
        }
        Write-Host "installed into: $target"
        Write-Host "boot with:  dsh --profile $Profile"
    }
}
