# Android App Links

Shared item and note snapshots use the existing `/s/:token` route on the canonical HTTPS site. The initial verified-domain configuration is `vault-nu-tan.vercel.app`; the same share page remains available in a browser when Vault is not installed.

## Local implementation

- `android/app/src/main/AndroidManifest.xml` declares an `autoVerify` HTTPS filter limited to `/s/`.
- Gradle reads the host from `-PvaultAppLinkHost=...` or `VAULT_APP_LINK_HOST`, defaulting to `vault-nu-tan.vercel.app`.
- `public/.well-known/assetlinks.json` declares package `com.khrithikraj.vault` and the SHA-256 fingerprint of the existing release signing certificate.
- The Capacitor App plugin handles cold-start URLs with `getLaunchUrl()` and warm/background URLs with `appUrlOpen`. Only trusted HTTPS origins and supported share-token paths are accepted. The app resolves the token through the existing read-only shared-snapshot flow; it does not fetch arbitrary URLs or bypass authentication/RLS.
- `VITE_APP_LINK_ORIGINS` may contain comma-separated additional HTTPS origins during a domain migration. Every added domain must also serve its own matching assetlinks file. `VITE_SITE_URL` remains the canonical share-link origin.

## Live verification and deployment prerequisites

This repository change only prepares local Android/web configuration; it does **not** publish or verify the association. Before App Links can be considered verified:

1. Deploy the site so `https://vault-nu-tan.vercel.app/.well-known/assetlinks.json` returns the exact JSON file with `Content-Type: application/json`, without a redirect or authentication.
2. Confirm the deployed file contains the package ID and fingerprint for the certificate used to sign the installed release. Do not substitute a debug certificate.
3. Build/install an approved APK, then verify Android's domain association state (for example with `adb shell pm get-app-links com.khrithikraj.vault`) and exercise cold, warm, and background URL opens on a device.
4. For a future shorter domain, serve the same association file there, set it as `VITE_SITE_URL`, configure `vaultAppLinkHost` for the Android build, and include both HTTPS origins in `VITE_APP_LINK_ORIGINS` if both domains must remain accepted during migration.

No deployment, live-domain verification, APK build, or device install was performed for this change.
