# Raj's Vault — Product, UX, Reliability, and Release Audit

**Audit date:** 2026-12-17  
**Audited checkout:** `C:\Users\Hrithik\Downloads\Vault`  
**Branch / HEAD:** `main` / `b8d0caff522204ba2529c898b6d61015ade50d3f`  
**Mode:** Read-only source review and isolated verification. No application source, dependency, Android asset, database, or APK was changed.

## Executive summary

The application has a coherent, distinctive catalogue experience and broad browser/unit coverage. Session isolation, capture flows, reminder recurrence, keyboard-safe dialog layout, map URL validation, and consent-gated individual geocoding have useful automated tests. The full unit suite and browser suite passed in this checkout, and the six desktop/mobile screenshot comparisons matched their baselines.

The audit nevertheless found user-impacting reliability and product gaps:

- Google Maps URLs containing both viewport and place-pin coordinates resolve to the viewport coordinates, not the place pin.
- Note autosave can lose recent edits on close and can mark a failed write as saved.
- Branch CRUD updates the visible branch list before persistence is confirmed.
- Android share URLs are constructed from the WebView's local origin, which is not a portable recipient URL.
- The “Open Device Settings” action is currently a no-op.
- Nearby deliberately excludes completed entries, computes straight-line distance, and does not apply GPS uncertainty to its radius test.

The current dependency audit also reports 10 vulnerable development dependency packages, including one critical and one high severity finding. The production-only audit reports zero. No upgrade was attempted.

**Recommendation: NOT READY FOR UNQUALIFIED RELEASE.** Address the data-loss and Android-specific findings, confirm the intended Nearby semantics, and review the current development-toolchain advisories before approving a stable release. This is a source and browser audit—not a live-backend, Android-device, or production verification.

## Scope and method

Reviewed the current local source, tests, available migrations/configuration, prior screenshot baselines, and current Git status. Verification ran against the existing local checkout. Browser tests used the configured test/unconfigured application modes; the authentication E2E suite intercepts its test Supabase host. Geocoding UI tests mock the provider and persistence layer.

No Supabase production connection, database write, geocoding-provider request, APK build, Android asset sync, install, commit, or push was performed. One `npm audit` invocation queried the npm registry for advisory metadata. No environment-file values, Supabase temporary files, or signing credentials were read or reported.

### Feature inventory and traceability

| User capability | Main implementation | Existing evidence | Assessment |
|---|---|---|---|
| Sign in, account recovery, verification, and session changes | `src/App.tsx`, `src/hooks/useVault.ts`, `src/types/auth.ts` | `tests/unit/edgeAuth.test.ts`, `tests/unit/sessionIsolation.test.ts`, `tests/e2e/auth.spec.ts` | Session-bound state reset and stale-response protection have substantial unit coverage; auth screens have browser coverage. No live auth-provider validation was performed. |
| Catalogue items, categories, completion, search, sorting, and favorites | `src/App.tsx`, `src/components/ItemDetailOverlay.tsx`, `src/components/home/ArchiveObject.tsx`, `src/lib/search.ts`, `src/lib/ratings.ts` | `tests/e2e/app.spec.ts`, `tests/unit/favorites.test.ts`, `tests/unit/itemEditMetadata.test.ts`, `tests/unit/duplicates.test.ts` | Core navigation and UI flows are covered in browser preview mode. Database persistence is not exercised by those browser tests. |
| Capture and image/OCR-assisted entry | `src/components/CaptureFab.tsx` and capture helpers under `src/lib/` | Multiple capture, image-selection, duplicate-warning, focus, and viewport tests in `tests/e2e/app.spec.ts` | Good UI-flow coverage; not a physical camera/device test. OCR or image extraction is not evidence of durable backend persistence. |
| Notes and checklists | `src/components/NoteEditor.tsx`, `src/components/NoteDetailOverlay.tsx`, `src/hooks/useVault.ts` | `tests/e2e/app.spec.ts`, `tests/e2e/dialogViewport.spec.ts`, checklist-order and session-isolation unit tests | Editing, keyboard-sized layout, and checklist behavior are covered. Save rejection, close-before-debounce, and close/reopen durability have no dedicated regression test. |
| Recurring and one-time reminders | `src/components/reminders/`, `src/lib/reminders.ts`, `src/native/` | `tests/unit/reminders.test.ts`, `tests/unit/schedule.test.ts`, `tests/unit/nativeAlarmBridge.test.ts`, `tests/unit/delivery.test.ts`, `tests/e2e/reminders.spec.ts`, `tests/e2e/timePicker.spec.ts` | Recurrence, timezone calculations, UI, and bridge contracts are covered; actual Android notification delivery and reboot behavior were not device-tested. |
| Documents | `src/hooks/useDocuments.ts`, `src/components/documents/` | Document dialog/browser flows in `tests/e2e/app.spec.ts`; document session lifecycle in `tests/unit/sessionIsolation.test.ts` | Upload/view UX is represented; no live Storage upload, backend persistence, or large-file performance test was run. |
| Nearby places | `src/hooks/useNearbyLocation.ts`, `src/lib/nearbyQuery.ts`, `src/components/nearby/` | `tests/unit/geo.test.ts`, `tests/unit/nearbyQuery.test.ts`, `tests/unit/nearbyIntegration.test.ts`, `tests/unit/locationBridge.test.ts` | Pure distance/filter logic and permission bridges have tests. No Nearby browser E2E or real GPS/device result was run. |
| Manual coordinates, map URLs, short-link resolution, and individual location resolution | `src/components/item-detail/ManualCoordinateEditor.tsx`, `src/components/item-detail/LocationResolutionControl.tsx`, `src/lib/mapUrlParser.ts`, `src/lib/shortUrlResolver.ts`, `src/lib/geocoding/` | `tests/unit/manualCoordinates.test.ts`, `tests/unit/mapUrlParser.test.ts`, `tests/unit/shortUrlResolver.test.ts`, `tests/unit/geocodingValidation.test.ts`, `tests/unit/locationResolutionControl.test.tsx`, `tests/unit/locationResolverOCC.test.ts` | Consent, mocked provider/persistence, OCC, and redirect-security paths are tested. The combined viewport-plus-place-pin URL case is not. |
| Food Spot branches | `src/components/item-detail/FoodSpotBranches.tsx`, `src/lib/branches.ts` | `tests/unit/branches.test.ts`, branch flow in `tests/e2e/app.spec.ts`, branch OCC cases in `tests/unit/locationResolverOCC.test.ts` | Branch identity and sibling-coordinate preservation are tested at helper/resolver level. Branch add/edit/delete persistence failures are not covered. |
| Sharing items and notes | `src/lib/share.ts`, `src/components/SharedItemView.tsx`, `src/components/ShareStatusPanel.tsx` | Migration/source review only; no matching share unit or E2E test was found | Token snapshot and RPC access are source-reviewed, not end-to-end verified. Android URL construction is a likely portability defect. |
| Recently Deleted and restore/purge | `src/App.tsx`, `src/hooks/useVault.ts`, `src/hooks/useDocuments.ts` | Restore flows in `tests/e2e/app.spec.ts`; unit coverage in trash/session tests | Browser interaction is covered; production database behavior was not exercised. |
| PWA/native shell and location permissions | `src/main.tsx`, `capacitor.config.ts`, `android/app/src/main/AndroidManifest.xml`, `src/native/locationBridge.ts` | Android source-contract tests and browser viewport tests | Source contracts pass; no configured AVD or attached Android device was available. |

### Evidence-based scorecard

Scores use a 1–5 scale (5 = strongest evidence/outcome, 1 = weakest). `N/V` means this audit did not have adequate evidence to score that dimension. Mobile scores refer to browser mobile emulation, not an installed Android app. Performance was not benchmarked.

| Feature | Usefulness | Reliability | Consistency | Data integrity | Mobile | Desktop | Accessibility | Performance | Maintainability | Privacy | Test coverage |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Authentication/session | 4 | 4 | 4 | 4 | 4 | 4 | 4 | N/V | 4 | 4 | 4 |
| Catalogue/search/favorites | 5 | 4 | 4 | 3 | 4 | 4 | 4 | N/V | 3 | 4 | 4 |
| Capture/OCR | 4 | 4 | 4 | 4 | 3 | 4 | 3 | N/V | 3 | 4 | 4 |
| Notes/checklists | 5 | 2 | 4 | 2 | 4 | 4 | 3 | N/V | 3 | 4 | 2 |
| Reminders | 5 | 4 | 4 | 4 | 4 | 4 | 4 | N/V | 3 | 4 | 4 |
| Documents | 4 | 3 | 4 | 4 | 3 | 4 | 3 | N/V | 3 | 4 | 2 |
| Nearby | 4 | 2 | 3 | 3 | 3 | 4 | 3 | N/V | 3 | 4 | 3 |
| Maps/manual/geocoding | 4 | 3 | 3 | 4 | 3 | 3 | 3 | N/V | 3 | 4 | 4 |
| Branches | 4 | 2 | 3 | 2 | 3 | 4 | 3 | N/V | 3 | 4 | 3 |
| Completion reviews/ratings | 3 | 3 | 2 | 3 | 2 | 3 | 2 | N/V | 3 | 3 | 2 |
| Sharing | 3 | 2 | 3 | 3 | 2 | 4 | 3 | N/V | 3 | 2 | 1 |
| Recently Deleted | 4 | 4 | 4 | 4 | 4 | 4 | 4 | N/V | 4 | 4 | 3 |
| Native/PWA shell | 3 | 2 | 3 | 3 | 2 | 4 | 3 | N/V | 2 | 3 | 2 |

These are audit judgments, not user research or production telemetry. The largest reliability/data-integrity deductions correspond to findings F02–F05 and F12 below.

## Findings

### F01 — Google Maps place pin can be replaced by viewport coordinates

**Severity: High (location accuracy).** In the Google Maps parser, `/@lat,lng` is returned before the `!3dlat!4dlng` place payload is examined. When both are present and differ, the map viewport wins even though the place payload identifies the selected destination. A read-only execution of the actual TypeScript parser against a synthetic combined URL returned `17.4018,78.4812` from `@...`; the place payload was `17.3900,78.4900`. Existing tests cover the two formats separately, not the conflicting combined form.

This can store a plausible but incorrect coordinate and distort Nearby distance/radius results. The reported “3 km vs 15 km” cannot be confirmed for a specific real destination without its URL and coordinates; route-vs-straight-line distance is a separate expected difference (F07).

**Evidence:** [mapUrlParser.ts](../../../src/lib/mapUrlParser.ts#L193), [mapUrlParser.test.ts](../../../tests/unit/mapUrlParser.test.ts#L17).

### F02 — Note autosave can lose or misreport edits

**Severity: High (user data).** Autosave waits 600 ms. Closing/unmounting the note editor before the timer fires cancels that pending write. Once the timer fires, `lastSaved.current` is advanced before persistence finishes. `useVault.updateNote` reports a database error through the global message and returns normally, so the editor's `finally` clears its saving state without a success/failure result and the same draft is not retried. The manual Save action has the same “advance saved snapshot before confirmed persistence” ordering.

The existing browser tests cover editing/layout and simulated keyboard viewport behavior, but do not test early close, rejected persistence, or recovery/retry.

**Evidence:** [NoteEditor.tsx](../../../src/components/NoteEditor.tsx#L126), [NoteEditor.tsx](../../../src/components/NoteEditor.tsx#L192), [useVault.ts](../../../src/hooks/useVault.ts#L817), [NoteDetailOverlay.tsx](../../../src/components/NoteDetailOverlay.tsx#L30).

### F03 — Branch edits appear successful before persistence is confirmed

**Severity: High (user data).** `FoodSpotBranches.save()` and `remove()` update component-local state immediately and discard the result of `onUpdate`. The connected `App` callback also discards `vault.updateItem`'s result; on database errors `useVault.updateItem` sets a message and returns without updating the authoritative item. The branch list can therefore show an added/edited/deleted branch that was not persisted; the display may revert when reopened.

Existing branch tests cover metadata helpers and the successful resolver path, not add/edit/delete write failures.

**Evidence:** [FoodSpotBranches.tsx](../../../src/components/item-detail/FoodSpotBranches.tsx#L19), [App.tsx](../../../src/App.tsx#L1413), [useVault.ts](../../../src/hooks/useVault.ts#L655).

### F04 — Android share links use the local WebView origin

**Severity: High (Android sharing).** `buildShareUrl()` uses `window.location.origin`. The Capacitor configuration sets the Android scheme to `https` and does not configure a remote server URL; the native app is consequently served from the local WebView origin, not the public web deployment. A link created from Android can therefore point at a local `https://localhost/...` address that a recipient cannot open. No configured emulator or device was available to runtime-confirm this.

There is no share-focused test file or E2E flow. Before release, construct Android share links from the canonical public application URL and verify opening the link in a separate browser/device.

**Evidence:** [share.ts](../../../src/lib/share.ts#L109), [capacitor.config.ts](../../../capacitor.config.ts#L4), [ShareStatusPanel.tsx](../../../src/components/ShareStatusPanel.tsx#L11).

### F05 — “Open Device Settings” does not open settings

**Severity: Medium (Nearby recovery).** When location permission is permanently denied, the UI instructs the user to open app settings. The connected bridge implementation always returns `{ opened: false }` and performs no native action. The button therefore cannot complete the recovery path it promises.

**Evidence:** [NearbyLocationState.tsx](../../../src/components/nearby/NearbyLocationState.tsx#L49), [locationBridge.ts](../../../src/native/locationBridge.ts#L301).

### F06 — Completed places are excluded from Nearby

**Severity: Medium (reported product behavior).** `queryNearbyLocations` rejects any item whose status is not `saved`; `extractPhysicalLocations` documents the same exclusion. A unit test explicitly asserts that `done` items are excluded. Thus a completed place cannot be discovered in Nearby, even if it has fresh coordinates. This is verified current behavior, not an inference.

**Evidence:** [nearbyQuery.ts](../../../src/lib/nearbyQuery.ts#L102), [nearbyQuery.ts](../../../src/lib/nearbyQuery.ts#L197), [nearbyQuery.test.ts](../../../tests/unit/nearbyQuery.test.ts#L102).

### F07 — Nearby reports straight-line distance, not driving distance

**Severity: Medium (expectation/precision).** The query uses a local Haversine calculation between the current GPS coordinate and the saved coordinate. No route service is called. The card labels the result only as “km” / “km away,” so a short direct distance and a much longer road route can both be true. GPS accuracy is displayed in the header, but the uncertainty is not incorporated into the radius inclusion test. “Neighborhood centroid” is disclosed when the saved place coordinate itself is approximate.

Accordingly, a displayed 3 km versus Google Maps’ 15 km driving route is plausible and does not alone prove a calculation defect. The UI should distinguish direct distance from route distance and communicate uncertainty more explicitly.

**Evidence:** [nearbyQuery.ts](../../../src/lib/nearbyQuery.ts#L218), [NearbyCard.tsx](../../../src/components/nearby/NearbyCard.tsx#L12), [NearbyHeader.tsx](../../../src/components/nearby/NearbyHeader.tsx#L26).

### F08 — Completion review flow is generic and the star control is undersized

**Severity: Medium (UX/accessibility).** Every completed item receives a “Tried / What did you try?” form regardless of category, so movies, temples, and other completed items inherit food-oriented wording. The current item UI accepts a name and a star rating; although the metadata type supports an optional note, the UI does not collect a review note. Interactive stars use small icon-plus-padding buttons inside a `radiogroup` without radio roles; their hit areas are substantially smaller than typical mobile touch targets.

Rating calculation has unit coverage, but no dedicated review/rating component accessibility or category-specific workflow test was found.

**Evidence:** [ItemDetailOverlay.tsx](../../../src/components/ItemDetailOverlay.tsx#L537), [StarRating.tsx](../../../src/components/ui/StarRating.tsx#L7), [ratings.ts](../../../src/lib/ratings.ts#L13), [responsiveRating.test.ts](../../../tests/unit/responsiveRating.test.ts#L25).

### F09 — Branch feature availability is coupled to a display name

**Severity: Medium (maintainability/UX).** Branch management is rendered only when the category name is exactly `Food Spots`; geocoding eligibility and category buckets also use category names. Renaming that user-visible category can hide branch management and remove resolver eligibility even though its category ID and branch data remain unchanged.

**Evidence:** [ItemDetailOverlay.tsx](../../../src/components/ItemDetailOverlay.tsx#L526), [locationResolver.ts](../../../src/lib/geocoding/locationResolver.ts#L78), [nearbyQuery.ts](../../../src/lib/nearbyQuery.ts#L49).

### F10 — Missing-location banner does not identify affected entries

**Severity: Low (discoverability).** Nearby reports only a count and opens the bulk resolver. It does not show the unresolved item/branch names, individual failure status, or a direct way to open a selected record from that banner. Individual resolution controls exist inside item/branch detail, but a user must find the record first.

**Evidence:** [NearbyPanel.tsx](../../../src/components/nearby/NearbyPanel.tsx#L108), [LocationResolutionControl.tsx](../../../src/components/item-detail/LocationResolutionControl.tsx#L39).

### F11 — Android signing-properties ignore entry is misspelled

**Severity: Medium (repository hygiene).** `android/.gitignore` ends with `keystore.propertiess`, while the Gradle release configuration reads `keystore.properties`. The typo does not ignore the signing-properties filename under the Android directory. No such file appeared in the current Git status, and signing material was not inspected; this is a future accidental-staging risk, not evidence that a secret is currently exposed.

**Evidence:** [android/.gitignore](../../../android/.gitignore#L107), [build.gradle](../../../android/app/build.gradle#L18).

### F12 — Development dependency audit reports critical/high advisories

**Severity: High (toolchain risk; not production runtime).** Current `npm audit --json` reports 10 vulnerable package findings: 8 moderate, 1 high, and 1 critical. `npm audit --omit=dev` reports zero. Findings are in the development/tooling tree:

| Package | Installed | Audit severity | Dependency context |
|---|---:|---|---|
| `typescript-eslint` | 8.65.0 | Moderate | Direct development dependency |
| `@typescript-eslint/eslint-plugin` | 8.65.0 | Moderate | Transitive development dependency |
| `@typescript-eslint/parser` | 8.65.0 | Moderate | Transitive development dependency |
| `@typescript-eslint/type-utils` | 8.65.0 | Moderate | Transitive development dependency |
| `@typescript-eslint/typescript-estree` | 8.65.0 | Moderate | Transitive development dependency |
| `@typescript-eslint/utils` | 8.65.0 | Moderate | Transitive development dependency |
| `cross-spawn` | 7.0.6 | Critical | Transitive through development tooling |
| `minimatch` | 10.2.6 / 11.0.8 | Moderate | Transitive through development tooling |
| `semver` | 6.3.1 / 7.8.5 | Moderate | Transitive through development tooling |
| `tar` | 7.5.22 | High | Transitive through development tooling |

The audit output indicates fixes are available, but no dependency change was made. These findings do not establish exposure in the shipped production bundle; they do affect developer/CI install and build tooling and require explicit follow-up/acceptance.

## Verification results

| Check | Command / method | Result |
|---|---|---|
| TypeScript application | `npx tsc --noEmit -p tsconfig.app.json` | PASS |
| TypeScript Vite config | `npx tsc --noEmit -p tsconfig.node.json` | PASS |
| ESLint | `npm run lint` | PASS |
| Unit suite | `npm run test:unit` | PASS — 30 files, 521 tests |
| Behavior browser suite | `npx playwright test --grep-invert '@visual' --output=<session-only-directory> --reporter=list` | PASS — 209 passed, 19 skipped, 0 failed; 228 total across desktop Chrome, mobile Chrome, and desktop Edge; 7.2 minutes |
| Visual regression suite | `npx playwright test --grep '@visual' --output=<session-only-directory> --reporter=list` | PASS — 6 passed, 0 failed across desktop and mobile Chrome |
| Combined E2E count | Behavior + visual runs above | 215 passed, 19 skipped, 0 failed, 234 total |
| Production build | `npx vite build --outDir <session-only-directory> --emptyOutDir` with site URL variables blanked | PASS — output placed outside the repository; existing `dist` and APKs were not overwritten |
| Runtime dependency audit | `npm audit --omit=dev` | PASS — 0 vulnerabilities |
| Full dependency audit | `npm audit --json` | FAIL/known risk — 10 vulnerable package findings (8 moderate, 1 high, 1 critical), all in development tooling |
| Android web-asset consistency | SHA-256 comparison of the isolated production build and existing `android/app/src/main/assets/public` | PASS — all 40 production-build files match; two Android-only Cordova compatibility files are present |
| Android asset sync / Gradle APK build | Not run | Intentionally not run; sync/build could alter user-owned generated files or APKs |
| Android device validation | Device enumeration | BLOCKED — no attached device and no configured AVD; emulator executable/images exist, but no emulator was started |
| Production database / geocoding | Not run | Intentionally not run; provider and persistence dependencies are mocked in focused unit tests |

The 19 E2E skips are expected platform guards for touch-wheel tests on desktop and the desktop-only typed control on touch layouts; the touch cases run in the mobile project. No E2E failure was observed. The browser suite is not a live Supabase integration suite: test flows use preview/unconfigured modes and test-host interception.

### Focused test coverage notes

- Consent UI displays the selected address/provider; no request before approval; Cancel and dialog close make zero provider calls; approval makes one provider search; confirmed persistence calls `onResolved`; failed persistence and OCC conflict do not. These are covered with mocked provider/persistence in `tests/unit/locationResolutionControl.test.tsx`.
- OCC writes and failed/zero-row writes are covered in `tests/unit/locationResolverOCC.test.ts`.
- A selected branch update preserves sibling branch metadata; wrong parent item ID does not resolve a different item. A wrong branch-ID React integration case was not found.
- Map URL formats and short-link security checks have extensive unit tests, but no test combines conflicting `@viewport` and `!3d/!4d` destination coordinates.
- No dedicated share URL/snapshot test, NoteEditor persistence-failure test, or branch CRUD failure test was found.
- Existing screenshots were reviewed and visual comparisons passed: [desktop authenticated home](../../../tests/e2e/app.spec.ts-snapshots/authenticated-home-desktop-chrome-win32.png), [mobile authenticated home](../../../tests/e2e/app.spec.ts-snapshots/authenticated-home-mobile-chrome-win32.png), [desktop landing](../../../tests/e2e/landing.spec.ts-snapshots/frontispiece-desktop-chrome-win32.png), [mobile landing](../../../tests/e2e/landing.spec.ts-snapshots/frontispiece-mobile-chrome-win32.png).
- `androidKeyboardContract.test.ts` checks native source contracts and dialog layout. `dialogViewport.spec.ts` simulates a shorter browser viewport; neither is an Android/Gboard runtime test.

## Security, privacy, and accessibility

- A high-confidence secret-pattern scan of tracked application, Android, and edge-function source returned no matches. `.env.local` is ignored by `.gitignore`; its contents were not read or scanned. This is not a complete secret-management certification.
- Release signing configuration points to externally supplied properties. No signing properties, keystore, passwords, or private key were read.
- Android manifest declares coarse and fine location, but no background-location permission. The Nearby flow is foreground/on-demand and the GPS coordinate is held in transient in-memory state.
- Short-link resolver tests cover HTTPS-only URLs, ports, embedded credentials, local/IP destinations, origin/destination allowlists, loops, timeouts, and hop limits. No external link was resolved during the audit.
- Nominatim calls are explicitly disclosed in the resolution consent UI and use the existing provider/rate-limit/validation path. No geocoding request was sent.
- Share snapshots are explicit user actions and use a token RPC rather than general public table reads, according to source/migration review. A shared item snapshot includes notes, source/image references, category fields, and branch names/addresses; the UI presents the resulting link but no pre-share field-scope review. No live anonymous share was tested.
- Automated Axe checks exist for selected landing/auth surfaces, and browser tests cover focus handling and named controls. They do not prove whole-app screen-reader conformance. The rating control's role/target-size concerns remain.

## Prioritized roadmap

### Phase 0 — Protect user data and resolve release blockers

1. Make note saves report confirmed persistence to the editor; do not advance the saved snapshot until success, surface write failures, and flush or warn on close.
2. Make branch add/edit/delete commit outcomes explicit; keep the authoritative display unchanged until persistence succeeds or provide rollback.
3. Use the actual Google place coordinates when a URL contains both viewport and place-pin fields; add a conflicting-coordinate regression case.
4. Generate native share links from the canonical public site URL and validate Android share-sheet/copy behavior on a device.
5. Implement a real Android app-settings bridge for permanently denied location permission.
6. Resolve/accept the current critical and high development-toolchain advisories before stable distribution.

### Phase 1 — Improve Nearby correctness and discoverability

1. Decide and encode whether completed physical places appear by default; the requested product behavior says they should.
2. Label distance explicitly as straight-line distance unless a route provider is intentionally introduced. Surface GPS uncertainty in filtering/display.
3. Add an item/branch-level unresolved-location list with direct open/edit and clear failure/retry status.
4. Validate the map coordinate source against representative real-world URL fixtures without making test-time external requests.

### Phase 2 — Refine category and review UX/accessibility

1. Replace display-name coupling for Food Spot/physical-category behavior with stable category semantics or an explicit configuration.
2. Define category-appropriate completion/review language and whether written review notes are in scope.
3. Use accessible rating semantics and adequately sized mobile touch targets; add component-level accessibility tests.
4. Add component tests for branch write failures and location resolver identity boundaries.

### Phase 3 — Device and service validation

1. With approval, test Android location permission denial/recovery, precise/approximate readings, keyboard behavior, reminder delivery/reboot, and share-link portability on a disposable emulator or authorized device.
2. Use an isolated test backend for persistence, RLS, document upload, and anonymous share-link tests; do not use production data.
3. Run a separately approved Android sync/release build only after preserving and verifying the existing APK artifacts and signing setup.

## Questions / assumptions for product approval

- This report treats “completed places remain discoverable” as intended behavior based on the stated product requirement; current tests and code intentionally exclude them.
- Nearby distances are treated as straight-line distances, not driving routes. Confirm whether the product wants a route estimate or a more explicit straight-line label.
- A public canonical share domain was not provided in this checkout. Android share links need the approved production web origin.
- No requirement was inferred to redesign the visual system or add a new review schema.

## Git and artifact safety

The audit ran only in `C:\Users\Hrithik\Downloads\Vault`. The previously referenced Desktop checkout was not used. At the beginning and end, the branch, HEAD, remote, and dirty-file list were unchanged. There are no staged changes. The only new repository file from this audit is this report.

**Branch:** `main`  
**HEAD:** `b8d0caff522204ba2529c898b6d61015ade50d3f`  
**Origin:** `https://github.com/khrithikraj/Vault.git`

### Pre-existing modified tracked files

```text
android/.gitignore
android/app/build.gradle
android/app/capacitor.build.gradle
android/app/src/main/AndroidManifest.xml
android/build.gradle
android/capacitor.settings.gradle
package-lock.json
package.json
playwright.config.ts
src/App.tsx
src/components/CaptureFab.tsx
src/components/ItemDetailOverlay.tsx
src/components/home/FloatingNav.tsx
src/components/item-detail/FoodSpotBranches.tsx
src/components/ui/SortMenu.tsx
src/hooks/useMockVault.ts
src/hooks/useVault.ts
src/lib/branches.ts
src/lib/ratings.ts
src/types/app.ts
tests/e2e/reminders.spec.ts
tests/unit/branches.test.ts
vitest.config.ts
```

### Pre-existing untracked files

```text
Rajs-Vault-debug-backup.apk
Rajs-Vault-release-validation-20261113.apk
Rajs-Vault.apk
docs/reports/FINAL_RELEASE_READINESS_REPORT.md
src/components/item-detail/LocationResolutionControl.tsx
src/components/item-detail/ManualCoordinateEditor.tsx
src/components/nearby/NearbyBackfillDialog.tsx
src/components/nearby/NearbyCard.tsx
src/components/nearby/NearbyFilterBar.tsx
src/components/nearby/NearbyHeader.tsx
src/components/nearby/NearbyLocationState.tsx
src/hooks/useLocationBackfill.ts
src/hooks/useNearbyLocation.ts
src/lib/geo.ts
src/lib/geocoding/accuracyValidator.ts
src/lib/geocoding/locationResolver.ts
src/lib/geocoding/nominatimProvider.ts
src/lib/geocoding/runtimeConfig.ts
src/lib/geocoding/transport.ts
src/lib/geocoding/types.ts
src/lib/mapUrlParser.ts
src/lib/nearbyQuery.ts
src/lib/shortUrlResolver.ts
src/native/locationBridge.ts
tests/unit/geo.test.ts
tests/unit/geocodingValidation.test.ts
tests/unit/itemEditMetadata.test.ts
tests/unit/locationBackfill.test.ts
tests/unit/locationBridge.test.ts
tests/unit/locationPilot.test.ts
tests/unit/locationResolutionControl.test.tsx
tests/unit/locationResolverOCC.test.ts
tests/unit/manualCoordinates.test.ts
tests/unit/mapUrlParser.test.ts
tests/unit/nearbyIntegration.test.ts
tests/unit/nearbyQuery.test.ts
tests/unit/shortUrlResolver.test.ts
```

All entries above predated this report and remain untouched. Do not stage them as part of this audit. The three root APKs and existing final-release report were preserved. No APK was built or overwritten.
