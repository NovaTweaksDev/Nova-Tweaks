# Changelog

This file records changes described by the project's public Git tags and GitHub release notes. Dates use the public release date.

## 1.1.5 - 2026-12-14

### Fixed

- Keep Game Mode session state, button and status consistent when individual optimizations produce warnings.
- Restore background services without unnecessary protected registry writes, including DPS.
- Improve tweak detection across Windows languages, optional hardware and services, Windows versions and administrator permissions.
- Validate power-plan changes and network settings instead of reporting success after failed commands.
- Correct TCP auto-tuning levels and use the actual system drive for pagefile configuration.
- Improve command palette keyboard navigation and focus handling.

### Changed

- Show successful Game Mode actions in green and individual warnings in yellow.
- Add category-colored Precision Outline tweak icons.
- Show the first five PowerShell script lines in Technical Details, with expand and collapse controls.
- Distinguish default and unsupported tweak states from genuine detection errors.
- Add repeatable PowerShell portability checks and regression coverage for status detection and script previews.

## 1.1.4 - 2026-11-18

### Fixed

- Game Mode now checks the active tweaks instead of relying on saved state, including after a PC restart.
- Fixed issues with game sessions, scheduled maintenance and status updates.
- Service tweaks now report start and stop failures instead of showing success.
- Improved handling of Windows Update settings and cache cleanup.

### Changed

- Updated the sidebar branding with a rounded gradient background and rising particles.

## 1.1.3 - 2026-11-12

### Fixed

- Fixed status checks for Memory Compression and Page Combining by using the administrator broker.

### Changed

- Narrowed the recommended tweak list and made recommended entries easier to spot in list view.

## 1.1.2 - 2026-10-24

### Fixed

- Keep basic storage information available when optional Windows overview counters time out, using an independent volume read and the existing refresh cache.
- Avoid slow managed process CPU-time reads in Overview and isolate optional hardware queries from live counters. Preserve unknown values for protected processes and prevent false activity across reused process IDs or cached readings.
- Align the Overview footer's refresh interval, settings link and last-updated timestamp.

### Added

- Save a selectable monitoring refresh interval from one to ten seconds, with a direct link from the Overview footer to the monitoring settings.

## 1.1.1 - 2026-10-24

### Fixed

- Wait for replaced display recovery helpers to stop before switching profiles or clearing a session.
- Keep the recovery command pipe open until disarm completes, and start cleanup before closing the main window so exiting Nova retains the current resolution.

### Diagnostics and validation

- Record requested and captured display values and recovery helper events without additional polling or display changes.
- The maintainer confirmed manual testing of the revised switching and shutdown flow. The cause of the previously reported brief color artifact has not been established.

## 1.1.0 - 2026-10-24

### Changed

- Refined the Overview, tweak cards, settings, and Game Mode layout and feedback.
- Improved monitoring history, unavailable metric handling, and shutdown cleanup.
- Persist installed-app details across restarts, refresh changed entries selectively, and retain visible sizes and icons during background checks. Recheck sizes weekly or with Reload.
- Added Game Mode background-app controls and session statistics.
- Reuse the process detection worker and tolerate temporary process visibility gaps when restoring display profiles.
- Refined automation status controls and added a subtle ember background to the optional support button, respecting reduced motion.
- Improved tweak-state reporting and automation handling of administrator approval cancellation.
- Integrated the signed Windows release pipeline for regular and Microsoft Store installers.
- Store builds retain the existing product identity and exclude the three previously restricted boot/security tweaks.

### Validation limits

- Hardware-specific sensor readings, display switching, and real system changes require testing on target hardware.
- Microsoft Store publication requires an update submission using the new versioned installer URL in Partner Center.

## 1.0.6 - 2026-10-15

### Added

- Added Display Profiles under Game Mode to capture and switch existing Windows/NVIDIA desktop and gaming display setups.
- Save resolution, refresh rate, output timing, supported scaling, and readable Digital Vibrance together; associate tested profiles with a game executable for automatic switching.
- Confirm display changes within 15 seconds, with an independent recovery journal and actions to restore the previous setup or keep the current settings.

### Changed

- Set the Performance and Ultimate power plans' processor boost mode to Aggressive (value 2). Existing plans receive the new value when reapplied.
- Keep confirmed display modes in Windows' display database across restarts. Output color range is excluded from display profiles.
- Include the NVIDIA NVAPI notices with the desktop distribution.

### Validation

- Passed source linting, interface type checks, the production build, and 343 automated tests; four optional tests were skipped.
- Passed the packaged renderer startup and bundled helper/tweak integrity checks with system operations disabled.
- Verified valid Authenticode signatures for the installer, desktop executable, administrator broker, and elevation helper.

### Limitations

- This is the regular Windows x64 desktop build, separate from the 1.0.5 Store build.
- Display profiles capture modes already provided by Windows and the display driver; they do not create custom resolutions or edit game configuration files.
- Display behavior depends on compatible hardware and drivers. Automated checks do not replace manual confirmation on the target monitor.
- Power-plan changes do not guarantee higher FPS or lower latency.

## 1.0.4 - 2026-10-08

### Fixed

- Automatically start enabled LibreHardwareMonitor sensors after administrator access is approved, including approval through the sidebar after a standard startup.
- Preserve the enabled sensor preference while administrator approval is pending or declined, without repeated automatic UAC prompts.
- Handle administrator approval arriving during an initial monitoring startup attempt without requiring an app restart or toggling sensors off and on.
- Keep waiting for administrator approval separate from sensor startup failures and automatic process recovery.

### Changed

- Show a localized waiting message and an administrator-access action in Overview when hardware sensors are enabled but administrator access is unavailable.
- Reuse the existing administrator broker and monitoring subscription flow; disabled sensors remain disabled and startup administrator approval remains opt-in.

### Validation and limitations

- Added regression coverage for deferred sensor activation, administrator approval, concurrent startup, disabled sensors, and genuine startup failures.
- The full local test suite passed: 285 tests passed and one skipped. Source linting, interface type checks, and the production frontend build passed.
- Real UAC approval and live hardware sensor readings still require manual verification on Windows.

## 1.0.3 - 2026-10-05

### Added

- Added Classic Context Menu, Clipboard Cloud Sync, SSD TRIM, and Windowed Game Optimizations tweaks with catalog-backed execution and status detection.
- Added an opt-in setting to request administrator access when the app starts; the default remains manual approval using the sidebar button for each app session.
- Added journaled Nova backup restoration with progress reporting, explicit continuation of interrupted restores, and validation against changed backups or tweak scripts.
- Added source linting, desktop interface type checks, and a packaged application smoke test to CI and Windows releases.

### Changed

- Split main-process IPC registration and renderer action hooks into focused modules while retaining the Electron and React architecture.
- Centralized tweak timeout validation and metadata normalization.
- Refined notification and backup restore presentation and improved responsive monitoring rows for multiple GPUs and network adapters.
- Updated development dependencies and generated release notes directly from the matching changelog version.

### Fixed

- Prevented background operations from initiating administrator approval before explicit session approval.
- Fixed the Classic Context Menu parameter contract and status output.
- Regenerated bundled tweak integrity metadata before local Electron startup so newly added tweak files are included.
- Removed an unsupported profile assignment from Clipboard Cloud Sync.
- Coordinated development process shutdown to avoid leaving a renderer running after Electron exits or fails.
- Blocked competing tweak execution during restoration and rejected restore continuation when execution fingerprints no longer match.

### Validation and limitations

- Automated source checks and Windows packaging smoke validation cover the release pipeline; real UAC, registry changes, and interrupted restoration still require the documented disposable Windows VM checks.
- Administrator detection is unchanged. An application explicitly launched with elevated Windows credentials remains elevated.
- The installer is unsigned; Windows can display an unknown-publisher warning.
- Performance-related tweaks depend on Windows version, hardware, and workload; no universal FPS improvement is claimed.

## 1.0.2 - 2026-09-20

### Fixed

- Fixed Game Mode deactivation status so an active preset immediately reports that it is being disabled.
- Restored the complete seven-action Game Mode activation sequence instead of skipping actions that were already active.
- Hardened Game Mode against concurrent execution and incomplete restore snapshots, with regression coverage for activation and deactivation.

[Release notes](https://github.com/NovaTweaksDev/Nova-Tweaks/releases/tag/v1.0.2)

## 1.0.2 Preview - 2026-09-20

### Added

- Added a persistent 30-day game-session history with saved performance reports.
- Expanded the known-game catalog and runtime monitoring details.

### Changed

- Refined the desktop interface, navigation, tweak cards, detail panels, notifications, and monitoring views.
- Improved Game Mode runtime tuning, session reports, memory insights, and processor-affinity feedback.
- Improved backup, overview, settings, and automation presentation while preserving their existing behavior.

### Fixed

- Fixed local administrator-broker identity forwarding for Game Mode runtime tuning.
- Fixed total system RAM reporting in completed game-session insights.
- Hardened memory-compression, page-combining, TCP auto-tuning, and NVIDIA display tweak execution.
- Improved bundled monitoring-sidecar integrity validation and hardware-monitor configuration.

[Release notes](https://github.com/NovaTweaksDev/Nova-Tweaks/releases/tag/preview-v1.0.2)

## 1.0.1 Preview - 2026-09-10

### Changed

- Removed the separate .NET 8 Desktop Runtime requirement for hardware monitoring.
- Kept tweak details visible while scrolling the tweak list.
- Localized release information and displayed the actual published GitHub release.
- Updated the Competitive NVIDIA profile preset.

### Fixed

- Fixed administrator approval and elevated worker communication.

[Release notes](https://github.com/NovaTweaksDev/Nova-Tweaks/releases/tag/preview-v1.0.1)

## 1.0.0 Preview - 2026-09-10

### Added

- Published the first public unsigned Windows preview for evaluation and compatibility testing.

The public release notes do not provide a more detailed change list for this version.

[Release notes](https://github.com/NovaTweaksDev/Nova-Tweaks/releases/tag/preview-v1.0.0)
