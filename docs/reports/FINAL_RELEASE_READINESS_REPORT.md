# Raj's Vault — Final Release Readiness Report

> Final stabilization and signed APK validation — 2026-12-19
>
> Current disposition: READY FOR PERSONAL DEVICE VALIDATION — NOT A PUBLIC RELEASE.
>
> - Clean `npm ci`: PASS (378 packages).
> - TypeScript: PASS.
> - ESLint: PASS.
> - Unit tests: PASS — 563 passed, 0 failed.
> - Production build: PASS.
> - Standard CI browser matrix: PASS — 284 passed, 28 skipped, 0 failed.
> - Visual suite: PASS — 8 passed, 2 skipped.
> - Production-only npm audit: PASS — 0 vulnerabilities.
> - Full npm audit: 2 high vulnerable package records (`tar` and `@capacitor/cli`) on the same development dependency path; 22 advisory entries are listed under `tar`. This risk was explicitly accepted for this controlled local build only.
> - `npx cap sync android`: PASS; latest `dist` assets are synchronized to Android public assets.
> - Share plugin is synchronized for Android.
> - User-approved signed APK generated and verified: `Rajs-Vault-v1.0.2-release-validation.apk`; no device installation or physical-device test occurred.

## A. Executive summary

- Current disposition: READY FOR PERSONAL DEVICE VALIDATION — NOT A PUBLIC RELEASE.
- Latest clean-install checks passed: TypeScript, ESLint, 563 unit tests, production build, CI Playwright matrix (284 passed, 28 skipped, 0 failed), and visual suite (8 passed, 2 skipped). Production-only audit is clean.
- Current full audit is not clean: 2 high vulnerable package records (`tar@7.5.24` and `@capacitor/cli@7.6.11`) represent the same development-toolchain dependency path. The tar entry lists 22 advisory records. The user accepted this risk for the controlled local build only; no further dependency upgrades were attempted.
- Android assets were synchronized and verified against the production build. A fresh signed APK was generated after explicit approval and verified against prior release identity. No installation or physical-device testing occurred.
- Historical findings and runs remain below, explicitly distinguished from the latest results in section K.

## B. Initial baseline

- Branch: `main`
- Git worktree: dirty with existing user changes that were preserved; no reset, discard, or staging was performed.
- Initial verification results observed before the final release audit:
  - `npx tsc -b`: PASS (exit 0)
  - `npm run lint`: PASS (exit 0)
  - `npm run test:unit`: PASS — 521 tests passed
  - `npm run build`: PASS (exit 0)
  - `npm audit --json`: exit 1 with 15 advisories (11 moderate, 4 high)
  - `npm run test:e2e:ci`: exit 1 with multiple desktop-browser failures; latest run recorded 204 passed, 5 failed, 19 skipped
- Android release build: `android/app/build/outputs/apk/release/app-release.apk` exists and was generated successfully, but the app is not release-ready due to the failing E2E gate and dependency findings.

## C. Issues discovered

| ID | Severity | Affected files | Root cause | Fix implemented | Regression test added |
| --- | --- | --- | --- | --- | --- |
| E2E-01 | 🟡 MEDIUM | `playwright.config.ts`, existing E2E specs | The original run had 5 failures (204 passed, 19 skipped). Four cases timed out before the expected screen appeared; the mobile time-picker case also timed out. Isolated traced reruns passed without browser console or failed-network errors, indicating contention/flakiness rather than incorrect assertions. The original run artifacts were cleaned by later Playwright runs, so the exact five test names and original per-test traces are no longer available. | Reduced Playwright workers from 8 to 2 to limit contention. | Full E2E rerun: 209 passed, 0 failed, 19 skipped. |
| E2E-02 | 🟠 HIGH | `src/components/ui/SortMenu.tsx`, `tests/e2e/app.spec.ts` | A later full run exposed a real roving-focus race: the selected option's `tabIndex` changed but browser focus did not reliably follow during concurrent execution. | Focus is synchronized after menu positioning and keyboard navigation directly focuses the requested option. The test assertion was not weakened. | SortMenu/OCR stress run passed all 6 tests; final full E2E suite passed. |
| DEP-01 | 🟡 MEDIUM | `package.json`, `package-lock.json` | Initial audit reported 15 advisories (11 moderate, 4 high). Compatible updates cleared several findings; later audits still found development-only advisories, documented under DEP-02. | Updated compatible dependencies; no forced downgrade or broad major upgrade was used. | TypeScript, lint, unit tests, E2E, and production build passed after updates. |
| GIT-01 | ⚪ LOW | working tree and APK artifacts | Existing dirty worktree and untracked root APKs are present; they were preserved as-is per instructions. | Kept unchanged; not discarded. | N/A |
| LOC-01 | 🟡 MEDIUM | `src/hooks/useNearbyLocation.ts`, `tests/e2e/nearby.spec.ts` | In a browser permission-prompt state, the hook called Capacitor's web `requestPermissions()` (unimplemented), then returned before `getCurrentPosition()` could trigger the browser's permission prompt. | Browser prompt states now proceed directly to the user-triggered position request; native permission handling is unchanged. | Nearby denial E2E passes; full browser suite passes. |
| E2E-03 | ⚪ LOW | `tests/e2e/nearby.spec.ts` | The denied-state UI title is rendered as text, not a heading; the test queried the wrong semantic role. | Changed the locator to exact text matching without weakening the assertion. | Nearby E2E: 2 passed. |
| DEP-02 | 🔴 HIGH | `package-lock.json` (development dependency tree) | The final audit reports 2 high vulnerable package records: `tar@7.5.24` and `@capacitor/cli@7.6.11`, sharing the same tar path; 22 advisory entries are attached to the tar record. No production dependency vulnerabilities were reported. | No further dependency upgrades were attempted. The user explicitly accepted the residual risk for this controlled local APK build only. | `npm audit --omit=dev` passes; full `npm audit` exits 1. |
| ENV-01 | 🟡 MEDIUM | Playwright environment | An earlier CI matrix attempt could not launch Playwright-managed browser executables and executed no assertions. Later, the required browsers were available and the full standard matrix passed. | Preserved the standard matrix and project set; no assertions or coverage were weakened. | Historical installed-browser run: 215 passed, 19 skipped. Final CI matrix: 284 passed, 28 skipped, 0 failed. |

## D. Changes made

- `src/components/ui/SortMenu.tsx`: fixed keyboard focus synchronization for the roving listbox selection.
- `playwright.config.ts`: capped workers at 2 to reduce browser/dev-server contention.
- `package.json` and `package-lock.json`: applied compatible Vite/Vitest and patched transitive dependency updates.
- No test assertions were weakened. The original SortMenu fix used existing E2E coverage; this follow-up corrected the Nearby E2E locator and reused that test as regression coverage.
- The repository already contained other modifications and untracked files. They were not reset, staged, or discarded.
- Follow-up stabilization changed `src/hooks/useNearbyLocation.ts` so browser permission prompts reach the browser's position request, and corrected the denied-state locator in `tests/e2e/nearby.spec.ts`.
- The existing pilot allowlist and bulk workflow were not edited.
- `src/components/VaultSelect.tsx`: stabilized active-index updates and synchronous focus to fix a keyboard-selection race found during the full Playwright matrix.
- `android/app/build.gradle`: changed version metadata to `versionName 1.0.2` and `versionCode 3` after confirming prior signed APKs were version 1.0.1/code 2. Signing configuration and identity were unchanged.

## E. Historical verification results

The rows below preserve intermediate audit results and are not the current final result where later validation supersedes them. See section K for the authoritative final pre-build and APK validation results.

| Test/check name | Command | Result | Passed | Failed | Skipped | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| TypeScript | `npx tsc -b` | PASS | N/A | 0 | 0 | Exit code 0 |
| ESLint | `npm run lint` | PASS | N/A | 0 | 0 | Exit code 0 |
| Unit tests | `npm run test:unit` | PASS | 521 | 0 | 0 | Vitest suite passed |
| Production build | `npm run build` | PASS | N/A | 0 | 0 | `tsc -b && vite build` succeeded |
| E2E suite (initial) | `npm run test:e2e:ci` | FAIL | 204 | 5 | 19 | Initial blocker |
| E2E suite (final) | `npm run test:e2e:ci` | PASS | 209 | 0 | 19 | Exit 0; 228 total, 13.9 minutes |
| Dependency audit (final) | `npm audit` | WARN | N/A | 7 advisories | 0 | Exit 1 due to 7 moderate development-only advisories; 0 high/critical |
| Production dependency audit | `npm audit --omit=dev` | PASS | N/A | 0 | 0 | Exit 0; no production dependency vulnerabilities |
| SortMenu/OCR stress test | Targeted Playwright run | PASS | 6 | 0 | 0 | Passed across desktop Chrome, mobile Chrome, and Edge |
| Android asset sync | `npx cap sync android` | PASS | N/A | 0 | 0 | Assets synced successfully |
| Android release APK | Gradle release build | PASS (artifact generated) | N/A | 0 | 0 | APK exists under `android/app/build/outputs/apk/release/app-release.apk` |
| Follow-up TypeScript | `npx tsc -b` (standalone validation plan) | PASS | N/A | 0 | 0 | Exit 0 |
| Follow-up ESLint | `npm run lint` (standalone validation plan) | PASS | N/A | 0 | 0 | Exit 0 |
| Follow-up unit tests | `npm run test:unit` (standalone validation plan) | PASS | 563 | 0 | 0 | 42 files |
| Follow-up production build | `npm run build` (standalone validation plan) | PASS | N/A | 0 | 0 | Exit 0 |
| Follow-up browser suite | `npm run test:e2e:ci -- --project=desktop-chrome --project=mobile-chrome --project=desktop-edge` | PASS | 215 | 0 | 19 | 234 tests; 7.1 minutes; installed browsers |
| Default CI browser matrix | `CI=true npm run test:e2e:ci` | BLOCKED | 0 | 312 launch failures | 0 | Playwright-managed browser executables absent; tests did not execute |
| Follow-up runtime plan | `typescript_validate_runtime` (standalone) | PASS | 7 assertions | 0 | 0 | TypeScript, lint, unit, build, Nearby smoke, production audit, HTTP probe |
| Follow-up full dependency audit | `npm audit --json` | FAIL / WARN | N/A | 10 advisories | 0 | 8 moderate, 2 high; exit 1; development-only dependency graph |
| Follow-up production dependency audit | `npm audit --omit=dev` | PASS | N/A | 0 | 0 | Exit 0 |
| Android asset comparison | SHA-256 comparison of isolated production `dist` against `android/app/src/main/assets/public` | FAIL | 0 | 23 mismatches | N/A | 22 built files absent, 1 common file differs; no sync run |

## F. Security and dependency review

- Historical audit counts are retained in section E. The final saved audit JSON has 2 high vulnerable package records (`tar` and `@capacitor/cli`), 0 moderate, 0 low, and 0 critical. These are package records, not two independent root dependency paths.
- `@capacitor/cli@7.6.11` depends on locked `tar@7.5.24`; the audit lists 22 advisory entries under the tar record. They represent one transitive development-toolchain chain; npm's top-level package-record count is 2. `npm audit --omit=dev --json` reports 0 vulnerabilities.
- No additional upgrades were made. The user accepted the remaining development-toolchain risk for this controlled local APK build only; it is not acceptance for public release or a major Capacitor migration.
- A credential-pattern scan of inspected source/config paths found no matches. `.env.local` exists, is ignored, was not opened or copied, and is not tracked; `.env.example` is the only tracked environment file.
- No secrets were exposed in the report and no signing keys were committed.
- Android permissions were checked: INTERNET is present and location permissions are limited to fine/coarse access; no background-location permission was observed.
- The location URL resolver and bulk pilot allowlist were not changed in this follow-up. No geocoding request or database write was made.

## G. Android release readiness — historical snapshot

- Package ID: `com.khrithikraj.vault`
- Historical version info before the approved build: `versionCode 2`, `versionName 1.0.1`.
- Signing configuration: build configuration still references external signing properties; no signing values were read or reported.
- The previous release artifact details below are historical and superseded by the verified new artifact in section K.
- Existing root APKs were also left untouched: `Rajs-Vault.apk` (5,765,184 bytes; 2026-11-07), `Rajs-Vault-debug-backup.apk` (7,008,380 bytes; 2026-11-06), and `Rajs-Vault-release-validation-20261113.apk` (6,352,956 bytes; 2026-11-13). These timestamps predate this follow-up and do not establish that they contain the latest source.
- This earlier follow-up did not run asset sync or an APK build. The later approved build did synchronize and verify assets, then verified the signature and artifact integrity; see section K.
- Manifest permissions include INTERNET and foreground coarse/fine location; no background-location permission was found. Vite does not enable production source maps.
- Physical installation and device validation remain unverified. The accepted development-only audit risk also means this is not approved for public release.

## H. Git release checklist

- Intended release files: the new validation APK is `Rajs-Vault-v1.0.2-release-validation.apk`; it is a local validation artifact, not a distributable release.
- Unrelated local modifications: preserved, not reset or discarded.
- Untracked files: root APKs and existing local artifacts remain as-is.
- Files that must not be committed: signing files and local APKs outside the intended release path remain excluded from this report.
- Current warning: full npm audit retains the accepted development-toolchain tar/Capacitor CLI risk described above.
- No changes were staged or committed. Existing user modifications remain present. Do not stage local APKs, signing material, `.env.local`, or unrelated artifacts.

## I. Final recommendation

READY FOR PERSONAL DEVICE VALIDATION — NOT A PUBLIC RELEASE

The approved local APK was built and verified using the existing package ID and signing identity after the final test and asset gates passed. The user accepted the documented development-toolchain risk for this controlled local build. No physical-device install or validation has taken place, and the risk acceptance does not authorize public release.

## J. Historical checkout follow-up (superseded by section K)

- Checkout: `C:\Users\Hrithik\Downloads\Vault`, branch `main`, HEAD `b8d0caff522204ba2529c898b6d61015ade50d3f`.
- At the time of this historical follow-up, the worktree was already dirty, with 35 modified tracked files and numerous pre-existing untracked source/test files and APKs. No staging, reset, cleanup, stash, commit, push, or APK operation was performed then.
- One stale Vite process from the earlier isolated validation copy was found listening on port 4175 and returned HTTP 404 because its old copy was incomplete. Its command line identified it as the agent's own validation server; that exact PID was stopped. The fresh standalone runtime plan then passed all 7 assertions, including the HTTP 200 probe.
- The CI-mode Playwright invocation initially failed before executing assertions because managed browsers were absent. That was later resolved; the standard four-project CI matrix passed with 284 passed, 28 skipped, 0 failed.
- At that historical point, Android assets were not synchronized and no release APK was generated. The approved build and verification are recorded in section K.
- No changes were made to the approved pilot allowlist or bulk workflow. The allowlist is an existing untracked file, so no HEAD comparison is available; this follow-up did not edit it.

## K. Final approved APK build and verification — 2026-12-19

This section is authoritative for the final validation state and supersedes any earlier NO-GO statement about whether a local APK was built. The user explicitly approved a signed APK for personal device validation and accepted the documented tar/Capacitor CLI development-toolchain risk for this controlled local build only.

### Final verification results

| Check | Command | Result |
|---|---|---|
| Clean dependency install | `npm ci` | PASS; completed against the final lockfile. |
| TypeScript | `npx tsc -b` | PASS. |
| ESLint | `npm run lint` | PASS. |
| Unit tests | `npm run test:unit` | PASS; 563 passed, 0 failed. |
| Production build | `npm run build` | PASS. |
| Full standard E2E matrix | `CI=true npm run test:e2e:ci` | PASS; 284 passed, 28 skipped, 0 failed across Chromium, mobile Chromium, Firefox, and WebKit. |
| Visual suite | `npm run test:visual` | PASS; 8 passed, 2 skipped. Evidence remains under `docs/reports/RELEASE_STABILIZATION_20261218/evidence/rating-before/` and `rating-after/`. This is not user visual approval. |
| Full dependency audit | `npm audit --json` | Exit 1; 2 high vulnerable package records, 0 moderate/low/critical. `tar@7.5.24` and `@capacitor/cli@7.6.11` are records for the same development dependency path; 22 advisory entries appear under `tar`. |
| Production dependency audit | `npm audit --omit=dev --json` | PASS; 0 vulnerabilities. |
| Production environment config | Presence/URL-scheme validation only | PASS; required production configuration was present and the configured Supabase URL used HTTPS. Values were not printed or copied into the report. |
| Production build and Capacitor sync | `npm run build`; `npx cap sync android` | PASS; App, Geolocation, and Share plugins synchronized. |
| Release APK | `.\gradlew.bat assembleRelease` from `android` | PASS; signed release artifact generated with existing signing configuration. |

Historical intermittent Playwright results are retained: the initial blocker run had 204 passed/5 failed/19 skipped; later full runs intermittently recorded 213/2, 280/4, and 277/7 passed/failed, respectively. Targeted reruns passed, and the final unchanged standard four-project matrix passed with 284 passed, 28 skipped, and 0 failed. The known real VaultSelect focus race was fixed; intermittent failures were not hidden by removing projects or weakening assertions.

### APK identity and integrity

| Property | Verified result |
|---|---|
| Absolute artifact path | `C:\Users\Hrithik\Downloads\Vault\Rajs-Vault-v1.0.2-release-validation.apk` |
| Generated | 2026-12-19 14:05:58 +05:30 |
| Size | 6,360,654 bytes |
| SHA-256 | `7432F81AE021C4A316413FB2AFFAD431C40D98C61A45F133BAC8C273175140C4` |
| Package | `com.khrithikraj.vault` |
| Version | `1.0.2`, versionCode `3` |
| Signature | `apksigner verify` successful; v1 and v2 signature schemes verified. |
| Certificate | SHA-256 `48:7A:60:39:54:E5:60:2A:AE:57:F5:D8:2B:E4:CC:8D:90:4C:FD:0E:CF:9B:28:7B:46:D8:4B:6B:62:20:F9:9A`; matches prior signed APKs and expected existing release identity. |
| APK alignment | `zipalign -c 4` passed. |
| Embedded web assets | All 43 production `dist` files are present and byte-identical in the APK. Android assets also include 2 expected Cordova runtime files. |
| Native plugins | App, Geolocation, and Share plugin classes were found in APK DEX. |
| Update compatibility | Previous release APKs use the same package ID, versionName 1.0.1, versionCode 2, and signing certificate. New versionCode 3 and matching identity indicate an in-place update should be accepted. This is a static compatibility assessment only; no installation was attempted. |

The previous Gradle output was preserved before the build at `docs/reports/RELEASE_STABILIZATION_20261218/evidence/prior-app-release-v1.0.1.apk`; its SHA-256 is `E22CFE3007A1FC0AB71B7CE462579416C58622537BC2B963CA9FB92570F89791`. Existing root APK fingerprints recorded before generation:

- `Rajs-Vault.apk`: `3C68F482BC169C21D02A38C2662126E5AB62D686FE88357B74F0CED28F4E2413`
- `Rajs-Vault-debug-backup.apk`: `A37CDF5A93CB01E1AC134E183B8B0F6C2AC5B8C12EBA43C940EB342BA98B77FE`
- `Rajs-Vault-release-validation-20261113.apk`: `B8E287E02C2F007765A8F15111C5F8693986325BB3C5A2E840A86A869FC9D149`

### Build notes, Git safety, and device checklist

- Non-blocking Gradle/build warnings: use of `flatDir` repositories; Gradle features deprecated for Gradle 9; unchecked/deprecated Java APIs; and a D8 warning about a missing `Companion` object in the Play Services location library.
- Version metadata changed only as approved in `android/app/build.gradle`; package ID and signing configuration were not changed. No signing credentials or private key material were read or exposed.
- The worktree remains dirty on `main` and contains the existing user source/configuration changes and untracked evidence/APK assets. Final status inspection showed no staged changes. The final build also changed generated Android sync assets/configuration and added the new root APK; both reports were updated. No reset, clean, stash, stage, commit, push, merge, or deployment occurred.
- Existing root APKs were preserved. The previous Gradle artifact was backed up and hash-checked before the Gradle release task could replace its output.
- No APK installation, database write, geocoding request, bulk resolution, or physical-device validation was performed.

Before any personal device test: install/update over the existing app without uninstalling; verify Android accepts the signature and version upgrade; confirm existing user data and sign-in session remain; test reminders/notifications and calendar behavior; verify nearby permission and refresh behavior; check manual coordinate protection and map URL resolution without triggering bulk geocoding; exercise Android Share plus browser/clipboard fallback; inspect mobile and desktop presentation. Stop if Android requires uninstall/data removal. No physical-device result or user visual approval is claimed.

**Final recommendation:** READY FOR PERSONAL DEVICE VALIDATION — NOT A PUBLIC RELEASE. The accepted development-toolchain advisory and absence of physical-device testing remain explicit limitations.