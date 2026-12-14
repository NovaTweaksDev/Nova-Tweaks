[CmdletBinding()]
param(
  [ValidateSet('Check','On','Off')]
  [string]$State = 'Check',
  [switch]$Silent
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Out-Result([string]$status, [string]$message = "") {
  @{ tweak = "Disable Superfetch"; status = $status; message = $message } | ConvertTo-Json -Compress
}

try {
  switch ($State) {
    'Check' {
      $registryPath = 'HKLM:\SYSTEM\CurrentControlSet\Services\SysMain'
      if (-not (Test-Path -LiteralPath $registryPath)) {
        Out-Result 'Unsupported' "Service 'SysMain' is not installed on this device."
        break
      }
      $startValue = (Get-ItemProperty -LiteralPath $registryPath -Name Start -ErrorAction Stop).Start
      if ([int]$startValue -eq 4) { Out-Result "Enabled" } else { Out-Result "Disabled" }
    }
    'On' {
      Stop-Service SysMain -Force -ErrorAction Stop
      Set-Service SysMain -StartupType Disabled
      Out-Result "Enabled"
    }
    'Off' {
      Set-Service SysMain -StartupType Automatic
      Start-Service SysMain -ErrorAction Stop
      Out-Result "Disabled"
    }
  }
  exit 0
}
catch {
  Out-Result "Error" $_.Exception.Message
  exit 1
}
