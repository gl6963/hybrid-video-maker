#!/usr/bin/env pwsh
<#
.SYNOPSIS
  Install crisp-script-vo and hybrid-code-video skills into global (~/.agents/skills) or a target workspace.
.EXAMPLE
  .\install.ps1
  .\install.ps1 -Target "D:\path\to\workspace\.agents\skills"
#>
param(
  [string]$Target = (Join-Path $HOME ".agents\skills"),
  [switch]$Force
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$SkillsSrc = Join-Path $RepoRoot "skills"

if (-not (Test-Path $SkillsSrc)) {
  throw "skills directory not found: $SkillsSrc"
}

New-Item -ItemType Directory -Force -Path $Target | Out-Null

foreach ($skill in @("crisp-script-vo", "hybrid-code-video")) {
  $src = Join-Path $SkillsSrc $skill
  $dst = Join-Path $Target $skill
  if (Test-Path $dst) {
    if ($Force) {
      Remove-Item $dst -Recurse -Force
    } else {
      Write-Host "[UPDATE] Replacing existing skill: $dst"
      Remove-Item $dst -Recurse -Force
    }
  }
  Copy-Item $src $dst -Recurse -Force
  $count = (Get-ChildItem $dst -Recurse -File).Count
  Write-Host "[OK] Installed $skill -> $dst ($count files)"
}

Write-Host "`nDone! Restart or refresh your Agent client to pick up crisp-script-vo & hybrid-code-video."
