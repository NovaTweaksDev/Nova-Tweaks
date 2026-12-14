[CmdletBinding()]
param(
  [ValidateSet('Check','On','Off')]
  [string]$State = 'Check',
  [switch]$Silent
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Out-Result([string]$status, [string]$message = "") {
  @{ tweak = "Processor Cooling Policy (Active)"; status = $status; message = $message } | ConvertTo-Json -Compress
}

$SubGroup = "SUB_PROCESSOR"
$Setting  = "94d3a615-a899-4ac5-ae2b-e4d8f634367f"

function Invoke-PowerCfg {
  param([Parameter(Mandatory = $true)][string[]]$Arguments)

  & powercfg @Arguments | Out-Null
  if ($LASTEXITCODE -ne 0) {
    throw "powercfg failed (exit code $LASTEXITCODE): powercfg $($Arguments -join ' ')"
  }
}

function Get-SettingValue {
  $output = @(powercfg -query SCHEME_CURRENT $SubGroup $Setting)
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

function Set-SettingValue([int]$Value) {
  [void](Get-SettingValue)
  Invoke-PowerCfg -Arguments @("-setacvalueindex", "SCHEME_CURRENT", $SubGroup, $Setting, [string]$Value)
  Invoke-PowerCfg -Arguments @("-setdcvalueindex", "SCHEME_CURRENT", $SubGroup, $Setting, [string]$Value)
  Invoke-PowerCfg -Arguments @("-setactive", "SCHEME_CURRENT")
}

try {
  switch ($State) {
    'Check' {
      $current = Get-SettingValue
      if (($current.AC -eq 1) -and ($current.DC -eq 1)) {
        Out-Result "Enabled"
      }
      else {
        Out-Result "Disabled"
      }
    }

    'On' {
      Set-SettingValue 1
      Out-Result "Enabled"
    }

    'Off' {
      Set-SettingValue 0
      Out-Result "Disabled"
    }
  }

  exit 0
}
catch {
  Out-Result "Error" $_.Exception.Message
  exit 1
}
