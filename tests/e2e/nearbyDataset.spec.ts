import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import {
  NEARBY_BRANCH_FIXTURES,
  NEARBY_CITIES,
  NEARBY_FIXTURE_SOURCES,
  NEARBY_SEED_ITEMS,
  NEARBY_UNRESOLVED_FIXTURES,
} from '../fixtures/nearbyLocations'

const APP_ORIGIN = 'http://127.0.0.1:4173'
const TEST_RADIUS_KM = 25

type Point = { lat: number; lng: number }
type FixtureTarget = {
  key: string
  city: string
  title: string
  status: 'saved' | 'done'
  lat: number | null
  lng: number | null
  eligible: boolean
  branchName?: string
}

function referenceDistanceKm(origin: Point, destination: Point): number {
  const radians = (degrees: number) => degrees * Math.PI / 180
  const originLatitude = radians(origin.lat)
  const destinationLatitude = radians(destination.lat)
  const longitudeDifference = radians(destination.lng - origin.lng)
  const cosine =
    Math.sin(originLatitude) * Math.sin(destinationLatitude) +
    Math.cos(originLatitude) * Math.cos(destinationLatitude) * Math.cos(longitudeDifference)
  const centralAngle = Math.acos(Math.max(-1, Math.min(1, cosine)))
  return 6371 * centralAngle
}

function fixtureTargets(): FixtureTarget[] {
  return NEARBY_SEED_ITEMS.flatMap((item) => {
    const rawBranches = item.metadata.__branches
    if (Array.isArray(rawBranches)) {
      return rawBranches.flatMap((branch) => {
        if (!branch || typeof branch !== 'object') return []
        const record = branch as Record<string, unknown>
        const coords = record.coords
        if (!coords || typeof coords !== 'object') return []
        const point = coords as Record<string, unknown>
        if (typeof point.lat !== 'number' || typeof point.lng !== 'number') return []
        return [{
          key: `${item.id}:${String(record.id)}`,
          city: item.city,
          title: item.title,
          status: item.status,
          lat: point.lat,
          lng: point.lng,
          eligible: true,
          branchName: typeof record.name === 'string' ? record.name : '',
        }]
      })
    }

    const rawCoords = item.metadata.__coords
    if (!rawCoords || typeof rawCoords !== 'object') {
      return [{
        key: `${item.id}:main`,
        city: item.city,
        title: item.title,
        status: item.status,
        lat: null,
        lng: null,
        eligible: false,
      }]
    }

    const coords = rawCoords as Record<string, unknown>
    const address = item.metadata.address ?? item.metadata.location
    const fresh = typeof address === 'string' && coords.addressSnapshot === address
    return [{
      key: `${item.id}:main`,
      city: item.city,
      title: item.title,
      status: item.status,
      lat: typeof coords.lat === 'number' ? coords.lat : null,
      lng: typeof coords.lng === 'number' ? coords.lng : null,
      eligible: fresh,
    }]
  })
}

function formatDisplayedDistance(distanceKm: number): string {
  if (distanceKm < 0.05) return '< 0.1 km'
  if (distanceKm < 10) return `${distanceKm.toFixed(1)} km`
  return `${Math.round(distanceKm)} km`
}

function extractDisplayedDistance(label: string): number {
  const match = label.match(/^(< 0\.1|[\d.]+) km/)
  if (!match) throw new Error(`Unexpected Nearby distance label: ${label}`)
  return match[1] === '< 0.1' ? 0.05 : Number(match[1])
}

async function openDemo(page: Page) {
  await page.addInitScript((items) => {
    window.localStorage.setItem('vault:onboardingSeen', '1')
    window.localStorage.setItem('vault:e2e:nearby-items', JSON.stringify(items))
  }, NEARBY_SEED_ITEMS)
  await page.goto('/')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { name: 'Sign-in is unavailable.' })).toBeVisible({
    timeout: 15_000,
  })
  await page.getByRole('button', { name: 'Open demo' }).click()
  await expect(page.getByRole('heading', { name: 'All items' })).toBeVisible({ timeout: 15_000 })
}

function trackExternalRequests(page: Page) {
  const requests: string[] = []
  page.on('request', (request) => {
    if (new URL(request.url()).origin !== APP_ORIGIN) requests.push(request.url())
  })
  return requests
}

test('Nearby data-to-UI matches independent distances, filters, branches, and maps', async ({ page }, testInfo) => {
  const externalRequests = trackExternalRequests(page)
  const firstOrigin = NEARBY_CITIES[0].origin
  await page.context().grantPermissions(['geolocation'], { origin: APP_ORIGIN })
  await page.context().setGeolocation({
    latitude: firstOrigin.lat,
    longitude: firstOrigin.lng,
    accuracy: 8,
  })
  await openDemo(page)
  await page.getByRole('button', { name: 'Nearby' }).click()
  await page.getByTestId('nearby-find-places-btn').click()
  await expect(page.getByTestId('nearby-accuracy-badge')).toContainText('±8m')
  await page.getByTestId('nearby-radius-25').click()

  const allTargets = fixtureTargets()
  const resultRows: Array<Record<string, string | number | boolean>> = []
  const evidenceDirectory = path.resolve(process.cwd(), 'docs', 'evidence', 'nearby')
  await mkdir(evidenceDirectory, { recursive: true })
  const runStamp = new Date().toISOString().replace(/[:.]/g, '-')
  const unresolvedSummary = page.getByText('Show unresolved places and branches')
  if (await unresolvedSummary.count() > 0) await unresolvedSummary.click()

  for (let cityIndex = 0; cityIndex < NEARBY_CITIES.length; cityIndex += 1) {
    const cityFixture = NEARBY_CITIES[cityIndex]
    if (cityIndex > 0) {
      await page.context().setGeolocation({
        latitude: cityFixture.origin.lat,
        longitude: cityFixture.origin.lng,
        accuracy: 20 + cityIndex * 25,
      })
      await page.getByTestId('nearby-refresh-button').click()
      await expect(page.getByTestId('nearby-accuracy-badge')).toContainText(`±${20 + cityIndex * 25}m`)
    }

    const targetRows = allTargets.map((target) => {
      const distance = target.lat === null || target.lng === null
        ? null
        : referenceDistanceKm(cityFixture.origin, { lat: target.lat, lng: target.lng })
      return {
        target,
        distance,
        expectedVisible: target.eligible && distance !== null && distance <= TEST_RADIUS_KM,
      }
    })
    const expectedVisible = targetRows
      .filter((entry) => entry.expectedVisible)
      .sort((left, right) => {
        const distanceDifference = (left.distance ?? Infinity) - (right.distance ?? Infinity)
        if (distanceDifference !== 0) return distanceDifference
        const titleDifference = left.target.title.localeCompare(right.target.title)
        if (titleDifference !== 0) return titleDifference
        return (left.target.branchName ?? '').localeCompare(right.target.branchName ?? '')
      })
    const cards = page.locator('[data-testid^="nearby-card-"]')
    await expect(cards).toHaveCount(expectedVisible.length)
    const actualKeys = await cards.evaluateAll((elements) =>
      elements.map((element) => (element.getAttribute('data-testid') ?? '').replace('nearby-card-', '')),
    )
    expect(actualKeys).toEqual(expectedVisible.map((entry) => entry.target.key))

    for (const row of targetRows) {
      const distance = row.distance
      const card = page.locator(`[data-testid="nearby-card-${row.target.key}"]`)
      const actualVisible = await card.count() === 1
      let actualDisplay = 'N/A'
      let difference = 'N/A'
      if (actualVisible && distance !== null) {
        const distanceLabel = await card.locator('[aria-label*="straight-line distance"]').getAttribute('aria-label')
        expect(distanceLabel).not.toBeNull()
        const actualDistance = extractDisplayedDistance(distanceLabel ?? '')
        actualDisplay = formatDisplayedDistance(actualDistance)
        const precisionTolerance = distance < 0.05 ? 0.051 : distance < 10 ? 0.051 : 0.501
        const absoluteDifference = Math.abs(distance - actualDistance)
        expect(absoluteDifference).toBeLessThanOrEqual(precisionTolerance)
        difference = absoluteDifference.toFixed(3)

        const directions = card.locator('a[aria-label^="Get directions to"]')
        const directionsUrl = new URL((await directions.getAttribute('href')) ?? '')
        expect(directionsUrl.searchParams.get('destination')).toBe(`${row.target.lat},${row.target.lng}`)
      }

      expect(actualVisible).toBe(row.expectedVisible)
      resultRows.push({
        city: cityFixture.city,
        simulatedOrigin: `${cityFixture.origin.lat},${cityFixture.origin.lng} (${cityFixture.originLabel})`,
        destination: row.target.title + (row.target.branchName ? ` · ${row.target.branchName}` : ''),
        expectedDistanceKm: distance === null ? 'N/A' : distance.toFixed(3),
        actualDistanceDisplayed: actualDisplay,
        differenceKm: difference,
        radiusKm: TEST_RADIUS_KM,
        expectedVisibility: row.expectedVisible,
        actualVisibility: actualVisible,
        result: actualVisible === row.expectedVisible ? 'PASS' : 'FAIL',
      })
    }

    for (const radius of [5, 10, 15, 25] as const) {
      if (radius !== 25) await page.getByTestId(`nearby-radius-${radius}`).click()
      const expectedAtRadius = targetRows
        .filter((entry) => entry.target.eligible && entry.distance !== null && entry.distance <= radius)
        .sort((left, right) => {
          const distanceDifference = (left.distance ?? Infinity) - (right.distance ?? Infinity)
          if (distanceDifference !== 0) return distanceDifference
          const titleDifference = left.target.title.localeCompare(right.target.title)
          if (titleDifference !== 0) return titleDifference
          return (left.target.branchName ?? '').localeCompare(right.target.branchName ?? '')
        })
      await expect(cards).toHaveCount(expectedAtRadius.length)
      const keysAtRadius = await cards.evaluateAll((elements) =>
        elements.map((element) => (element.getAttribute('data-testid') ?? '').replace('nearby-card-', '')),
      )
      expect(keysAtRadius).toEqual(expectedAtRadius.map((entry) => entry.target.key))
      if (radius !== 25) await page.getByTestId('nearby-radius-25').click()
    }

    await expect(page.getByText('Bengaluru item missing coordinates')).toBeVisible()
    await expect(page.getByText('Bengaluru item with stale coordinates')).toBeVisible()
    await expect(page.locator(`[data-testid="nearby-card-blr-stale-wrong-coordinate:main"]`)).toHaveCount(0)

    await page.screenshot({
      path: path.join(
        evidenceDirectory,
        `nearby-${testInfo.project.name}-${cityFixture.city.toLowerCase()}-${runStamp}.png`,
      ),
      fullPage: true,
      animations: 'disabled',
    })

    if (cityFixture.city === 'Bengaluru') {
      await page.getByTestId('nearby-category-try').click()
      await expect(page.locator('[data-testid^="nearby-card-blr-mtr-branches:"]')).toHaveCount(2)
      await page.getByTestId('nearby-status-to_explore').click()
      await expect(page.locator('[data-testid^="nearby-card-blr-mtr-branches:"]')).toHaveCount(2)
      await page.getByTestId('nearby-status-visited').click()
      await expect(page.locator('[data-testid^="nearby-card-blr-mtr-branches:"]')).toHaveCount(0)
      await page.getByTestId('nearby-status-all').click()
      await page.getByTestId('nearby-category-visit').click()
      await expect(cards).toHaveCount(6)
      await page.getByTestId('nearby-category-all').click()
    }
    if (cityFixture.city === 'Hyderabad') {
      await page.getByTestId('nearby-category-buy').click()
      await expect(page.locator('[data-testid^="nearby-card-"]')).toHaveCount(1)
      await expect(page.getByRole('heading', { name: 'Laad Bazaar' })).toBeVisible()
      await page.getByTestId('nearby-category-watch').click()
      await expect(page.getByText('0 places')).toBeVisible()
      await page.getByTestId('nearby-category-all').click()
    }
  }

  await writeFile(
    path.join(evidenceDirectory, `nearby-results-${testInfo.project.name}-${runStamp}.json`),
    JSON.stringify({
      reference: 'Spherical law of cosines (6371 km mean Earth radius), independent of Vault Haversine implementation',
      displayTolerance: '0.051 km below 10 km; 0.501 km at 10 km or more, reflecting displayed rounding',
      origins: NEARBY_CITIES,
      coordinateSources: NEARBY_FIXTURE_SOURCES,
      branchFixtures: NEARBY_BRANCH_FIXTURES,
      unresolvedFixtures: NEARBY_UNRESOLVED_FIXTURES,
      results: resultRows,
    }, null, 2),
    'utf8',
  )
  expect(externalRequests).toEqual([])
})

test('Nearby handles unavailable GPS without sending external requests', async ({ page }) => {
  const externalRequests = trackExternalRequests(page)
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: (_success: PositionCallback, error?: PositionErrorCallback) => {
          error?.({ code: 2, message: 'Position unavailable', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 } as GeolocationPositionError)
        },
        watchPosition: () => 0,
        clearWatch: () => {},
      },
    })
  })
  await openDemo(page)
  await page.getByRole('button', { name: 'Nearby' }).click()
  await page.getByTestId('nearby-find-places-btn').click()
  await expect(page.getByText('Location Unavailable', { exact: true })).toBeVisible()
  expect(externalRequests).toEqual([])
})

test('Nearby manual coordinate correction adds the persisted place without geocoding', async ({ page }) => {
  const externalRequests = trackExternalRequests(page)
  const origin = NEARBY_CITIES[0].origin
  await page.context().grantPermissions(['geolocation'], { origin: APP_ORIGIN })
  await page.context().setGeolocation({
    latitude: origin.lat,
    longitude: origin.lng,
    accuracy: 10,
  })
  await openDemo(page)
  await page.getByRole('button', { name: 'Nearby' }).click()
  await page.getByTestId('nearby-find-places-btn').click()
  await page.getByTestId('nearby-radius-25').click()
  await page.getByText('Show unresolved places and branches').click()

  const unresolvedItem = page.locator('li').filter({ hasText: 'Bengaluru item missing coordinates' })
  await unresolvedItem.getByRole('button', { name: 'Edit address' }).click()
  const detail = page.getByRole('dialog', { name: 'Item details' })
  await detail.getByRole('button', { name: 'More actions' }).click()
  await page.getByRole('menuitem', { name: 'Edit' }).click()
  await detail.getByLabel('Latitude').fill(String(origin.lat))
  await detail.getByLabel('Longitude').fill(String(origin.lng))
  await detail.getByRole('button', { name: 'Save coordinates' }).click()
  await detail.getByRole('button', { name: 'Save changes' }).click()
  await expect(detail.getByTitle(/manual/)).toBeVisible()
  await page.getByRole('button', { name: 'Close item details' }).click()

  const correctedCard = page.locator('[data-testid="nearby-card-blr-missing-coordinates:main"]')
  await page.getByTestId('nearby-refresh-button').click()
  await expect(correctedCard).toBeVisible()
  const directions = new URL((await correctedCard.locator('a[aria-label^="Get directions to"]').getAttribute('href')) ?? '')
  expect(directions.searchParams.get('destination')).toBe(`${origin.lat},${origin.lng}`)
  expect(externalRequests).toEqual([])
})
