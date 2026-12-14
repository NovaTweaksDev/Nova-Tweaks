const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const translations = require('../../locales/en.json');

const source = fs.readFileSync(path.join(__dirname, 'GameModePanel.jsx'), 'utf8');
const formatter = source.slice(source.indexOf('function formatBackgroundIncomplete('), source.indexOf('const POLL_INTERVAL_MS'));
const feedback = source.slice(source.indexOf("      let backgroundWarning = '';"), source.indexOf('      const hasAppliedSteps ='));

function t(key, values = {}) {
  const text = key.split('.').reduce((value, part) => value?.[part], translations) || values.defaultValue || key;
  return text.replace(/\{\{(\w+)\}\}/g, (_, name) => values[name] ?? '');
}

function summarize(backgroundResult, { restoring = false, failures = [] } = {}) {
  return vm.runInNewContext(`${formatter}\n${feedback}\n({ backgroundWarning, progressSteps, failedTweaks });`, {
    backgroundResult, shouldDisablePreset: restoring, failedTweaks: [...failures],
    progressSteps: [{ id: 'power_plan', label: 'Power plan', status: 'success' }], t
  });
}

test('a tray-only Discord instance is identified as a warning while successful tweaks and services stay successful', () => {
  const result = summarize({ ok: false, code: 'GAME_MODE_BACKGROUND_PARTIAL', state: {
    entries: [{ name: 'WSearch', phase: 'changed' }, { name: 'DiagTrack', phase: 'changed' },
      { name: 'Spooler', phase: 'skipped', code: 'ALREADY_DISABLED' }],
    apps: [{ pid: 1, name: 'Discord.exe', status: 'skipped', code: 'APP_CLOSE_UNSUPPORTED' }]
  } });
  assert.equal(result.failedTweaks.length, 0);
  assert.match(result.backgroundWarning, /^Game Mode applied\./);
  assert.match(result.backgroundWarning, /Discord\.exe: Normal exit unavailable/);
  assert.equal(result.progressSteps.filter(step => step.status === 'success').length, 4);
  assert.equal(result.progressSteps.at(-1).status, 'warning');
});

test('a rolled-back service change is a warning and real preset failures are preserved', () => {
  const result = summarize({ ok: false, code: 'GAME_MODE_BACKGROUND_PARTIAL', state: {
    entries: [{ name: 'WSearch', phase: 'restored', code: 'SERVICE_CHANGE_FAILED' }], apps: []
  } }, { failures: ['DNS'] });
  assert.equal(result.failedTweaks[0], 'DNS');
  assert.equal(result.progressSteps.at(-1).status, 'warning');
  assert.match(result.backgroundWarning, /WSearch: Change failed/);
});

test('successful minimization has no warning; incomplete restoration remains an explicit warning', () => {
  assert.equal(summarize({ ok: true, state: { entries: [], apps: [] } }).backgroundWarning, '');
  const result = summarize({ ok: false, code: 'GAME_MODE_RESTORE_INCOMPLETE', state: {
    entries: [{ name: 'WSearch', phase: 'conflict', code: 'SERVICE_STATE_CONFLICT' }], apps: []
  } }, { restoring: true });
  assert.match(result.backgroundWarning, /restoration incomplete.*WSearch/);
  assert.equal(result.failedTweaks.length, 0);
  assert.equal(result.progressSteps.at(-1).status, 'warning');
});

test('a background failure without individual results gets its own warning step', () => {
  const result = summarize({ ok: false, code: 'GAME_MODE_BACKGROUND_FAILED' });
  assert.equal(result.progressSteps[0].status, 'success');
  assert.equal(result.progressSteps.at(-1).id, 'background');
  assert.equal(result.progressSteps.at(-1).status, 'warning');
  assert.match(result.progressSteps.at(-1).label, /GAME_MODE_BACKGROUND_FAILED/);
});

async function refreshPreset({ tweaksActive = true, timerActive = true, catalogOk = true, phase = 'partial', entries = [], persistedActive = true } = {}) {
  const { isPresetTweakActive } = await import('./gameModePresetPolicy.mjs');
  const refreshStart = source.indexOf('  async function refreshPresetState()');
  const refreshSource = source.slice(refreshStart, source.indexOf('  useEffect(', refreshStart));
  let message;
  let active;
  let tone;
  let needsRestore;
  const refresh = vm.runInNewContext(`${formatter}\n${refreshSource}\nrefreshPresetState;`, {
    window: { desktopApi: {
      getGameModeState: async () => ({ ok: true, state: { active: persistedActive, restoreSnapshot: [{ id: 'power_plan' }] } }),
      getGameModeBackgroundState: async () => ({ ok: true, state: { pendingRestore: true, phase, entries,
        apps: [{ name: 'Discord.exe', status: 'skipped', code: 'APP_CLOSE_UNSUPPORTED' }] } })
    } },
    setPresetActive: value => { active = value; }, setPresetTone: value => { tone = value; },
    setPresetNeedsRestore: value => { needsRestore = value; },
    loadPresetCatalog: async () => ({ ok: catalogOk, tweaks: [] }),
    resolvePresetTweaks: () => [
      { presetDefinition: { id: 'power_plan' }, tweak: { currentState: tweaksActive ? 'enabled' : 'disabled' } },
      { presetDefinition: { id: 'set_timer_resolution', expectedResolution: '0.5' },
        tweak: { currentState: timerActive ? 'enabled' : 'disabled', selectedResolution: '0.5' } }
    ],
    presetStateRefreshRunRef: { current: 0 },
    isPresetTweakActive, setPresetMessage: value => { message = value; }, t
  });
  const result = await refresh();
  return { active, needsRestore, message, tone, result };
}

test('reopening Game Mode retains the concrete Discord warning with verified active tweaks', async () => {
  const state = await refreshPreset();
  assert.equal(state.active, true);
  assert.equal(state.needsRestore, true);
  assert.equal(state.tone, 'warning');
  assert.match(state.message, /Discord\.exe: Normal exit unavailable/);
  assert.doesNotMatch(state.message, /restoration is pending/);
});

test('after reboot a missing timer disables Game Mode despite persisted restore snapshots', async () => {
  const state = await refreshPreset({ timerActive: false, phase: 'restored' });
  assert.equal(state.active, false);
  assert.equal(state.result, false);
  assert.equal(state.needsRestore, true);
});

test('a stale preset check cannot overwrite a newer disabled result', async () => {
  const { isPresetTweakActive } = await import('./gameModePresetPolicy.mjs');
  const start = source.indexOf('  async function refreshPresetState()');
  const body = source.slice(start, source.indexOf('  useEffect(', start));
  let finishOld;
  let entered;
  const pending = new Promise((resolve) => { finishOld = resolve; });
  const started = new Promise((resolve) => { entered = resolve; });
  let requests = 0;
  let active;
  const refresh = vm.runInNewContext(`${body}\nrefreshPresetState;`, {
    presetStateRefreshRunRef: { current: 0 },
    window: { desktopApi: { getGameModeState: async () => ({}), getGameModeBackgroundState: async () => ({}) } },
    setPresetNeedsRestore() {}, setPresetTone() {}, setPresetMessage() {},
    setPresetActive: (value) => { active = value; },
    loadPresetCatalog: async () => { if (++requests === 1) { entered(); return pending; } return { ok: false }; },
    resolvePresetTweaks: () => [{ tweak: { currentState: 'enabled' }, presetDefinition: {} }],
    isPresetTweakActive
  });
  const old = refresh();
  await started;
  await refresh();
  finishOld({ ok: true, tweaks: [] });
  await old;
  assert.equal(active, false);
});

test('individual tweak and service failures keep an enabled session with a warning', async () => {
  for (const options of [
    { tweaksActive: false }, { timerActive: false }, { catalogOk: false }, { phase: 'prepared' },
    { entries: [{ name: 'WSearch', phase: 'restored', code: 'SERVICE_CHANGE_FAILED' }] }
  ]) {
    const state = await refreshPreset(options);
    assert.equal(state.active, true);
    assert.equal(state.tone, 'warning');
    assert.equal(state.needsRestore, true);
  }
});

test('preparation alone, recovered and explicitly disabled sessions never count as enabled', async () => {
  for (const options of [{ phase: 'prepared', persistedActive: false }, { phase: 'recovery_required' }, { phase: 'restored' }, { persistedActive: false }]) {
    const state = await refreshPreset(options);
    assert.equal(state.active, false);
    assert.equal(state.needsRestore, true);
  }
});

async function runPreset({ failedId, rejectedId, restoring = false, backgroundResult, persistenceOk = true } = {}) {
  const policy = await import('./gameModePresetPolicy.mjs');
  const definitions = [{ id: 'power_plan', label: 'Power plan' }, { id: 'set_dns_provider', label: 'DNS' }];
  const resolvedTweaks = definitions.map(presetDefinition => ({ presetDefinition, tweak: {
    id: presetDefinition.id, name: presetDefinition.label, currentState: 'disabled'
  } }));
  const originalSnapshot = policy.createPresetRestoreSnapshot(resolvedTweaks);
  const saved = [];
  const executions = [];
  const statuses = [];
  let backgroundCalls = 0;
  let active;
  let needsRestore;
  const start = source.indexOf('  async function runGameModePreset()');
  const body = source.slice(start, source.indexOf('  async function startSession(', start));
  const run = vm.runInNewContext(`${formatter}\n${body}\nrunGameModePreset;`, {
    ...policy, t, Date,
    GAME_MODE_PRESET_TWEAKS: definitions, canUsePremium: true,
    presetActive: restoring, presetNeedsRestore: restoring, presetRestoreSnapshot: [],
    presetOperationInFlightRef: { current: false }, presetStateRefreshRunRef: { current: 0 },
    setPresetPending() {}, setPresetMessage() {}, setPresetTone() {}, setPresetRestoreSnapshot() {},
    setPresetActive: value => { active = value; }, onRuntimeStatusChange: value => statuses.push(value),
    loadPresetCatalog: async () => ({ ok: true, tweaks: [] }), resolvePresetTweaks: () => resolvedTweaks,
    refreshPresetState: async () => { active = false; },
    persistPresetState: async value => { saved.push(value); needsRestore = value.restoreSnapshot.length > 0; return { ok: persistenceOk }; },
    executeRemoteTweak: async ({ id }) => {
      executions.push(id);
      if (id === rejectedId) throw new Error('Execution rejected');
      return { ok: failedId !== 'all' && id !== failedId };
    },
    window: { desktopApi: {
      getGameModeState: async () => ({ ok: true, state: { restoreSnapshot: restoring ? originalSnapshot : [] } }),
      getGameModeBackgroundState: async () => ({ ok: true, state: { pendingRestore: restoring } }),
      prepareGameModeBackground: async () => ({ ok: true }),
      applyGameModeBackground: async () => { backgroundCalls++; return backgroundResult || { ok: true, state: { entries: [], apps: [] } }; },
      restoreGameModeBackground: async () => { backgroundCalls++; return backgroundResult || { ok: true, state: { entries: [], apps: [] } }; }
    } }
  });
  await run();
  return { active, needsRestore, saved, executions, statuses, backgroundCalls };
}

test('activation continues after a failed or rejected tweak, persists enabled and reports a warning', async () => {
  for (const options of [{ failedId: 'power_plan' }, { rejectedId: 'power_plan' }]) {
    const result = await runPreset(options);
    assert.equal(result.active, true);
    assert.equal(result.saved.at(-1).active, true);
    assert.equal(result.needsRestore, true);
    assert.equal(result.executions.join(','), 'power_plan,set_dns_provider');
    assert.equal(result.backgroundCalls, 1);
    assert.equal(result.statuses.at(-1).status, 'warning');
    assert.equal(result.statuses.at(-1).steps[0].status, 'warning');
    assert.match(result.statuses.at(-1).message, /Game Mode applied.*Power plan/);
  }
});

test('DPS partial minimization keeps the preset enabled with a service warning', async () => {
  const result = await runPreset({ backgroundResult: { ok: false, code: 'GAME_MODE_BACKGROUND_PARTIAL', state: {
    entries: [{ name: 'DPS', phase: 'restoring', code: 'SERVICE_CHANGE_FAILED' }], apps: []
  } } });
  assert.equal(result.active, true);
  assert.equal(result.statuses.at(-1).status, 'warning');
  assert.match(result.statuses.at(-1).message, /DPS: Change failed/);
});

test('a complete activation failure cannot count a rolled-back service as an applied optimization', async () => {
  const result = await runPreset({ failedId: 'all', backgroundResult: { ok: false, code: 'GAME_MODE_BACKGROUND_PARTIAL', state: {
    entries: [{ name: 'DPS', phase: 'restored', code: 'SERVICE_CHANGE_FAILED' }], apps: []
  } } });
  assert.equal(result.active, false);
  assert.equal(result.saved.at(-1).active, false);
  assert.equal(result.needsRestore, true);
  assert.equal(result.statuses.at(-1).status, 'warning');
});

test('incomplete DPS restoration disables the session but retains the original snapshot for retry', async () => {
  const result = await runPreset({ restoring: true, backgroundResult: { ok: false, code: 'GAME_MODE_RESTORE_INCOMPLETE', state: {
    entries: [{ name: 'DPS', phase: 'restoring', code: 'SERVICE_CHANGE_FAILED' }], apps: []
  } } });
  assert.equal(result.active, false);
  assert.equal(result.needsRestore, true);
  assert.equal(result.saved.at(-1).restoreSnapshot.length, 2);
  assert.equal(result.statuses.at(-1).status, 'warning');
  assert.match(result.statuses.at(-1).message, /restoration incomplete.*DPS/);
});

test('successful restoration clears the snapshot; failed persistence never reports success', async () => {
  const restored = await runPreset({ restoring: true });
  assert.equal(restored.active, false);
  assert.equal(restored.needsRestore, false);
  assert.equal(restored.statuses.at(-1).status, 'success');
  assert.match(restored.statuses.at(-1).message, /^Nova Game Mode disabled\./);
  const failed = await runPreset({ persistenceOk: false });
  assert.equal(failed.statuses.at(-1).status, 'error');
  assert.notEqual(failed.active, true);
});

test('successful activation keeps the button enabled and explicitly names activation in the green completion', async () => {
  const activated = await runPreset();
  assert.equal(activated.active, true);
  assert.equal(activated.saved.at(-1).active, true);
  assert.equal(activated.statuses.at(-1).status, 'success');
  assert.match(activated.statuses.at(-1).message, /^Nova Game Mode applied\./);
  assert.doesNotMatch(activated.statuses.at(-1).message, /disabled/i);
});
