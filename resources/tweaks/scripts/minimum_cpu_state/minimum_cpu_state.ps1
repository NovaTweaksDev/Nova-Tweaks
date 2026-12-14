[CmdletBinding()]
param(
  [ValidateSet('Check','On','Off')]
  [string]$State = 'Check',
  [switch]$Silent
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Out-Result([string]$status, [string]$message = "") {
  @{ tweak = "Minimum CPU State"; status = $status; message = $message } | ConvertTo-Json -Compress
}

$SUB_PROCESSOR = "54533251-82be-4824-96c1-47b60b740d00"
$MIN_PROC      = "893dee8e-2bef-41e0-89c6-b55d0929964c"

# ================= Helpers =================

function Get-MinCpuState {
  $output = @(powercfg -query SCHEME_CURRENT $SUB_PROCESSOR $MIN_PROC)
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

function Set-MinCpuState([int]$Value) {
  [void](Get-MinCpuState)

  powercfg -setacvalueindex SCHEME_CURRENT $SUB_PROCESSOR $MIN_PROC $Value | Out-Null

  if ($LASTEXITCODE -ne 0) { throw "Power setting change failed (exit code $LASTEXITCODE)." }
  powercfg -setdcvalueindex SCHEME_CURRENT $SUB_PROCESSOR $MIN_PROC $Value | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Power setting change failed (exit code $LASTEXITCODE)." }

  powercfg -setactive SCHEME_CURRENT | Out-Null

  if ($LASTEXITCODE -ne 0) { throw "Power setting change failed (exit code $LASTEXITCODE)." }
}

# ================= Execution =================

try {

  switch ($State) {

    'Check' {

      $value = Get-MinCpuState

      if (($value.AC -eq 100) -and ($value.DC -eq 100)) {
        Out-Result "Enabled"
      }
      else {
        Out-Result "Disabled"
      }
    }

    'On' {

      Set-MinCpuState 100

      Out-Result "Enabled"
    }

    'Off' {

      Set-MinCpuState 5

      Out-Result "Disabled"
    }

  }

  exit 0
}
catch {

  Out-Result "Error" $_.Exception.Message
  exit 1
}
