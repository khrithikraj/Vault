# Raj's Vault — Final Stabilization Report

**Date:** 2026-12-17  
**Repository:** `C:\Users\Hrithik\Downloads\Vault`  
**Recommendation:** **NOT READY — BLOCKING ISSUES REMAIN**

## A. Executive summary

The F01–F12 reliability and product issues were addressed in the source tree, with focused regression tests added. Final verification passed for TypeScript, ESLint, all unit tests, the complete Playwright suite, and the production Vite build. The production dependency audit is clean.

The repository is deliberately left dirty and unstaged. The Android packaged web assets do **not** match the latest production build. Android asset synchronization, Gradle compilation/release build, signing verification, and device installation testing were not run. The full development dependency audit also retains 8 moderate and 2 high findings, including the accepted `tar` major-version remediation. A clean `npm ci` has not been verified because the earlier attempt failed with Windows `EPERM`. Do not distribute or install an APK built from the current Android assets until those release checks are completed.

No APK was built or overwritten. No production database writes or geocoding-provider requests were made. No branch switch, stage, commit, push, deployment, reset, clean, or stash was performed.

## B. Initial baseline and final repository state

The preserved baseline is recorded in [baseline-manifest.json](./baseline-manifest.json). It records:

- Branch `main`, HEAD `b8d0caff522204ba2529c898b6d61015ade50d3f`, and origin `https://github.com/khrithikraj/Vault.git`.
- A pre-existing dirty worktree with tracked modifications, untracked source/tests, and three root APKs.
- The pre-existing `docs/reports/FINAL_RELEASE_READINESS_REPORT.md`; it was not overwritten. This report is a separate file.

At final verification, branch, HEAD, and origin still match that baseline. There are no staged files. Existing local changes remain in the worktree.

All three root APKs match the baseline SHA-256, byte length, and timestamp:

| Artifact | SHA-256 | Result |
|---|---|---|
| `Rajs-Vault-debug-backup.apk` | `A37CDF5A93CB01E1AC134E183B8B0F6C2AC5B8C12EBA43C940EB342BA98B77FE` | Unchanged |
| `Rajs-Vault-release-validation-20261113.apk` | `B8E287E02C2F007765A8F15111C5F8693986325BB3C5A2E840A86A869FC9D149` | Unchanged |
| `Rajs-Vault.apk` | `3C68F482BC169C21D02A38C2662126E5AB62D686FE88357B74F0CED28F4E2413` | Unchanged |

The prior audit baseline recorded TypeScript, lint, unit, browser, production build, and production-audit checks as passing; its unit baseline was 521 tests. Current results are in section E. The Git baseline includes user work predating this stabilization pass; the current diff must not be treated as wholly new work or staged wholesale.

## C. Issues discovered and disposition

| ID | Severity | Root cause | Fix / regression evidence | Remaining gap |
|---|---|---|---|---|
| F01 | High | Google Maps viewport `@lat,lng` took precedence over selected-place `!3d/!4d` coordinates. | Parser now prefers place-pin coordinates; conflicting-coordinate regression in `tests/unit/mapUrlParser.test.ts`. | None known in parser tests; no live URL resolution was performed. |
| F02 | High | Note autosave advanced its saved snapshot before confirmed persistence, and close could cancel pending work. | Save/flush reports persistence results, retries failed writes, and prevents close/navigation when flush fails. Covered by `tests/unit/noteEditorPersistence.test.tsx`. | No live database integration was run. |
| F03 | High | Branch add/edit/remove updated local state without confirming the parent write. | Branch UI waits for persistence success; failed writes do not report success. Covered by `tests/unit/foodSpotBranchesPersistence.test.tsx` and `tests/unit/branches.test.ts`. | No live database integration was run. |
| F04 | High | Android share URLs used the local WebView origin. | Sharing uses the approved canonical HTTPS origin and fails explicitly when unavailable; URL tests in `tests/unit/shareUrl.test.ts`. | Android device share/open flow was not run. |
| F05 | Medium | The settings action returned a placeholder result instead of opening app settings. | Added a native Capacitor plugin for app-details settings and registered the bridge. Covered by `tests/unit/locationBridge.test.ts` and `tests/unit/androidLocationSettingsContract.test.ts`. | Android compilation/device behavior remains unverified. |
| F06 | Medium | Nearby filtered out completed (`done`) places. | Nearby query now includes eligible completed places while excluding deleted records; covered by `tests/unit/nearbyQuery.test.ts` and `tests/unit/nearbyIntegration.test.ts`. | No live GPS/device run. |
| F07 | Medium | UI called Haversine distance simply “km away,” which could be mistaken for driving distance. | Nearby cards identify the measure as a straight-line estimate and retain GPS accuracy disclosure. | No route service is used; results remain straight-line distances. |
| F08 | Medium | Completion wording was food-specific for every category and star controls were undersized/non-radio keyboard controls. | Category capabilities select completion wording; stars now provide radio semantics, keyboard navigation, 44px targets, and fractional read-only display. Covered by `tests/unit/categoryCapabilities.test.ts` and `tests/unit/starRating.test.tsx`. | No dedicated component assertion for every category’s displayed completion phrase was identified. |
| F09 | Medium | Branch and Nearby capabilities depended on mutable display names. | Category capabilities are inferred from field-schema keys, with legacy name fallback only for empty schemas; covered by `tests/unit/categoryCapabilities.test.ts`. | Capability still depends on the category schema remaining semantically correct. |
| F10 | Low | The unresolved-location banner showed a count without identifying affected entries. | Nearby now lists unresolved item/branch details with an Open action; covered by `tests/unit/nearbyPanel.test.tsx`. | None known in the focused UI tests. |
| F11 | Medium | Android signing-properties ignore entry was misspelled. | Corrected the `keystore.properties` ignore rule in `android/.gitignore`. No signing file or credential was opened. | Continue to keep signing files out of commits. |
| F12 | High | Vulnerable development-tool dependencies remained in the npm graph. | Added targeted overrides for `cross-spawn@7.1.1` and `tar@7.5.24`; the critical `cross-spawn` finding is no longer reported. | `tar@7.5.24` remains vulnerable and requires a major-version remediation; other dev-only findings remain. No further upgrade was attempted. |

The approved `APPROVED_PILOT_TARGETS` list still contains three entries and was not edited or expanded. The bulk workflow was not changed.

## D. Changes represented in the worktree

The following implementation areas are present in the current dirty tree. Because the baseline was already dirty, this inventory is descriptive and is **not** a claim that every listed change originated in this pass.

### Production and application files

- Persistence and item state: `src/App.tsx`, `src/hooks/useVault.ts`, `src/hooks/useMockVault.ts`, `src/components/NoteEditor.tsx`, `src/components/NoteDetailOverlay.tsx`, `src/components/ItemDetailOverlay.tsx`, `src/components/item-detail/FoodSpotBranches.tsx`, `src/lib/branches.ts`.
- Location and Nearby: `src/lib/mapUrlParser.ts`, `src/lib/geo.ts`, `src/lib/nearbyQuery.ts`, `src/lib/categoryCapabilities.ts`, `src/lib/geocoding/*`, `src/hooks/useLocationBackfill.ts`, `src/hooks/useNearbyLocation.ts`, `src/components/nearby/*`, `src/components/item-detail/LocationResolutionControl.tsx`, `src/components/item-detail/ManualCoordinateEditor.tsx`.
- Android settings bridge: `android/app/src/main/java/com/khrithikraj/vault/MainActivity.java`, `android/app/src/main/java/com/khrithikraj/vault/VaultLocationSettingsPlugin.java`, `src/native/locationBridge.ts`.
- Sharing and ratings: `src/lib/share.ts`, `src/components/SharedItemView.tsx`, `src/components/ui/StarRating.tsx`, `src/components/item-detail/ItemIdentitySection.tsx`, `src/lib/ratings.ts`.
- Supporting UI/config/docs: `src/components/CaptureFab.tsx`, `src/components/home/FloatingNav.tsx`, `src/components/ui/SortMenu.tsx`, `src/types/app.ts`, `src/vite-env.d.ts`, `vite.config.ts`, `README.md`, `android/.gitignore`.

### Test, build, and dependency files

- Focused regression tests: `tests/unit/androidLocationSettingsContract.test.ts`, `categoryCapabilities.test.ts`, `foodSpotBranchesPersistence.test.tsx`, `geo.test.ts`, `geocodingValidation.test.ts`, `itemEditMetadata.test.ts`, `locationBackfill.test.ts`, `locationBridge.test.ts`, `locationPilot.test.ts`, `locationResolutionControl.test.tsx`, `locationResolverOCC.test.ts`, `manualCoordinates.test.ts`, `mapUrlParser.test.ts`, `nearbyIntegration.test.ts`, `nearbyPanel.test.tsx`, `nearbyQuery.test.ts`, `noteEditorPersistence.test.tsx`, `shareUrl.test.ts`, `shortUrlResolver.test.ts`, `starRating.test.tsx`, plus updated `tests/unit/branches.test.ts`.
- Browser test/config changes: `tests/e2e/reminders.spec.ts`, `playwright.config.ts`, `vitest.config.ts`.
- Dependency files: `package.json`, `package-lock.json`.

The lockfile contains a large diff (991 changed lines: 804 additions and 187 deletions). It includes the intended package overrides and optional dependency-resolution changes. The previous `npm ci` attempt failed with Windows `EPERM` while unlinking the installed Lightning CSS binary; it was not blindly retried.

The checks in this report used the currently available `node_modules`; a fresh install from the updated lockfile has not been validated. Clean-install reproducibility remains an open verification item.

## E. Verification results

| Check | Command / method | Result |
|---|---|---|
| TypeScript application | `npx tsc --noEmit -p tsconfig.app.json` | PASS |
| TypeScript Vite config | `npx tsc --noEmit -p tsconfig.node.json` | PASS |
| ESLint | `npm run lint` | PASS, no warnings |
| Unit tests | `npm run test:unit` | PASS — 543 passed, 0 failed, 37 files. Net suite increase from prior baseline: 22 tests (521 → 543). |
| Full browser E2E | `npx playwright test --reporter=list --output <temporary-directory>` | PASS — 215 passed, 19 skipped, 0 failed (234 total), desktop Chrome, mobile Chrome, desktop Edge; 6.8 minutes. Output was isolated outside the repository. |
| Production build | `npm run build -- --outDir <temporary-directory>` | PASS — TypeScript build and Vite production build completed. Canonical metadata, sitemap, and robots output reference `https://vault-nu-tan.vercel.app`. Output was outside the repository. |
| Production dependency audit | `npm audit --omit=dev` | PASS — 0 vulnerabilities. |
| Full dependency audit | `npm audit --json` | WARN — 10 vulnerable package records: 8 moderate, 2 high; all are development/tooling dependencies. |
| Android asset comparison | SHA-256 comparison of current isolated web build and `android/app/src/main/assets/public` | **FAIL / stale** — current web bundle filenames/content and `index.html` differ. Existing assets were not synchronized. |
| Android asset sync | `npx cap sync android` | NOT RUN — intentionally not run to preserve generated Android assets. |
| Android Gradle/release build | Gradle build | NOT RUN — no APK was to be built or overwritten. |
| Android signing/device check | Certificate inspection or installation | NOT RUN — no keystore was read and no device operation was performed. |
| Production DB / geocoding | Provider or database call | NOT RUN — no production writes or real geocoding requests. |

The Playwright skips are platform guards: desktop-only wheel interactions are skipped on desktop, and the typed desktop time control is skipped on mobile. No Playwright failures were reported.

## F. Security and dependency review

- `npm audit --omit=dev`: **0 vulnerabilities**.
- Full audit: **8 moderate, 2 high, 0 critical**. All affected lockfile package entries are marked development dependencies.
- High findings include `tar@7.5.24`, used through `@capacitor/cli@7.6.9`. The advisories require a patched `tar` release in the 8.x line (current audit ranges include `<8.0.2`). This is a major-version change and was not made under the instruction not to attempt further dependency upgrades.
- Moderate findings include `typescript-eslint` / `@typescript-eslint/*` at `8.65.0`, `minimatch` at `10.2.6` and `11.0.8`, and `semver` at `6.3.1` and `7.8.5`. These are development tooling paths.
- The prior product audit reported no high-confidence secret-pattern findings in tracked app/Android/edge source. No environment file, signing properties, keystore, password, or private key was opened for this pass.
- The URL resolver remains constrained by its existing host/redirect validation and unit tests. E2E and unit suites did not make real geocoding calls.
- The production build output contained no source-map assets. Android manifest review in the prior audit found foreground coarse/fine location permissions and no background-location permission.

## G. Android release readiness

| Item | Result |
|---|---|
| Application ID / namespace | `com.khrithikraj.vault` |
| Version | `1.0.1` (`versionCode 2`) |
| Signing identity | Not reverified in this pass; signing material was not read |
| Current Android packaged web assets | Stale relative to the latest isolated production build |
| Capacitor asset sync | Not run |
| Gradle release build / APK | Not run; existing APKs preserved |
| Android settings plugin | Source-contract tests pass; compilation and device runtime remain unverified |
| Update/install compatibility | Not established without a newly built and signing-verified APK |

The stale assets and unverified native integration prevent a release-readiness claim.

## H. Git release checklist

- Branch remains `main`; HEAD remains `b8d0caff522204ba2529c898b6d61015ade50d3f`; origin remains `https://github.com/khrithikraj/Vault.git`.
- No staged changes; no commit or push was created.
- The worktree remains dirty with baseline user changes and implementation changes. Use [baseline-manifest.json](./baseline-manifest.json) to distinguish pre-existing modifications and untracked files.
- The three root APKs are byte-for-byte unchanged from baseline.
- `docs/reports/FINAL_RELEASE_READINESS_REPORT.md` pre-existed and was not overwritten. This report was created separately.
- Do not stage APKs, local AI Lab data/results, environment files, signing properties, or keystores. No signing material was opened.
- The report is the only file created specifically as this final deliverable.

## I. Final recommendation

**NOT READY — BLOCKING ISSUES REMAIN**

The source checks and browser/unit tests pass, but Android’s packaged web assets are stale, the native plugin has not been compiled or run on a device, and a fresh signed APK has not been produced or verified. The full audit also retains two high development-tool findings. Before installation or distribution, perform an approved Capacitor asset sync, Android release build, certificate/integrity verification, and device update validation while preserving the existing APKs and user data; decide separately whether to accept or remediate the remaining development-only advisories.
