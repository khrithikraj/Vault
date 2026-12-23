import { expect, test, type Page } from '@playwright/test'

const APP_ORIGIN = 'http://127.0.0.1:4173'

async function openDemo(page: Page) {
  await page.addInitScript(() => window.localStorage.setItem('vault:onboardingSeen', '1'))
  await page.goto('/')
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('heading', { name: 'Sign-in is unavailable.' })).toBeVisible({
    timeout: 15_000,
  })
  await page.getByRole('button', { name: 'Open demo' }).click()
  await expect(page.getByRole('heading', { name: 'All items' })).toBeVisible({ timeout: 15_000 })
}

async function createFoodSpotWithBranches(page: Page) {
  await page.getByRole('button', { name: 'Add item' }).click()
  await page.getByRole('menuitem', { name: /Item/ }).click()
  const capture = page.getByRole('dialog', { name: 'Add item' })
  await capture.getByRole('button', { name: 'Food Spots' }).click()
  await capture.getByRole('button', { name: 'Skip →' }).click()
  await expect(capture.getByRole('heading', { name: /> Place name/ })).toBeVisible()
  await capture.getByRole('textbox').fill('Radar Cafe')
  await capture.getByRole('button', { name: 'Continue →' }).click()
  await expect(capture.getByRole('heading', { name: /> Dish to try/ })).toBeVisible()
  await capture.getByRole('textbox').fill('Coffee')
  await capture.getByRole('button', { name: 'Continue →' }).click()
  await expect(capture.getByRole('heading', { name: /> Address/ })).toBeVisible()
  await capture.getByRole('button', { name: 'Continue →' }).click()
  await expect(capture.getByRole('heading', { name: /> Price/ })).toBeVisible()
  await capture.getByRole('button', { name: 'Continue →' }).click()
  await expect(capture.getByRole('heading', { name: /> Reference Image/ })).toBeVisible()
  await capture.getByRole('button', { name: 'Continue →' }).click()
  await expect(capture.getByRole('heading', { name: /> Notes/ })).toBeVisible()
  await capture.getByRole('button', { name: 'Review →' }).click()
  await capture.getByRole('button', { name: 'Save to vault' }).click()

  await page.getByRole('button', { name: 'Radar Cafe, archived item' }).click()
  const detail = page.getByRole('dialog', { name: 'Item details' })

  for (const branch of [
    { name: 'North', address: 'North branch address', lat: '17.401', lng: '78.4' },
    { name: 'South', address: 'South branch address', lat: '17.46', lng: '78.4' },
  ]) {
    await detail.getByRole('button', { name: 'Add branch' }).click()
    await detail.getByLabel('Branch name').fill(branch.name)
    await detail.getByLabel('Branch address').fill(branch.address)
    await detail.getByLabel('Latitude').fill(branch.lat)
    await detail.getByLabel('Longitude').fill(branch.lng)
    await detail.getByRole('button', { name: 'Save coordinates' }).click()
    await detail.getByRole('button', { name: 'Save branch' }).click()
    await expect(detail.getByText(branch.name, { exact: true })).toBeVisible()
  }

  await detail.getByRole('button', { name: 'Mark Radar Cafe as done' }).click()
  await page.getByRole('button', { name: 'Close item details' }).click()
}

function trackExternalRequests(page: Page) {
  const requests: string[] = []
  page.on('request', (request) => {
    if (new URL(request.url()).origin !== APP_ORIGIN) requests.push(request.url())
  })
  return requests
}

test('Nearby filters visit status and radius, and routes to the exact branch coordinates', async ({ page }) => {
  const externalRequests = trackExternalRequests(page)
  await page.context().grantPermissions(['geolocation'], { origin: APP_ORIGIN })
  await page.context().setGeolocation({ latitude: 17.4, longitude: 78.4 })
  await openDemo(page)
  await createFoodSpotWithBranches(page)

  await page.getByRole('button', { name: 'Nearby' }).click()
  await page.getByTestId('nearby-find-places-btn').click()
  await expect(page.locator('[data-testid^="nearby-card-"]').first()).toBeVisible()

  const card = page.locator('[data-testid^="nearby-card-"]').first()
  const directions = card.getByRole('link', { name: /Get directions to Radar Cafe at 17\.401, 78\.4/ })
  const directionsUrl = new URL((await directions.getAttribute('href')) ?? '')
  expect(directionsUrl.searchParams.get('destination')).toBe('17.401,78.4')
  await expect(page.locator('[data-testid^="nearby-card-"]')).toHaveCount(1)

  await page.getByTestId('nearby-radius-10').click()
  await expect(page.locator('[data-testid^="nearby-card-"]')).toHaveCount(2)
  await page.getByTestId('nearby-status-to_explore').click()
  await expect(page.getByText('0 places')).toBeVisible()
  await page.getByTestId('nearby-status-visited').click()
  await expect(page.locator('[data-testid^="nearby-card-"]')).toHaveCount(2)

  expect(externalRequests).toEqual([])
})

test('Nearby shows a permission-denied state without sending external requests', async ({ page }) => {
  const externalRequests = trackExternalRequests(page)
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: (_success: PositionCallback, error?: PositionErrorCallback) => {
          error?.({ code: 1, message: 'Permission denied', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 } as GeolocationPositionError)
        },
        watchPosition: () => 0,
        clearWatch: () => {},
      },
    })
  })
  await openDemo(page)
  await page.getByRole('button', { name: 'Nearby' }).click()
  await page.getByTestId('nearby-find-places-btn').click()

  await expect(page.getByText('Location Permission Needed', { exact: true })).toBeVisible()
  expect(externalRequests).toEqual([])
})
