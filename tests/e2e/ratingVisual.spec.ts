import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'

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

async function createRatedFoodSpot(page: Page) {
  await page.getByRole('button', { name: 'Add item' }).click()
  await page.getByRole('menuitem', { name: /Item/ }).click()
  const capture = page.getByRole('dialog', { name: 'Add item' })
  await capture.getByRole('button', { name: 'Food Spots' }).click()
  await capture.getByRole('button', { name: 'Skip →' }).click()
  await expect(capture.getByRole('heading', { name: /> Place name/ })).toBeVisible()
  await capture.getByRole('textbox').fill('Rating visual cafe')
  await capture.getByRole('button', { name: 'Continue →' }).click()
  await expect(capture.getByRole('heading', { name: /> Dish to try/ })).toBeVisible()
  await capture.getByRole('textbox').fill('Sample dish')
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

  await page.getByRole('button', { name: 'Rating visual cafe, archived item' }).click()
  const detail = page.getByRole('dialog', { name: 'Item details' })
  await detail.getByRole('button', { name: 'Mark Rating visual cafe as done' }).click()
  await detail.getByRole('textbox', { name: 'What did you try?' }).fill('Sample dish')
  await detail.getByRole('radio', { name: '4 stars' })
    .or(detail.getByRole('button', { name: '4 stars' }))
    .first()
    .click()
  await detail.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(detail.locator('section[aria-labelledby="item-identity-heading"] .vault-chip')).toBeVisible()
  return detail
}

async function writeScreenshots(page: Page, detail: Locator, viewport: string, info: TestInfo) {
  const outputDirectory = resolve(
    process.env.RATING_SCREENSHOT_DIR ?? info.outputPath('rating-visual'),
  )
  const tag = process.env.RATING_SCREENSHOT_TAG ?? 'after'
  mkdirSync(outputDirectory, { recursive: true })

  const rating = detail.locator('section[aria-labelledby="item-identity-heading"] .vault-chip')
  const expectedStars = Number(process.env.RATING_VISUAL_EXPECTED_STARS ?? '1')
  await expect(rating.locator('svg')).toHaveCount(expectedStars)
  await detail.screenshot({ path: join(outputDirectory, `${tag}-${viewport}-detail.png`) })

  await page.getByRole('button', { name: 'Close item details' }).click()
  const card = page.getByRole('button', { name: 'Rating visual cafe, archived item' })
  await expect(card).toBeVisible()
  await card.screenshot({ path: join(outputDirectory, `${tag}-${viewport}-card.png`) })
}

test('read-only rating stays compact at desktop resolution @visual', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop-chrome')
  await page.setViewportSize({ width: 1440, height: 900 })
  await openDemo(page)
  const detail = await createRatedFoodSpot(page)
  await writeScreenshots(page, detail, 'desktop-1440x900', info)
})

test('read-only rating stays compact at Pixel 7 viewport @visual', async ({ page }, info) => {
  test.skip(info.project.name !== 'mobile-chrome')
  await page.setViewportSize({ width: 412, height: 915 })
  await openDemo(page)
  const detail = await createRatedFoodSpot(page)
  await writeScreenshots(page, detail, 'pixel-7-412x915', info)
})
