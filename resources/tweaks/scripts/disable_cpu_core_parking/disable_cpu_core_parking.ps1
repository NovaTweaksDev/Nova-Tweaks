[CmdletBinding()]
param(
  [ValidateSet('Check','On','Off')]
  [string]$State = 'Check',
  [switch]$Silent
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Out-Result([string]$status,[string]$message="") {
  @{ tweak="Disable CPU Core Parking"; status=$status; message=$message } | ConvertTo-Json -Compress
}

$SUB_PROCESSOR = "54533251-82be-4824-96c1-47b60b740d00"
$CORE_PARK_MIN = "0cc5b647-c1df-4637-891a-dec35c318583"

# ================= Helpers =================

function Get-CoreParking {
  $output = @(powercfg -query SCHEME_CURRENT $SUB_PROCESSOR $CORE_PARK_MIN)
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

function Set-CoreParking([int]$Value) {
  [void](Get-CoreParking)

  powercfg -setacvalueindex SCHEME_CURRENT $SUB_PROCESSOR $CORE_PARK_MIN $Value | Out-Null

  if ($LASTEXITCODE -ne 0) { throw "Power setting change failed (exit code $LASTEXITCODE)." }
  powercfg -setdcvalueindex SCHEME_CURRENT $SUB_PROCESSOR $CORE_PARK_MIN $Value | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Power setting change failed (exit code $LASTEXITCODE)." }

  powercfg -setactive SCHEME_CURRENT | Out-Null

  if ($LASTEXITCODE -ne 0) { throw "Power setting change failed (exit code $LASTEXITCODE)." }
}

# ================= Execution =================

try {

  switch ($State) {

    'Check' {

      $value = Get-CoreParking

      if (($value.AC -eq 100) -and ($value.DC -eq 100)) {
        Out-Result "Enabled"
      }
      else {
        Out-Result "Disabled"
      }
    }

    'On' {

      Set-CoreParking 100

      Out-Result "Enabled"
    }

    'Off' {

      Set-CoreParking 10

      Out-Result "Disabled"
    }

  }

  exit 0
}
catch {

  Out-Result "Error" $_.Exception.Message
  exit 1
}
