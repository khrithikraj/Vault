# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: ratingVisual.spec.ts >> read-only rating stays compact at desktop resolution @visual
- Location: tests\e2e\ratingVisual.spec.ts:69:1

# Error details

```
Test timeout of 90000ms exceeded.
```

```
Error: page.goto: Test timeout of 90000ms exceeded.
Call log:
  - navigating to "http://127.0.0.1:4173/", waiting until "load"

```

# Test source

```ts
  1  | import { mkdirSync } from 'node:fs'
  2  | import { join, resolve } from 'node:path'
  3  | import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test'
  4  | 
  5  | async function openDemo(page: Page) {
  6  |   await page.addInitScript(() => window.localStorage.setItem('vault:onboardingSeen', '1'))
> 7  |   await page.goto('/')
     |              ^ Error: page.goto: Test timeout of 90000ms exceeded.
  8  |   await page.getByRole('button', { name: 'Sign in' }).click()
  9  |   await expect(page.getByRole('heading', { name: 'Sign-in is unavailable.' })).toBeVisible({
  10 |     timeout: 15_000,
  11 |   })
  12 |   await page.getByRole('button', { name: 'Open demo' }).click()
  13 |   await expect(page.getByRole('heading', { name: 'All items' })).toBeVisible({ timeout: 15_000 })
  14 | }
  15 | 
  16 | async function createRatedFoodSpot(page: Page) {
  17 |   await page.getByRole('button', { name: 'Add item' }).click()
  18 |   await page.getByRole('menuitem', { name: /Item/ }).click()
  19 |   const capture = page.getByRole('dialog', { name: 'Add item' })
  20 |   await capture.getByRole('button', { name: 'Food Spots' }).click()
  21 |   await capture.getByRole('button', { name: 'Skip →' }).click()
  22 |   await expect(capture.getByRole('heading', { name: /> Place name/ })).toBeVisible()
  23 |   await capture.getByRole('textbox').fill('Rating visual cafe')
  24 |   await capture.getByRole('button', { name: 'Continue →' }).click()
  25 |   await expect(capture.getByRole('heading', { name: /> Dish to try/ })).toBeVisible()
  26 |   await capture.getByRole('textbox').fill('Sample dish')
  27 |   await capture.getByRole('button', { name: 'Continue →' }).click()
  28 |   await expect(capture.getByRole('heading', { name: /> Address/ })).toBeVisible()
  29 |   await capture.getByRole('button', { name: 'Continue →' }).click()
  30 |   await expect(capture.getByRole('heading', { name: /> Price/ })).toBeVisible()
  31 |   await capture.getByRole('button', { name: 'Continue →' }).click()
  32 |   await expect(capture.getByRole('heading', { name: /> Reference Image/ })).toBeVisible()
  33 |   await capture.getByRole('button', { name: 'Continue →' }).click()
  34 |   await expect(capture.getByRole('heading', { name: /> Notes/ })).toBeVisible()
  35 |   await capture.getByRole('button', { name: 'Review →' }).click()
  36 |   await capture.getByRole('button', { name: 'Save to vault' }).click()
  37 | 
  38 |   await page.getByRole('button', { name: 'Rating visual cafe, archived item' }).click()
  39 |   const detail = page.getByRole('dialog', { name: 'Item details' })
  40 |   await detail.getByRole('button', { name: 'Mark Rating visual cafe as done' }).click()
  41 |   await detail.getByRole('textbox', { name: 'What did you try?' }).fill('Sample dish')
  42 |   await detail.getByRole('radio', { name: '4 stars' })
  43 |     .or(detail.getByRole('button', { name: '4 stars' }))
  44 |     .first()
  45 |     .click()
  46 |   await detail.getByRole('button', { name: 'Add', exact: true }).click()
  47 |   await expect(detail.locator('section[aria-labelledby="item-identity-heading"] .vault-chip')).toBeVisible()
  48 |   return detail
  49 | }
  50 | 
  51 | async function writeScreenshots(page: Page, detail: Locator, viewport: string, info: TestInfo) {
  52 |   const outputDirectory = resolve(
  53 |     process.env.RATING_SCREENSHOT_DIR ?? info.outputPath('rating-visual'),
  54 |   )
  55 |   const tag = process.env.RATING_SCREENSHOT_TAG ?? 'after'
  56 |   mkdirSync(outputDirectory, { recursive: true })
  57 | 
  58 |   const rating = detail.locator('section[aria-labelledby="item-identity-heading"] .vault-chip')
  59 |   const expectedStars = Number(process.env.RATING_VISUAL_EXPECTED_STARS ?? '1')
  60 |   await expect(rating.locator('svg')).toHaveCount(expectedStars)
  61 |   await detail.screenshot({ path: join(outputDirectory, `${tag}-${viewport}-detail.png`) })
  62 | 
  63 |   await page.getByRole('button', { name: 'Close item details' }).click()
  64 |   const card = page.getByRole('button', { name: 'Rating visual cafe, archived item' })
  65 |   await expect(card).toBeVisible()
  66 |   await card.screenshot({ path: join(outputDirectory, `${tag}-${viewport}-card.png`) })
  67 | }
  68 | 
  69 | test('read-only rating stays compact at desktop resolution @visual', async ({ page }, info) => {
  70 |   test.skip(info.project.name !== 'desktop-chrome')
  71 |   await page.setViewportSize({ width: 1440, height: 900 })
  72 |   await openDemo(page)
  73 |   const detail = await createRatedFoodSpot(page)
  74 |   await writeScreenshots(page, detail, 'desktop-1440x900', info)
  75 | })
  76 | 
  77 | test('read-only rating stays compact at Pixel 7 viewport @visual', async ({ page }, info) => {
  78 |   test.skip(info.project.name !== 'mobile-chrome')
  79 |   await page.setViewportSize({ width: 412, height: 915 })
  80 |   await openDemo(page)
  81 |   const detail = await createRatedFoodSpot(page)
  82 |   await writeScreenshots(page, detail, 'pixel-7-412x915', info)
  83 | })
  84 | 
```