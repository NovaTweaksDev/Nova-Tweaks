[CmdletBinding()]
param(
  [ValidateSet('Check','On','Off')]
  [string]$State = 'Check',
  [switch]$Silent
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$TweakName = "Nova Tweaks Performance Power Plan"
$PlanName  = "Nova Tweaks Performance"

function Out-Result([string]$status, [string]$message = "") {
  @{ tweak = $TweakName; status = $status; message = $message } | ConvertTo-Json -Compress
}

# ================= GUIDs =================

$guidUltimate = "e9a42b02-d5df-448d-aa00-03f14749eb61"
$guidHigh     = "8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c"
$guidBalanced = "381b4222-f694-41f0-9685-ff5bb260df2e"

# Processor subgroup
$SUB_PROCESSOR = "54533251-82be-4824-96c1-47b60b740d00"

$MIN_PROC    = "893dee8e-2bef-41e0-89c6-b55d0929964c"
$MAX_PROC    = "bc5038f7-23e0-4960-96da-33abaf5935ec"
$COOLING_POL = "94d3a615-a899-4ac5-ae2b-e4d8f634367f"
$BOOST_MODE  = "be337238-0d82-4146-a960-4f3749d470c7"
$EPP         = "36687f9e-e3a5-4dbf-b1dc-15eb381c6863"
$PARK_MIN    = "0cc5b647-c1df-4637-891a-dec35c318583"
$PARK_MAX    = "ea062031-0e34-4ff1-9b6d-eb1059334028"

# Performance values
$valMinProc = 5
$valMaxProc = 100
$valEpp     = 10
$valCooling = 1
$valBoost   = 2
$valParkMin = 100
$valParkMax = 100

$script:SkippedPowerSettings = 0
function Invoke-PowerCfg {
  param([string[]]$Arguments, [switch]$OptionalSetting)
  $output = @(& powercfg @Arguments)
  $exitCode = $LASTEXITCODE
  if ($OptionalSetting -and $exitCode -in @(2, 87)) {
    $script:SkippedPowerSettings++
    return
  }
  if ($exitCode -ne 0) { throw "Power plan command failed (exit code $exitCode)." }
  return $output
}

function Get-ProcessorName {
  try {
    $cpu = Get-CimInstance Win32_Processor | Select-Object -First 1 -ExpandProperty Name
    if ([string]::IsNullOrWhiteSpace($cpu)) { return "Unknown Processor" }

    $clean = ($cpu -replace '\(R\)|\(TM\)|\(tm\)|\(r\)', '' -replace '\s+', ' ').Trim()
    if ([string]::IsNullOrWhiteSpace($clean)) { return "Unknown Processor" }

    return $clean
  }
  catch {
    return "Unknown Processor"
  }
}

function Get-PlanDescription {
  $cpuName = Get-ProcessorName
  return "$cpuName - Performance profile with aggressive boost behavior, reduced core parking and lower energy-saving interruptions."
}

function Get-PlanSchemeGuid {
  $lines = Invoke-PowerCfg -Arguments @('/list')
  foreach ($line in $lines) {
    $mName = [regex]::Match($line, '\((.+?)\)')
    if (-not $mName.Success) { continue }
    if ($mName.Groups[1].Value -ne $PlanName) { continue }

    $mGuid = [regex]::Match($line, '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}', 'IgnoreCase')
    if ($mGuid.Success) { return $mGuid.Value }
  }
  return $null
}

function Get-ActiveSchemeGuid {
  $out = Invoke-PowerCfg -Arguments @('/getactivescheme') | Out-String
  $m = [regex]::Match($out, '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}', 'IgnoreCase')
  if ($m.Success) { return $m.Value }
  throw "Unable to determine active power scheme."
}

function Duplicate-Scheme([string]$baseGuid) {
  $out = Invoke-PowerCfg -Arguments @('-duplicatescheme', $baseGuid) | Out-String
  $m = [regex]::Match($out, '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}', 'IgnoreCase')
  if (-not $m.Success) { throw "Could not parse duplicated scheme GUID." }
  return $m.Value
}

function Unhide-ProcessorAttributes {
  Invoke-PowerCfg -Arguments @('-attributes', 'SUB_PROCESSOR', $COOLING_POL, '-ATTRIB_HIDE') -OptionalSetting | Out-Null
  Invoke-PowerCfg -Arguments @('-attributes', 'SUB_PROCESSOR', $BOOST_MODE, '-ATTRIB_HIDE') -OptionalSetting | Out-Null
  Invoke-PowerCfg -Arguments @('-attributes', 'SUB_PROCESSOR', $EPP, '-ATTRIB_HIDE') -OptionalSetting | Out-Null
  Invoke-PowerCfg -Arguments @('-attributes', 'SUB_PROCESSOR', $PARK_MIN, '-ATTRIB_HIDE') -OptionalSetting | Out-Null
  Invoke-PowerCfg -Arguments @('-attributes', 'SUB_PROCESSOR', $PARK_MAX, '-ATTRIB_HIDE') -OptionalSetting | Out-Null
}

function Apply-PlanSettings([string]$schemeGuid) {
  Invoke-PowerCfg -Arguments @('-setacvalueindex', $schemeGuid, $SUB_PROCESSOR, $MIN_PROC, $valMinProc) -OptionalSetting | Out-Null
  Invoke-PowerCfg -Arguments @('-setacvalueindex', $schemeGuid, $SUB_PROCESSOR, $MAX_PROC, $valMaxProc) -OptionalSetting | Out-Null
  Invoke-PowerCfg -Arguments @('-setacvalueindex', $schemeGuid, $SUB_PROCESSOR, $EPP, $valEpp) -OptionalSetting | Out-Null
  Invoke-PowerCfg -Arguments @('-setacvalueindex', $schemeGuid, $SUB_PROCESSOR, $COOLING_POL, $valCooling) -OptionalSetting | Out-Null
  Invoke-PowerCfg -Arguments @('-setacvalueindex', $schemeGuid, $SUB_PROCESSOR, $BOOST_MODE, $valBoost) -OptionalSetting | Out-Null
  Invoke-PowerCfg -Arguments @('-setacvalueindex', $schemeGuid, $SUB_PROCESSOR, $PARK_MIN, $valParkMin) -OptionalSetting | Out-Null
  Invoke-PowerCfg -Arguments @('-setacvalueindex', $schemeGuid, $SUB_PROCESSOR, $PARK_MAX, $valParkMax) -OptionalSetting | Out-Null

  Invoke-PowerCfg -Arguments @('-setdcvalueindex', $schemeGuid, $SUB_PROCESSOR, $MIN_PROC, $valMinProc) -OptionalSetting | Out-Null
  Invoke-PowerCfg -Arguments @('-setdcvalueindex', $schemeGuid, $SUB_PROCESSOR, $MAX_PROC, $valMaxProc) -OptionalSetting | Out-Null
  Invoke-PowerCfg -Arguments @('-setdcvalueindex', $schemeGuid, $SUB_PROCESSOR, $EPP, $valEpp) -OptionalSetting | Out-Null
  Invoke-PowerCfg -Arguments @('-setdcvalueindex', $schemeGuid, $SUB_PROCESSOR, $COOLING_POL, $valCooling) -OptionalSetting | Out-Null
  Invoke-PowerCfg -Arguments @('-setdcvalueindex', $schemeGuid, $SUB_PROCESSOR, $BOOST_MODE, $valBoost) -OptionalSetting | Out-Null
  Invoke-PowerCfg -Arguments @('-setdcvalueindex', $schemeGuid, $SUB_PROCESSOR, $PARK_MIN, $valParkMin) -OptionalSetting | Out-Null
  Invoke-PowerCfg -Arguments @('-setdcvalueindex', $schemeGuid, $SUB_PROCESSOR, $PARK_MAX, $valParkMax) -OptionalSetting | Out-Null
}

try {
  switch ($State) {
    'Check' {
      $active = Get-ActiveSchemeGuid
      $plan   = Get-PlanSchemeGuid

      if ($plan -and ($active -eq $plan)) { Out-Result "Enabled" }
      else { Out-Result "Disabled" }
    }

    'On' {
      $exists = Get-PlanSchemeGuid
      $planDescription = Get-PlanDescription

      if ($exists) {
        Invoke-PowerCfg -Arguments @('-changename', $exists, $PlanName, $planDescription) | Out-Null
        Unhide-ProcessorAttributes
        Apply-PlanSettings $exists
        Invoke-PowerCfg -Arguments @('/setactive', $exists) | Out-Null
      }
      else {
        $baseGuid = if (Invoke-PowerCfg -Arguments @('/list') | Select-String -SimpleMatch $guidUltimate) { $guidUltimate } else { $guidHigh }
        $newGuid = Duplicate-Scheme $baseGuid

        Invoke-PowerCfg -Arguments @('-changename', $newGuid, $PlanName, $planDescription) | Out-Null
        Unhide-ProcessorAttributes
        Apply-PlanSettings $newGuid
        Invoke-PowerCfg -Arguments @('/setactive', $newGuid) | Out-Null
      }

      $expectedGuid = if ($exists) { $exists } else { $newGuid }
      if ((Get-ActiveSchemeGuid) -ne $expectedGuid) { throw 'The requested power plan did not become active.' }
      $message = if ($script:SkippedPowerSettings) { 'Unsupported processor settings were skipped; the power plan is active.' } else { '' }
      Out-Result "Enabled" $message
    }

    'Off' {
      Invoke-PowerCfg -Arguments @('/setactive', $guidBalanced) | Out-Null
      if ((Get-ActiveSchemeGuid) -ne $guidBalanced) { throw 'The Windows Balanced power plan did not become active.' }
      Out-Result "Disabled"
    }
  }

  exit 0
}
catch {
  Out-Result "Error" $_.Exception.Message
  exit 1
}
