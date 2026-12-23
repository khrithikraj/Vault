import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

function read(relativePath: string): string {
  return readFileSync(resolve(process.cwd(), relativePath), 'utf8')
}

describe('Android location settings bridge contract', () => {
  it("registers the plugin and opens this app's application-details settings", () => {
    const activity = read('android/app/src/main/java/com/khrithikraj/vault/MainActivity.java')
    const plugin = read('android/app/src/main/java/com/khrithikraj/vault/VaultLocationSettingsPlugin.java')

    expect(activity).toContain('registerPlugin(VaultLocationSettingsPlugin.class)')
    expect(plugin).toContain('@CapacitorPlugin(name = "VaultLocationSettings")')
    expect(plugin).toContain('Settings.ACTION_APPLICATION_DETAILS_SETTINGS')
    expect(plugin).toContain('getContext().getPackageName()')
    expect(plugin).toContain('call.resolve(result)')
  })
})
