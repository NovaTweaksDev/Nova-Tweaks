[CmdletBinding()]
param(
    [ValidateSet('Check','On','Off')]
    [string]$State = 'Check',

    [switch]$Silent
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$TweakName = 'Disable 6to4 Tunnel Adapter'

function Out-Result([string]$Status, [string]$Message = '') {
    @{
        tweak = $TweakName
        status = $Status
        message = $Message
    } | ConvertTo-Json -Compress
}

function Test-IsAdministrator {
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = New-Object Security.Principal.WindowsPrincipal($identity)
    return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

function Get-6to4State {
    # CIM-backed enum values do not depend on the Windows display language.
    if (-not (Get-Command Get-Net6to4Configuration -ErrorAction SilentlyContinue)) {
        if ($State -eq 'Check') {
            Out-Result 'Unsupported' 'The Windows network transition configuration provider is unavailable.'
            exit 0
        }
        throw 'The Windows network transition configuration provider is unavailable.'
    }
    $configuration = Get-Net6to4Configuration -ErrorAction Stop
    if ($null -eq $configuration) { throw 'Network transition configuration query returned no result.' }
    return [string]$configuration.State
}

function Set-6to4StateDisabled {
    try {
        if (Get-Command Set-Net6to4Configuration -ErrorAction SilentlyContinue) {
            Set-Net6to4Configuration -State Disabled -ErrorAction Stop
            return
        }
    }
    catch {
        # Fall back to netsh below.
    }

    netsh interface 6to4 set state state=disabled | Out-Null

    if ($LASTEXITCODE -ne 0) {
        throw 'Failed to disable 6to4.'
    }
}

function Set-6to4StateDefault {
    try {
        if (Get-Command Set-Net6to4Configuration -ErrorAction SilentlyContinue) {
            Set-Net6to4Configuration -State Default -ErrorAction Stop
            return
        }
    }
    catch {
        # Fall back to netsh below.
    }

    netsh interface 6to4 set state state=default | Out-Null

    if ($LASTEXITCODE -ne 0) {
        throw 'Failed to restore 6to4 to the Windows default configuration.'
    }
}

try {
    switch ($State) {

        'Check' {
            $currentState = Get-6to4State

            if ($currentState -match 'disabled') {
                Out-Result 'Enabled' '6to4 tunneling is disabled.'
            }
            elseif ([string]::IsNullOrWhiteSpace($currentState)) {
                Out-Result 'Disabled' '6to4 state could not be detected.'
            }
            else {
                Out-Result 'Disabled' "6to4 tunneling is not explicitly disabled. Current state: $currentState."
            }
        }

        'On' {
            if (-not (Test-IsAdministrator)) {
                throw 'Administrator privileges are required.'
            }

            Set-6to4StateDisabled

            Out-Result 'Enabled' '6to4 tunneling has been disabled.'
        }

        'Off' {
            if (-not (Test-IsAdministrator)) {
                throw 'Administrator privileges are required.'
            }

            Set-6to4StateDefault

            Out-Result 'Disabled' '6to4 tunneling has been restored to the Windows default configuration.'
        }
    }

    exit 0
}
catch {
    Out-Result 'Error' $_.Exception.Message
    exit 1
}
