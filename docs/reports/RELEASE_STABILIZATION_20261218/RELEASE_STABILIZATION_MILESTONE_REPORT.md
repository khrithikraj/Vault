# Release Stabilization Milestone Report

**Started:** 2026-12-18  
**Workspace:** `C:\Users\Hrithik\Downloads\Vault`  
**Current status (2026-12-19):** **READY FOR PERSONAL DEVICE VALIDATION — NOT A PUBLIC RELEASE**

## Executive summary

The current source and focused tests provide substantial coverage for the requested location, note, review, sharing, Nearby, and reminder behaviours. The main release blocker remains a high-severity `tar` advisory in the development-only Capacitor CLI dependency chain. The installed `tar@7.5.24` is below the patched `8.0.2` floor, while the latest checked Capacitor 7 CLI (`7.6.11`) still declares `tar: ^7.5.3`. Using `tar@8` would violate that declared range; a Capacitor major migration and unsupported override are outside the approved scope.

The initial audit reported 8 moderate and 1 high vulnerable package records; a non-forced `npm audit fix` cleared moderate findings. The current final audit reports 2 high package records (`tar` and its dependent `@capacitor/cli`) representing the same development-toolchain path; the `tar` record contains 22 advisory entries. Production-only audit remains clean. The user explicitly accepted this risk for this controlled local build only; it is not acceptance for public release, a Capacitor migration, or a tar override.

Final gates passed after a clean install: TypeScript, ESLint, 563 unit tests, production build, CI browser matrix (**284 passed, 28 skipped, 0 failed**), visual tests (**8 passed, 2 skipped**), and production-only audit. Capacitor assets were synchronized. With explicit user approval, Gradle produced and signed `Rajs-Vault-v1.0.2-release-validation.apk`; signature, package/version, signing-certificate match, APK alignment, embedded production assets, and native plugin classes were verified. The artifact is for personal device validation only; no physical-device testing or public distribution is claimed.

## Scope and evidence basis

- The original requirements and prior execution summaries in the conversation, the prior milestone/report artifacts, the current source, and the actual test files were reviewed.
- A canonical implementation plan was not found in the repository or session artifacts searched in the previous review. This matrix therefore traces to the requirements and prior milestone evidence available in the conversation and repository.
- Automated coverage is reported from checked test source. The final current validation reran all unit tests and the standard CI browser matrix; see the result table below.
- User visual approval is not inferred or claimed.
- No real geocoding, production database write, device operation, staging, commit, push, or deployment occurred.

## Requirement closure matrix

| Requirement | Implementation evidence | Automated evidence | Status and remaining evidence |
|---|---|---|---|
| Coordinate correction, map URL parsing, and manual-coordinate protection | `src/lib/mapUrlParser.ts`, `src/lib/shortUrlResolver.ts`, `src/lib/geo.ts`, `src/components/item-detail/ManualCoordinateEditor.tsx` | `tests/unit/mapUrlParser.test.ts`, `shortUrlResolver.test.ts`, `manualCoordinateEditor.test.tsx`, `manualCoordinates.test.ts`, `geo.test.ts` cover Google/Apple/OSM formats, short-link detection, validation, explicit replacement confirmation, address-snapshot invalidation, and coordinate freshness. | **PASS** — focused coverage exists; full unit suite passed in final validation. |
| Nominatim rate limiting and candidate validation reuse | `src/lib/geocoding/nominatimProvider.ts`, `src/lib/geocoding/geocodingValidation.ts`, `src/lib/geocoding/locationResolver.ts` | `tests/unit/geocodingValidation.test.ts`, `tests/unit/locationResolverOCC.test.ts` | **PASS** — shared provider/validation path is used by individual resolution; full unit suite passed. |
| Pilot allowlist and bulk workflow preservation | `src/hooks/useLocationBackfill.ts` | `tests/unit/locationPilot.test.ts`, `tests/unit/locationBackfill.test.ts` cover the three current identities, exclusion of other items, max-item limits, no substitution, target eligibility, and success/failure refresh contracts. | **PARTIAL** — current source contains the three expected targets and was not edited in this phase. It is untracked relative to `HEAD`, and no historical pre-change hash/snapshot exists, so byte-for-byte identity against an earlier version cannot be established. Bulk tests passed as part of the final unit suite. |
| Note autosave timing, focus/cursor stability, recovery, response ordering, failures, and account switching | `src/components/NoteEditor.tsx`, `src/hooks/useVault.ts` | `tests/unit/noteEditorPersistence.test.tsx` covers the 1/3/5/10/30-second timeline, focus/draft retention, failed-save retry/close blocking, serialized flushes, note/account switching, and hidden-app flush. | **PASS** — dedicated tests exist; full unit suite passed. |
| Category-specific reviews and preservation of existing metadata | `src/components/ItemDetailOverlay.tsx`, `src/lib/ratings.ts` | `tests/unit/itemDetailReview.test.tsx`, `tests/unit/ratings.test.ts` cover category-specific prompts, optional overall review, legacy tried-entry preservation, unrelated metadata, and generic item edits. | **PASS** — dedicated tests exist; full unit suite passed. |
| Editable and read-only rating behaviour | `src/components/ui/StarRating.tsx` | `tests/unit/starRating.test.tsx`, `tests/unit/ratings.test.ts` cover accessible editable controls, keyboard movement, touch targets, read-only output, and fractional display. `tests/e2e/ratingVisual.spec.ts` captured baseline/current mobile and desktop screenshots. | **PARTIAL** — automated visual captures exist and passed; human visual review/approval remains unverified. |
| Android/browser sharing, fallback, cancellation, and latest note content | `src/lib/share.ts`, `src/components/ShareStatusPanel.tsx`, `src/components/NoteEditor.tsx`, `src/components/ItemDetailOverlay.tsx` | `tests/unit/sharingFlows.test.tsx`, `tests/unit/shareStatusPanel.test.tsx` cover browser-share cancellation/manual copy, native note sharing with the latest draft, clipboard fallback, and truthful copy status. | **PARTIAL** — browser cancellation and mocked native sharing are covered; native Android cancellation and actual device/plugin behaviour were not verified. |
| Nearby category, radius, and status filters | `src/lib/nearbyQuery.ts`, `src/components/nearby/` | `tests/unit/nearbyQuery.test.ts`, `tests/unit/nearbyPanel.test.tsx`, `tests/e2e/nearby.spec.ts` cover category/status filters, radius boundaries, and exact branch directions. | **PASS** — full unit suite and CI browser matrix passed. |
| Nearby permissions, refresh, accuracy, navigation, and unresolved locations | `src/native/locationBridge.ts`, `src/hooks/useNearbyLocation.ts`, `src/components/nearby/`, `src/hooks/useLocationBackfill.ts` | `tests/unit/locationBridge.test.ts`, `nearbyIntegration.test.ts`, `nearbyPanel.test.tsx`, `locationBackfill.test.ts`, `tests/e2e/nearby.spec.ts` cover permission mapping, on-demand GPS, accuracy options, refresh contracts, directions, unresolved targets, and permission-denied UI. | **PARTIAL** — mocked/browser contracts are covered; live native GPS and device permission flows were not exercised. |
| Reminder recurrence and calendar regression coverage | Reminder components and persistence/query code under `src/` | `tests/unit/reminders.test.ts`, `reminderQuery.test.ts`, `tests/e2e/reminders.spec.ts` cover recurrence, exact dates, time zones/DST, persistence, and narrow mobile calendar layout. | **PASS** — dedicated unit and E2E coverage exists; full unit suite and standard CI browser matrix passed in final validation. |
| Desktop/mobile rating visual verification | `tests/e2e/ratingVisual.spec.ts` | Harness targets desktop 1440×900 and Pixel 7 412×915. Baseline and current screenshots were captured by the same test flow. | **PASS for automated capture** — 2 baseline and 2 current captures passed. One initial parallel desktop attempt timed out at navigation; the serial desktop retry passed. Images are preserved in `evidence/rating-before/` and `evidence/rating-after/`. This is not user visual approval. |
| Consent prompt shows selected address/provider; no request before approval; cancel/dismiss are request-free; one request after approval | `src/components/item-detail/LocationResolutionControl.tsx` | `tests/unit/locationResolutionControl.test.tsx` checks exact address and Nominatim provider display, no pre-approval call, cancel, dialog close, and exactly one provider search after approval. | **PASS** — mocked provider tests exist; full unit suite passed. |
| No automatic geocoding during item creation or editing | Item capture/edit flows and the explicitly consent-gated `LocationResolutionControl` | `locationResolutionControl.test.tsx` tests the consent boundary; `locationBackfill.test.ts` exercises explicit target selection. | **PARTIAL** — no automatic request path was found in the reviewed integration, but there is no dedicated test that spies on all create/edit flows for zero provider calls. |
| Resolution calls back only with persisted item; failed writes/OCC do not report success | `src/lib/geocoding/locationResolver.ts`, `LocationResolutionControl.tsx` | `locationResolutionControl.test.tsx`, `locationResolverOCC.test.ts`, `locationBackfill.test.ts` cover persisted returned item, failed persistence, zero-row OCC conflict, and success-only refresh callbacks. | **PASS** — dedicated mocked persistence coverage exists; full unit suite passed. |
| Exact item and branch identity; sibling metadata isolation | `src/lib/geocoding/locationResolver.ts`, `src/lib/branches.ts`, `src/components/ItemDetailOverlay.tsx`, `src/components/item-detail/FoodSpotBranches.tsx` | `locationBackfill.test.ts` checks missing branch IDs return no target; `locationResolverOCC.test.ts` checks wrong parent item IDs, selected-branch-only updates, and sibling metadata preservation. | **PASS** — both parent and branch identity boundaries have focused coverage; full unit suite passed. |
| Resolver integration in item detail and branch list | `src/components/ItemDetailOverlay.tsx`, `src/components/item-detail/FoodSpotBranches.tsx` | `tests/unit/locationResolutionControl.test.tsx`, `foodSpotBranchesPersistence.test.tsx`, and resolver tests exercise the component and persistence contracts. | **PASS** — both integrations are wired in source and the full unit suite passed. |
| Nearby refresh after successful coordinate persistence | `src/hooks/useLocationBackfill.ts`, `src/hooks/useNearbyLocation.ts` | `tests/unit/locationBackfill.test.ts` verifies the success refresh contract invokes both the GPS refresh and item refresh. | **PASS** — contract coverage exists; full unit suite passed. |

### Screenshot search and visual evidence

The screenshots are:

- Before desktop: `evidence/rating-before/before-head-desktop-1440x900-detail.png` and `before-head-desktop-1440x900-card.png`.
- After desktop: `evidence/rating-after/after-desktop-1440x900-detail.png` and `after-desktop-1440x900-card.png`.
- Before Pixel 7: `evidence/rating-before/before-head-pixel-7-412x915-detail.png` and `before-head-pixel-7-412x915-card.png`.
- After Pixel 7: `evidence/rating-after/after-pixel-7-412x915-detail.png` and `after-pixel-7-412x915-card.png`.

The “before” run used the committed `HEAD` `StarRating.tsx` in an isolated copy while retaining the current surrounding UI/test harness; it isolates the rating component change rather than claiming a full historical application snapshot. The current-source desktop capture passed on serial retry after one initial parallel navigation timeout; the mobile capture passed. These images are evidence only, not user visual approval.

## Dependency and security investigation

### Current audit result

| Command/evidence | Result |
|---|---|
| Initial `npm audit --json` (2026-12-18) | Exit 1; **8 moderate, 1 high, 0 critical** package vulnerability records. |
| Non-forced `npm audit fix` | Updated compatible lockfile dependencies; exit 1 because the high `tar` issue remained. No `--force` or unsupported tar override was used. |
| Post-fix `npm audit --json` | Exit 1; **0 moderate, 2 high, 0 critical** package records. The 2 records are `tar` and its parent `@capacitor/cli`, sharing the same unresolved tar dependency. |
| Post-fix `npm audit --omit=dev --json` | Exit 0; **0 production dependency vulnerabilities**. |
| Audit JSON files | Initial and post-fix full/production outputs are preserved under `evidence/npm-audit-*-20261218.json`. |
| CVE assessment | Pre-remediation scan: 26 findings (21 high, 4 medium, 1 low). Preserved at `evidence/cve-assessment-20261218.json`. These are advisory findings, not 26 distinct vulnerable top-level packages. |

### High advisory: `tar`

| Field | Finding |
|---|---|
| Installed/locked after remediation | `tar@7.5.24`, root lock entry `node_modules/tar`; dev dependency. The existing `package.json` override remains unchanged. |
| Dependency path | `@capacitor/cli@7.6.11` → `tar@^7.5.3` → `tar@7.5.24`. The CLI moved from 7.6.9 to 7.6.11 under its existing caret range; the tar range did not change. |
| Advisory IDs | `GHSA-25mm-r35j-6hgm`, `GHSA-mhqm-9wj8-w7r4`, `GHSA-jmj2-9c5q-vw73`, `GHSA-hqgx-p3r3-2cfg`, `GHSA-gvrf-jx37-rjv5`, `GHSA-6wwr-g865-f46r`, `GHSA-4pf9-5fpx-xmr6`, `GHSA-3wwj-8j6r-q339`, `GHSA-98v3-7xjr-fg83`, `GHSA-wpwg-r92p-fjjh`, `GHSA-rgjp-p5j7-w36x`, `GHSA-qv2w-fc3h-pm27`, `GHSA-p96f-8xj2-g85p` (moderate), `GHSA-mpg7-vg3p-wc3m`, `GHSA-ffhw-4r4q-5cwv`, `GHSA-7c32-79xj-j3jp`, `GHSA-72fp-85cc-g945`, `GHSA-xm6h-2993-3ch9`, `GHSA-9hmx-4f52-v64x`, `GHSA-9239-v992-p74f`, `GHSA-5qxq-cgm8-6j7r`, `GHSA-343g-5v7x-x325`. |
| Affected range / patch | Current audit reports the vulnerable range through `8.0.1`; the shared patched floor is `tar@8.0.2` (which requires Node `>=22`; the observed environment meets that engine requirement). |
| Practical exposure | The CLI uses `tar.extract` for packaged platform/Cordova templates (for example during add/update/migrate operations). These archives are bundled with the installed CLI, not fetched as arbitrary user URLs in normal app runtime. An attacker would generally need to influence/tamper with the CLI package or extracted archive. This is a developer/build-tool supply-chain and local extraction risk, not a production dependency path. The audited behaviours include traversal/symlink containment issues, malformed archive parsing, and resource exhaustion. |
| Safe compatibility check | `@capacitor/cli@7.6.9`, `7.6.10`, and latest checked `7.6.11` all declare `tar: ^7.5.3`. The latest published tar in major 7 checked was `7.5.24`; it remains affected. |
| Remediation decision | **Not changed.** `tar@8.0.2` is outside the CLI’s declared range and is a major-version override. Capacitor 9.2.0 declares `tar: ^8.0.2`, but adopting it would be a Capacitor major migration. Both options violate the current constraints. The user accepted the remaining development-toolchain risk for validation. |

### Moderate/low findings and minimal candidates

| Package/path | Current finding | Compatible candidate | Decision |
|---|---|---|---|
| `typescript-eslint` and its `@typescript-eslint/*` packages (development) | Affected through `8.72.2`; prior lock resolved `8.65.0`. The direct umbrella range is `^8.37.0`. | `8.76.0` remains within major 8 and declares TypeScript support `<6.1.0`, including TypeScript 5.8. | **Applied** by non-forced audit fix; TypeScript, lint, unit, and build checks passed afterward. |
| `minimatch` nested under TypeScript-ESLint and `glob` (development) | Prior lock contained `10.2.6` and `11.0.8`, affected by `GHSA-g3hv-75wg-m249` and `GHSA-c859-jr93-m5j4`. `GHSA-3924-r96c-gp9w` affects 11.0.6–11.0.9. | Fixed resolution `11.0.15`; the updated TypeScript-ESLint dependency declares `minimatch: ^11.0.1`. | **Applied**; both vulnerable lock paths moved to 11.0.15. |
| `semver` nested under Capacitor CLI, TypeScript-ESLint, and root (development) | Prior lock contained `6.3.1` and `7.8.5`, affected by `GHSA-rfgr-cjwv-66j6`. | `6.3.2` and `7.8.6` are patch releases within the respective major ranges. | **Applied** by non-forced audit fix. |

`npm audit fix` changed 20 locked package entries (22 packages reported changed by npm), including `@capacitor/cli` 7.6.9→7.6.11, TypeScript-ESLint 8.65.0→8.76.0, `minimatch`→11.0.15, and `semver`→6.3.2/7.8.6. `package.json` is byte-identical to the preserved pre-remediation snapshot; only `package-lock.json` changed. The pre-remediation manifest/lockfile copies are preserved in `evidence/package-before-moderate-remediation.json` and `package-lock-before-moderate-remediation.json`. No `--force` was used.

### Available decisions

The user selected **accept the development-toolchain risk and continue validation**. This acceptance is limited to continuing the requested validation; it does not remove the audit finding, make the full audit clean, authorize a major Capacitor migration, or approve an unsupported `tar` override. The risk remains documented for the release decision.

No unsupported tar override or Capacitor major migration has been performed. Under the current constraints, neither should be applied without a separately approved scope change.

## Validation and release-preparation status

| Check | This phase | Notes |
|---|---|---|
| TypeScript compilation | PASS | `npx tsc -b`; exit 0. |
| ESLint | PASS | `npm run lint`; exit 0. |
| Full unit suite | PASS | `npm run test:unit`; 42 files, 563 passed, 0 failed. |
| Full E2E suite | PASS | `CI=true npm run test:e2e:ci`; **284 passed, 28 skipped, 0 failed** across 312 cases. |
| Visual screenshots | PASS | `npm run test:visual`; **8 passed, 2 skipped**. Before/after rating images remain preserved under `evidence/rating-before/` and `evidence/rating-after/`. No user visual approval is claimed. |
| Production build | PASS | `npm run build`; exit 0. |
| `npm audit` | FAIL / accepted for this local build only | Final full audit JSON: **2 high vulnerable package records** (`tar@7.5.24` and `@capacitor/cli@7.6.11`) on one development dependency path. The tar record lists 22 advisory entries. Full audit is not clean. |
| Production-only audit | PASS | `npm audit --omit=dev --json`; 0 vulnerabilities. |
| Clean `npm ci` | PASS | Exit 0 in an isolated copy using the final `package.json` and `package-lock.json`; 378 packages installed, 379 audited. It reported the remaining 2 high findings. |
| Playwright browsers | PASS | Managed Chromium, Firefox, and WebKit were available for the CI matrix. |
| Android asset sync | PASS | `npx cap sync android` copied latest `dist` assets and detected App, Geolocation, and Share plugins. `dist` and Android public assets now have 0 missing files, 0 differing files, and 2 expected extra Cordova runtime files. |
| Android build/signing | PASS — personal validation artifact generated | `.\gradlew.bat assembleRelease` succeeded. New APK details and integrity checks are recorded in the final build section below. No device installation occurred. |

The results in this table are current final validation results, not historical-only claims.

## Git and artifact safety

- **Branch:** `main`
- **HEAD:** `b8d0caff522204ba2529c898b6d61015ade50d3f`
- **Initial observed state:** dirty worktree; no staged changes. The tracked diff showed 35 modified files (2,508 insertions / 527 deletions), plus pre-existing untracked source, tests, reports, Android plugin code, and three root APKs.
- The full status and diff-stat snapshot is preserved at `evidence/git-status-pre-report.txt`.
- The baseline tracked and untracked changes predate this final APK build. The explicitly approved build changed `android/app/build.gradle` version metadata, generated Android sync assets/configuration, and created the new root APK. No source feature, `package.json`, signing configuration, or signing key was changed during APK generation.
- `package-lock.json` was updated by the accepted non-forced audit remediation; its pre-change copy is preserved in evidence. The milestone report, audit/status snapshots, and rating screenshots are this phase’s additional unstaged documentation/evidence.
- No reset, clean, stash, checkout, stage, commit, push, merge, or delete operation was performed.
- `npx cap sync android` synchronized latest web assets and generated Android plugin/configuration assets before the release build.

## Android release preparation

| Item | Result |
|---|---|
| App ID | `com.khrithikraj.vault` |
| Version | `versionCode 3`, `versionName 1.0.2` |
| Signing | Existing release signing properties remain external to the repository. No password, key, or signing material was read or exposed. |
| Package/SHA | Package ID is `com.khrithikraj.vault`. The generated APK certificate SHA-256 matches the prior signed APK and expected identity: `48:7A:60:39:54:E5:60:2A:AE:57:F5:D8:2B:E4:CC:8D:90:4C:FD:0E:CF:9B:28:7B:46:D8:4B:6B:62:20:F9:9A`. |
| Permissions | INTERNET, boot completion, exact alarms/full-screen alarms, notifications, wake lock/vibration, foreground media playback, coarse location, and fine location. No background location permission is declared. |
| Capacitor plugins | App, Geolocation, and Share are present and synchronized. |
| Web assets | Latest `dist` matches Android public assets except for 2 expected generated Cordova runtime files. |
| Existing APKs | All pre-existing root APKs were left untouched. The previous Gradle output was copied and hash-verified at `evidence/prior-app-release-v1.0.1.apk` before Gradle generated its new output. |
| Update compatibility | Existing release APKs use the same package ID, versionCode 2, versionName 1.0.1, and signing certificate. The new APK uses the same package ID/certificate and higher versionCode 3, so Android in-place update compatibility is expected; no install was performed. |
| Final APK | `C:\Users\Hrithik\Downloads\Vault\Rajs-Vault-v1.0.2-release-validation.apk`; 6,360,654 bytes; generated 2026-12-19 14:05:58 +05:30; SHA-256 `7432F81AE021C4A316413FB2AFFAD431C40D98C61A45F133BAC8C273175140C4`. Signature verification and zip alignment passed; v1/v2 signatures are true, v3+ are false. All 43 production `dist` assets match the APK and App, Geolocation, Share plugin classes are present. |
| Build warnings | Gradle `flatDir` repository and Gradle 9 deprecation warnings, unchecked/deprecated Java API notes, and a D8 Play Services location `Companion` warning; build completed successfully. |

## Final recommendation

**READY FOR PERSONAL DEVICE VALIDATION — NOT A PUBLIC RELEASE.**

The final source gates passed: clean install, TypeScript, ESLint, 563 unit tests, production build, 284 CI browser passes with 28 skips, 8 visual passes with 2 skips, and production-only audit. The full audit remains non-clean with 2 high package records on the accepted development-toolchain path; user acceptance is only for this controlled local build. The signed artifact has been generated and verified, but no physical-device installation or validation occurred. Do not treat this artifact as publicly release-ready.

### User-authorized APK build record

- Approval: user explicitly authorized a fresh signed APK for personal device validation and accepted the documented tar/Capacitor CLI risk for this local build only.
- Commands: `npm run build`; `npx cap sync android`; `.\gradlew.bat assembleRelease` (from `android`).
- Prior Gradle output backup: `evidence/prior-app-release-v1.0.1.apk`, SHA-256 `E22CFE3007A1FC0AB71B7CE462579416C58622537BC2B963CA9FB92570F89791`.
- APK signature: `apksigner verify` successful (v1 and v2 true; v3+ false); signer SHA-256 matches previous APKs and expected certificate. `zipalign -c 4` passed.
- Android asset integrity: all 43 production `dist` files are present and byte-identical in the APK; App, Geolocation, and Share plugin classes were found in DEX.
- Existing root APK SHA-256 values preserved:
  - `Rajs-Vault.apk`: `3C68F482BC169C21D02A38C2662126E5AB62D686FE88357B74F0CED28F4E2413`
  - `Rajs-Vault-debug-backup.apk`: `A37CDF5A93CB01E1AC134E183B8B0F6C2AC5B8C12EBA43C940EB342BA98B77FE`
  - `Rajs-Vault-release-validation-20261113.apk`: `B8E287E02C2F007765A8F15111C5F8693986325BB3C5A2E840A86A869FC9D149`
- Installation checklist (not yet run): install/update over the existing app without uninstalling; verify the app opens and existing local data remains; check sign-in/session restoration; exercise reminders/notifications and calendar behavior; test nearby permission, location refresh, manual coordinate protection and map URL resolution without triggering bulk geocoding; verify native Share and browser/clipboard fallback; inspect mobile and desktop presentation; capture any crashes/logs. Stop if Android rejects the update or requests uninstall/data removal.

## L. Physical-device feedback follow-up — 2026-12-23

This addendum records the App Links, note-keyboard, and Nearby follow-up. It supplements the historical release results above; it does not change the APK/build record. No APK was built or installed, no domain was deployed, no production database was accessed, and no geocoding request was made.

### Current issue disposition

| Issue | Status | Findings |
|---|---|---|
| Shared links open in Vault | **PARTIAL** | Local Android HTTPS intent-filter, trusted-origin `/s/:token` parser, Capacitor cold/warm URL listeners, release-certificate `assetlinks.json`, and browser shared-item route are implemented. A new component test verifies the exact route token is fetched and its snapshot content is shown. The association file is not deployed or live-verified, and no Android domain-verification or device navigation test was performed. The user-reported redirect cause is therefore not confirmed. |
| Note editor keyboard dismissal | **FAIL — unresolved** | No production editor behavior was changed. React/jsdom regression tests pass for title/body node identity, focus, selection, draft preservation through parent save responses, delays through 60 seconds, failed-save retry, serialized flushes, and close behavior. These tests cannot reproduce Android WebView/IME behavior. No device or suitable emulator was available, so the reported native keyboard dismissal remains an open product defect and its root cause is unknown. |
| Nearby data-to-UI validation | **PARTIAL** | An isolated mock dataset and desktop/mobile browser flow passed with zero distance/visibility mismatches. Source coordinates are public Wikidata representative coordinates, not independently verified venue entrances or navigation pins; native GPS/device behavior is not established by this browser test. |

### App Links implementation and prerequisites

- Shared URLs continue to use `https://vault-nu-tan.vercel.app/s/:token`. Android handles only HTTPS `/s/` links for the configured host; Gradle accepts `vaultAppLinkHost`/`VAULT_APP_LINK_HOST` so a future host can be introduced without changing the app routing model.
- `src/lib/appLinks.ts` accepts configured HTTPS origins and only a bounded share-token route. `src/hooks/useSharedAppLinks.ts` registers `appUrlOpen` and checks `getLaunchUrl()`, then suppresses duplicate handling of the same URL for two seconds. `src/App.tsx` routes the parsed token to the existing shared snapshot flow. The read-only snapshot fetch and existing authorization boundaries are retained.
- `public/.well-known/assetlinks.json` is valid local JSON for package `com.khrithikraj.vault` and the existing release certificate fingerprint `48:7A:60:39:54:E5:60:2A:AE:57:F5:D8:2B:E4:CC:8D:90:4C:FD:0E:CF:9B:28:7B:46:D8:4B:6B:62:20:F9:9A`. Its presence in the repository does not establish that the public host serves it.
- Before marking App Links verified: deploy the exact association file at `https://vault-nu-tan.vercel.app/.well-known/assetlinks.json` with no redirect/authentication; verify Android’s association state on an approved installed build; then test cold, warm, and background-to-foreground opens and confirm the exact share token/content. Preserve browser fallback. Deployment and device testing require separate approval.
- Automated evidence: `tests/unit/appLinks.test.ts`, `tests/unit/useSharedAppLinks.test.tsx`, and the added `tests/unit/sharedItemView.test.tsx`. Native event delivery and full device navigation are not covered by those tests.

### Note editor regression evidence

- Relevant implementation: `src/components/NoteEditor.tsx`, `src/components/NoteDetailOverlay.tsx`, and persistence in `src/hooks/useVault.ts`. No editor source change was made in this follow-up.
- `tests/unit/noteEditorPersistence.test.tsx` now includes body-textarea identity/focus/selection retention after a successful parent update, alongside simulated delayed saves and retry/flush cases. These are DOM-level tests, not Android keyboard evidence.
- The runtime root cause remains **NOT DETERMINED**. Reproduce with private note content excluded from logs on a device/emulator while observing mount identity, input focus/selection, save-response ordering, and WebView/IME resize events. Do not treat a longer debounce as a fix.

### Nearby dataset and validation results

- `tests/fixtures/nearbyLocations.ts` contains 31 landmark/place records: Bengaluru 6, Hyderabad 7, Chennai 8, Anantapur 5, Visakhapatnam 5; plus a two-branch MTR fixture and separate missing/stale-coordinate fixtures. Fixture records are loaded only by the `test-unconfigured` local mock path in `src/hooks/useMockVault.ts`; this run made no Supabase/database writes.
- City origins and landmark source URLs are included in each result JSON and point to Wikidata entity pages. These are representative coordinates and are explicitly not guaranteed entrance pins. The MTR branch search-result coordinates are approximate. One regular fixture is manually sourced; the correction flow also saves a manually entered coordinate in the in-memory demo and verifies refresh/directions without geocoding.
- The desktop/mobile matrix uses an independent spherical law-of-cosines reference (mean Earth radius 6,371 km), compared with the UI’s displayed distance. Tolerance reflects UI rounding: 0.051 km below 10 km and 0.501 km at/above 10 km. Expected straight-line distance is not driving distance.
- Each browser JSON contains 175 origin/target rows (35 targets × 5 origins), with destination, expected distance, displayed distance where visible, absolute difference, 25 km expected/actual visibility, and PASS/FAIL. Desktop Chrome and mobile Chrome each recorded **175 rows, 0 failures, 33 visible, 142 not visible**. The not-visible total includes unresolved/stale records as well as other-city/out-of-radius targets.
- UI radius selections exercised: 5, 10, 15, and 25 km; synthetic radius coverage includes an exact inclusive 5 km boundary and a point just outside. The dataset includes representative destinations inside 1, 3, 5, and 10 km as well as beyond the selected radius. The category and All/To explore/Visited filters, branch distances, accuracy labels, refresh, missing/stale identification, manual correction, and exact Google Maps `destination=lat,lng` values were exercised.
- Same-city fixture counts at cumulative thresholds (including the two Bengaluru branches): Bengaluru 5/6/6/7; Hyderabad 5/5/5/7; Chennai 5/6/6/8; Anantapur 3/5/5/5; Visakhapatnam 1/1/3/5 for ≤1/≤3/≤5/≤10 km, respectively.
- Example row: Bengaluru origin Vidhana Soudha (12.979693, 77.590658) → Cubbon Park; expected 0.597 km, UI 0.6 km, difference 0.003 km, visible at 25 km: **PASS**.
- `npx playwright test tests/e2e/nearbyDataset.spec.ts`: **9 passed** across desktop Chrome, mobile Chrome, and desktop Edge. It asserts no external-origin requests. `npx playwright test tests/e2e/nearby.spec.ts --grep "permission-denied state"`: **3 passed** across those same projects. This is targeted E2E validation, not a rerun of the full E2E suite.
- Exact per-target tables and coordinate-source metadata:
  - [Desktop Chrome results JSON](../../evidence/nearby/nearby-results-desktop-chrome-2026-12-23T06-04-46-555Z.json)
  - [Mobile Chrome results JSON](../../evidence/nearby/nearby-results-mobile-chrome-2026-12-23T06-04-53-085Z.json)
  - [Desktop Edge results JSON](../../evidence/nearby/nearby-results-desktop-edge-2026-12-23T06-05-12-967Z.json)
- Preserved screenshots (five city captures per viewport): [desktop Chrome Bengaluru](../../evidence/nearby/nearby-desktop-chrome-bengaluru-2026-12-23T06-04-46-555Z.png), [mobile Chrome Bengaluru](../../evidence/nearby/nearby-mobile-chrome-bengaluru-2026-12-23T06-04-53-085Z.png), and [desktop Edge Bengaluru](../../evidence/nearby/nearby-desktop-edge-bengaluru-2026-12-23T06-05-12-967Z.png). Corresponding Anantapur, Chennai, Hyderabad, and Visakhapatnam screenshots are in the same directory. Captures are test evidence, not user visual approval.

### Current verification and constraints

| Command | Result |
|---|---|
| `npm run lint` | PASS on final sequential rerun. An earlier concurrent run collided with Playwright removing `test-results` and failed with `ENOENT`; the rerun after browser tests passed. |
| `npm run test:unit` | PASS — **579 tests**, 45 files. |
| `npm run build` | PASS — runs `tsc -b` then Vite production build. |
| `npx playwright test tests/e2e/nearbyDataset.spec.ts` | PASS — 9 targeted tests. |
| `npx playwright test tests/e2e/nearby.spec.ts --grep "permission-denied state"` | PASS — 3 targeted tests. |
| Asset-link JSON validation | PASS locally for JSON syntax, package ID, relation, and configured certificate fingerprint; this is not live association verification. |

The current worktree remains dirty with 38 tracked modified files and numerous pre-existing/untracked files, including all listed root APK artifacts. This follow-up did not stage, commit, reset, clean, or alter APKs. The only direct source-tree addition in this continuation is `tests/unit/sharedItemView.test.tsx`; Playwright added the result JSON/screenshots under `docs/evidence/nearby/`. Existing mock fixture, App Links, and Nearby implementation files remain part of the dirty milestone worktree.

The previously accepted development-only `tar`/Capacitor CLI audit risk is carried forward from the 2026-12-19 audit; `npm audit` was not rerun in this follow-up and no dependency changes were made. There is no canonical `plan.md`/`tasks.json` in the searched workspace. The status for this follow-up is **NO-GO for declaring all three issues closed**: App Links still need public association/device verification, the native keyboard defect remains unresolved, and Nearby coordinates need independent venue-pin verification plus native GPS/device testing. Stop here; no APK build, install, or deployment is authorized by this follow-up.
