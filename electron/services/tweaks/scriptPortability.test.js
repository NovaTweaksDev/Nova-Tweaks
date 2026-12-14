const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { resolveWindowsSystemExecutable } = require('../security/systemExecutables');

const root = path.resolve(__dirname, '../../../resources/tweaks');
const windows = { skip: process.platform !== 'win32' };
function runPowerShell(command) {
  const result = spawnSync(resolveWindowsSystemExecutable('powershell'),
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', command],
    { encoding: 'utf8', windowsHide: true, timeout: 20000, maxBuffer: 2 * 1024 * 1024 });
  assert.ifError(result.error);
  return result;
}
function check(id, mocks, fixture = {}, state = 'Check') {
  const script = path.join(root, 'scripts', id, `${id}.ps1`).replace(/'/g, "''");
  const encoded = Buffer.from(JSON.stringify(fixture)).toString('base64');
  const result = runPowerShell(`$fixture = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encoded}')) | ConvertFrom-Json\n${mocks}\n& '${script}' -State ${state} -Silent`);
  const output = result.stdout.trim().split(/\r?\n/).reverse().find(line => line.startsWith('{'));
  if (!output && /^(ENABLED|DISABLED)$/i.test(result.stdout.trim())) {
    const state = result.stdout.trim().toLowerCase();
    return { ...result, output: { status: state[0].toUpperCase() + state.slice(1) } };
  }
  assert.ok(output, `${id}: no structured result: ${result.stdout}\n${result.stderr}`);
  return { ...result, output: JSON.parse(output) };
}

test('all bundled scripts parse under Windows PowerShell, match their config and have read-only Check paths', windows, () => {
  const script = path.resolve(__dirname, '../../../scripts/check-tweak-scripts.ps1').replace(/'/g, "''");
  const result = runPowerShell(`& '${script}'`);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  const report = JSON.parse(result.stdout.trim());
  assert.equal(report.scripts, fs.readdirSync(path.join(root, 'configs')).filter(name => name.endsWith('.json')).length);
  assert.ok(report.checks > 100);
  assert.deepEqual(report.findings, []);
});

const powerTweaks = [
  ['disable_cpu_core_parking', 100], ['minimum_cpu_state', 100],
  ['disable_pcie_link_state_power_management', 0], ['disable_usb_selective_suspend', 0],
  ['disable_display_sleep_and_hibernate_timeouts', 0], ['processor_boost_mode_aggressive', 2],
  ['processor_cooling_policy_active', 1], ['processor_energy_performance_preference', 0],
  ['prefer_performant_processors', 2]
];
const powerMock = String.raw`
function powercfg {
  if ($args[0] -ne '-query') { throw 'CHECK_MUTATION_BLOCKED' }
  $global:LASTEXITCODE = $fixture.exitCode
  if ($fixture.exitCode -ne 0) { return 'Native query error' }
  'Optionswert: 0x00000063'
  ('Index de puissance actuel (secteur) : 0x{0:x8}' -f [int]$fixture.ac)
  ('Aktueller Gleichstromindex: 0x{0:x8}' -f [int]$fixture.dc)
}
`;
for (const [id, enabled] of powerTweaks) {
  test(`${id}: localized AC/DC values, absent setting and real query failures`, windows, () => {
    const active = check(id, powerMock, { ac: enabled, dc: enabled, exitCode: 0 });
    assert.equal(active.output.status, 'Enabled', active.output.message);
    const mixed = check(id, powerMock, { ac: enabled, dc: enabled + 1, exitCode: 0 });
    assert.equal(mixed.output.status, 'Disabled');
    const missing = check(id, powerMock, { ac: 0, dc: 0, exitCode: 87 });
    assert.equal(missing.output.status, 'Unsupported');
    assert.equal(missing.status, 0);
    const denied = check(id, powerMock, { ac: 0, dc: 0, exitCode: 5 });
    assert.equal(denied.output.status, 'Error');
    assert.equal(denied.status, 1);
  });
}

const serviceMock = String.raw`
function Test-Path { param($Path,$LiteralPath) return $fixture.exists }
function Get-ItemProperty { param($Path,$LiteralPath,$Name,$ErrorAction) [pscustomobject]@{Start=$fixture.start} }
function Get-Service { param($Name,$ErrorAction) [pscustomobject]@{Status='Stopped'} }
function Get-CimInstance { throw 'WMI must not be required for service startup detection' }
function Set-Service { throw 'CHECK_MUTATION_BLOCKED' }
function Stop-Service { throw 'CHECK_MUTATION_BLOCKED' }
function Start-Service { throw 'CHECK_MUTATION_BLOCKED' }
`;
for (const id of ['disable_superfetch', 'disable_fax_service', 'disable_print_spooler', 'disable_remote_registry', 'disable_windows_search_indexing']) {
  test(`${id}: absent optional service and installed disabled service`, windows, () => {
    const absent = check(id, serviceMock, { exists: false, start: 4 });
    assert.equal(absent.output.status, 'Unsupported', absent.output.message);
    const disabled = check(id, serviceMock, { exists: true, start: 4 });
    assert.equal(disabled.output.status, 'Enabled', disabled.output.message);
  });
}

test('controller detection handles one/many localized gamepads and excludes generic USB controllers', windows, () => {
  const mocks = String.raw`
function Get-PnpDevice {
  param([switch]$PresentOnly,$ErrorAction)
  for ($i=0; $i -lt $fixture.count; $i++) {
    [pscustomobject]@{FriendlyName=$fixture.name;InstanceId="HID\fixture$i";Class=$fixture.class}
  }
}
function Get-PnpDeviceProperty { param($InstanceId,$KeyName,$ErrorAction) [pscustomobject]@{Data=@('HID_DEVICE_UP:0001_U:0005')} }
function Test-Path { param($Path) return $Path.EndsWith('Device Parameters') }
function Get-ItemProperty { param($Path,$Name,$ErrorAction) [pscustomobject]@{EnhancedPowerManagementEnabled=$fixture.value} }
function New-ItemProperty { throw 'CHECK_MUTATION_BLOCKED' }
`;
  for (const count of [1, 3]) {
    const result = check('disable_controller_power_saving', mocks, { count, name: 'Manette de jeu', class: 'HIDClass', value: 0 });
    assert.equal(result.output.status, 'Enabled', result.output.message);
  }
  const generic = check('disable_controller_power_saving', mocks, { count: 1, name: 'USB Controller', class: 'USB', value: 0 });
  assert.equal(generic.output.status, 'Unsupported');
});

const networkMock = String.raw`
function Get-NetAdapter { param($ErrorAction,[switch]$Physical) @() }
function Get-NetAdapterAdvancedProperty { param($Name,$ErrorAction) @() }
function Get-NetAdapterPowerManagement { param($Name,$ErrorAction) @() }
function Get-CimInstance { param($ClassName,$ErrorAction) @() }
function Set-NetAdapterAdvancedProperty { throw 'CHECK_MUTATION_BLOCKED' }
function Set-DnsClientServerAddress { throw 'CHECK_MUTATION_BLOCKED' }
function New-ItemProperty { throw 'CHECK_MUTATION_BLOCKED' }
`;
for (const id of ['disable_flow_control', 'disable_green_ethernet', 'disable_jumbo_packet', 'disable_interrupt_moderation',
  'disable_large_send_offload', 'disable_wifi_u_apsd_power_saving', 'enable_adapter_rss', 'enable_receive_side_scaling',
  'disable_network_adapter_power_saving', 'energy_efficient_ethernet', 'disable_nagle_algorithm', 'tcp_low_latency_acks', 'set_dns_provider']) {
  test(`${id}: absent adapters or driver features are unavailable, not failed detection`, windows, () => {
    const result = check(id, networkMock);
    assert.equal(result.output.status, 'Unsupported', result.output.message);
    assert.equal(result.status, 0);
  });
}

test('a denied adapter enumeration remains an actual detection error', windows, () => {
  const result = check('disable_flow_control', String.raw`
function Get-NetAdapter { param($ErrorAction) Write-Error -Category PermissionDenied -Message 'Query denied' -ErrorAction Stop }
`);
  assert.equal(result.output.status, 'Error');
  assert.match(result.output.message, /denied/);
});

for (const [id, command, property] of [['disable_teredo', 'Get-NetTeredoConfiguration', 'Type'],
  ['disable_isatap', 'Get-NetIsatapConfiguration', 'State'], ['disable_6to4_tunnel_adapter', 'Get-Net6to4Configuration', 'State']]) {
  test(`${id}: structured provider values replace localized netsh text`, windows, () => {
    const mocks = `function ${command} { param($ErrorAction) [pscustomobject]@{${property}='Disabled'} }\nfunction netsh { throw 'Unexpected localized netsh query' }`;
    const result = check(id, mocks);
    assert.equal(result.output.status, 'Enabled', result.output.message);
    const denied = check(id, `function ${command} { param($ErrorAction) throw 'Provider query denied' }`);
    assert.equal(denied.output.status, 'Error');
  });
}

test('ECN query failures stay errors and a refused write cannot report success', windows, () => {
  const denied = check('enable_ecn', "function Get-NetTCPSetting { param($SettingName,$ErrorAction) throw 'TCP query denied' }");
  assert.equal(denied.output.status, 'Error');
  const refused = check('enable_ecn', String.raw`
function Get-NetTCPSetting { param($SettingName,$ErrorAction) [pscustomobject]@{EcnCapability='Disabled'} }
function Set-NetTCPSetting { param($SettingName,$EcnCapability,$ErrorAction) }
`, {}, 'On');
  assert.equal(refused.output.status, 'Error');
  assert.equal(refused.status, 1);
});

test('TCP auto-tuning detects all five native values without localized labels or conflating distinct levels', windows, () => {
  const mocks = String.raw`
function Get-NetTCPSetting {
  param($ErrorAction)
  [pscustomobject]@{SettingName='Internet';AutoTuningLevelEffective='Local';AutoTuningLevelLocal=$fixture.level;AutoTuningLevelGroupPolicy='NotConfigured'}
}
function netsh { throw 'Unexpected localized netsh query' }
`;
  for (const [level, selected] of [['Normal', 'Normal'], ['Restricted', 'Restricted'], ['Disabled', 'Disabled'], ['HighlyRestricted', 'Highly restricted'], ['Experimental', 'Experimental']]) {
    const result = check('set_tcp_auto_tuning_level', mocks, { level });
    assert.equal(result.output.status, 'Enabled', result.output.message);
    assert.equal(result.output.details.selectedOption, selected);
  }
});

test('windowed optimizations distinguish an absent override from invalid or explicit values', windows, () => {
  const mocks = String.raw`
function Test-Path { param($LiteralPath) return $fixture.exists }
function Get-ItemProperty { param($LiteralPath,$Name,$ErrorAction) [pscustomobject]@{DirectXUserGlobalSettings=$fixture.value} }
function New-Item { throw 'CHECK_MUTATION_BLOCKED' }
function New-ItemProperty { throw 'CHECK_MUTATION_BLOCKED' }
`;
  const absent = check('enable_windowed_game_optimizations', mocks, { exists: false, value: '' });
  if (absent.output.status === 'Unsupported') return; // Windows 10 has no such feature.
  assert.equal(absent.output.status, 'Default');
  // The explicit-status branch intentionally retains the legacy plain-text format.
  const script = path.join(root, 'scripts/enable_windowed_game_optimizations/enable_windowed_game_optimizations.ps1').replace(/'/g, "''");
  for (const [value, expected] of [['SwapEffectUpgradeEnable=1;', 'ENABLED'], ['SwapEffectUpgradeEnable=0;', 'DISABLED'], ['SwapEffectUpgradeEnable=oops;', 'UNKNOWN']]) {
    const output = runPowerShell(`$fixture = [pscustomobject]@{exists=$true;value='${value}'}\n${mocks}\n& '${script}' -State Check -Silent`);
    assert.equal(output.stdout.trim(), expected);
  }
});

for (const suffix of ['balanced', 'efficiency', 'performance', 'silent', 'ultimate']) {
  test(`Nova ${suffix}: native failures cannot report success; missing optional settings do not prevent activation`, windows, () => {
    const mocks = String.raw`
$global:active = '381b4222-f694-41f0-9685-ff5bb260df2e'
$global:plan = '11111111-2222-3333-4444-555555555555'
function Get-CimInstance { param($ClassName) [pscustomobject]@{Name='Fixture CPU'} }
function powercfg {
  $command = $args[0]
  $global:LASTEXITCODE = 0
  switch ($command) {
    '/list' { "Energieschema-GUID: $global:plan ($($fixture.name))"; return }
    '/getactivescheme' { "Mode actif : $global:active"; return }
    '-changename' { return }
    '/setactive' { if ($fixture.activationFails) { $global:LASTEXITCODE=5 } else { $global:active=$args[1] }; return }
    default { $global:LASTEXITCODE=$fixture.settingExitCode; return }
  }
}
`;
    const name = `Nova Tweaks ${suffix[0].toUpperCase()}${suffix.slice(1)}`;
    const id = `nova_${suffix}_powerplan`;
    const partial = check(id, mocks, { name, activationFails: false, settingExitCode: 87 }, 'On');
    assert.equal(partial.output.status, 'Enabled', partial.output.message);
    assert.match(partial.output.message, /unsupported processor settings/i);
    const denied = check(id, mocks, { name, activationFails: true, settingExitCode: 0 }, 'On');
    assert.equal(denied.output.status, 'Error');
    assert.equal(denied.status, 1);
    const settingDenied = check(id, mocks, { name, activationFails: false, settingExitCode: 5 }, 'On');
    assert.equal(settingDenied.output.status, 'Error');
  });
}

test('registry-only detection tolerates clean user profiles with no optimization overrides', windows, () => {
  const mocks = String.raw`
function Test-Path { param($Path,$LiteralPath) return $Path -eq 'HKLM:\SYSTEM\CurrentControlSet\Control\Session Manager' }
function Get-ItemProperty {
  param($Path,$Name,$ErrorAction)
  if ($ErrorAction -eq 'SilentlyContinue') { return $null }
  throw [System.Management.Automation.PSArgumentException]::new('Registry value is not configured')
}
function New-Item { throw 'CHECK_MUTATION_BLOCKED' }
function New-ItemProperty { throw 'CHECK_MUTATION_BLOCKED' }
function Set-ItemProperty { throw 'CHECK_MUTATION_BLOCKED' }
function Remove-ItemProperty { throw 'CHECK_MUTATION_BLOCKED' }
`;
  let count = 0;
  for (const file of fs.readdirSync(path.join(root, 'configs')).filter(name => name.endsWith('.json'))) {
    const config = JSON.parse(fs.readFileSync(path.join(root, 'configs', file), 'utf8'));
    if (!config.execution.supports_status_detection) continue;
    const source = fs.readFileSync(path.join(root, 'scripts', config.id, config.execution.script), 'utf8');
    if (!/Get-ItemProperty/.test(source) || /Get-(?:CimInstance|Net|Service|Pnp)|powercfg|bcdedit|netsh|Add-Type|fsutil|Invoke-DisplayHelper|Microsoft\.Win32/.test(source)) continue;
    const result = check(config.id, mocks);
    assert.equal(result.status, 0, `${config.id}: ${result.stdout} ${result.stderr}`);
    assert.ok(['Enabled', 'Disabled', 'Default', 'Unsupported'].includes(result.output.status), `${config.id}: ${result.stdout}`);
    count++;
  }
  assert.ok(count >= 30, `Expected at least 30 registry-only checks; tested ${count}`);
});

test('timer status detection does not delete stale daemon files', windows, () => {
  const source = fs.readFileSync(path.join(root, 'scripts/set_timer_resolution/set_timer_resolution.ps1'), 'utf8');
  const helper = source.slice(source.indexOf('function Get-ActiveState('), source.indexOf('function Wait-ForDaemonState('));
  assert.ok(helper.length > 100 && helper.length < 2000);
  const result = runPowerShell(String.raw`
Set-StrictMode -Version Latest
$ErrorActionPreference='Stop'
$State='Check'
${helper}
function Resolve-StateFilePath { param($Candidate) 'fixture.json' }
function Read-StateFile { param($Path) [pscustomobject]@{stopFile='fixture.stop';token='fixture'} }
function Get-DaemonProcess { param($StatePayload) return $null }
function Remove-FileSafe { throw 'CHECK_MUTATION_BLOCKED' }
if ($null -ne (Get-ActiveState 'fixture.json')) { throw 'Expected no active daemon' }
'OK'
`);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), 'OK');
});
