[CmdletBinding()]
param(
  [ValidateSet('Check','On','Off')]
  [string]$State = 'Check',
  [switch]$Silent
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Out-Result([string]$status, [string]$message = "") {
  @{ tweak = "Disable PCIe Link State Power Management"; status = $status; message = $message } | ConvertTo-Json -Compress
}

$SUBGROUP = "SUB_PCIEXPRESS"
$SETTING  = "ASPM"

function Get-PCIeLinkState {
  $output = @(powercfg -query SCHEME_CURRENT $SUBGROUP $SETTING)
  $queryExitCode = $LASTEXITCODE
  if ($queryExitCode -in @(2, 87)) {
    if ($State -eq 'Check') {
      Out-Result 'Unsupported' 'This power setting is not available on the current device or power plan.'
      exit 0
    }
    throw 'This power setting is not available on the current device or power plan.'
  }
  if ($queryExitCode -ne 0) { throw "Power setting query failed (exit code $queryExitCode)." }
  # The final two hexadecimal values are AC/DC indices in every Windows language.
  $values = @($output | ForEach-Object {
    if ($_ -match '0x([0-9a-fA-F]+)\s*$') { [Convert]::ToUInt32($Matches[1], 16) }
  })
  if ($values.Count -lt 2) { throw 'Power setting query returned no complete AC/DC indices.' }
  [PSCustomObject]@{ AC = $values[-2]; DC = $values[-1] }
}

function Set-PCIeLinkState([int]$Value) {
  [void](Get-PCIeLinkState)
  powercfg -setacvalueindex SCHEME_CURRENT $SUBGROUP $SETTING $Value | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Power setting change failed (exit code $LASTEXITCODE)." }
  powercfg -setdcvalueindex SCHEME_CURRENT $SUBGROUP $SETTING $Value | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Power setting change failed (exit code $LASTEXITCODE)." }
  powercfg -setactive SCHEME_CURRENT | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Power setting change failed (exit code $LASTEXITCODE)." }
}

try {
  switch ($State) {

    'Check' {
      $value = Get-PCIeLinkState

      if (($value.AC -eq 0) -and ($value.DC -eq 0)) {
        Out-Result "Enabled"
      }
      else {
        Out-Result "Disabled"
      }
    }

    'On' {
      Set-PCIeLinkState 0
      Out-Result "Enabled"
    }

    'Off' {
      Set-PCIeLinkState 1
      Out-Result "Disabled"
    }
  }

  exit 0
}
catch {
  Out-Result "Error" $_.Exception.Message
  exit 1
}
