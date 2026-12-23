import { describe, expect, it } from 'vitest'
import { defaultCategorySeeds } from '../../src/lib/defaults'
import { getCategoryCapability, isFoodCategory } from '../../src/lib/categoryCapabilities'
import { isEligiblePhysicalCategory } from '../../src/lib/geocoding/locationResolver'
import type { Category } from '../../src/types/app'

function categoryFromSeed(name: string, renamedTo?: string): Category {
  const seed = defaultCategorySeeds.find((candidate) => candidate.name === name)
  if (!seed) throw new Error(`Missing default category seed: ${name}`)

  return {
    id: `category-${name}`,
    user_id: 'user-1',
    ...seed,
    name: renamedTo ?? seed.name,
    created_at: '2026-01-01T00:00:00.000Z',
  }
}

describe('category capabilities', () => {
  it('retains the domain capability after a display-name change', () => {
    expect(getCategoryCapability(categoryFromSeed('Food Spots', 'Restaurants'))).toBe('food')
    expect(getCategoryCapability(categoryFromSeed('Movies & Series', 'Cinema'))).toBe('watch')
    expect(getCategoryCapability(categoryFromSeed('Temples', 'Places of worship'))).toBe('visit')
    expect(getCategoryCapability(categoryFromSeed('Things To Buy', 'Shopping'))).toBe('buy')
  })

  it('does not classify unrelated custom field schemas as built-in capabilities', () => {
    expect(
      getCategoryCapability({
        ...categoryFromSeed('Food Spots'),
        is_default: false,
        name: 'Reading list',
        field_schema: [{ key: 'author', label: 'Author', type: 'text', required: false }],
      }),
    ).toBeNull()
  })

  it('recognizes legacy default category rows without a field schema', () => {
    expect(
      isFoodCategory({
        ...categoryFromSeed('Food Spots'),
        field_schema: [],
      }),
    ).toBe(true)
  })

  it('keeps location resolution eligibility after a physical category is renamed', () => {
    expect(isEligiblePhysicalCategory(categoryFromSeed('Food Spots', 'Restaurants'))).toBe(true)
    expect(isEligiblePhysicalCategory(categoryFromSeed('Temples', 'Places of worship'))).toBe(true)
    expect(isEligiblePhysicalCategory(categoryFromSeed('Movies & Series', 'Cinema'))).toBe(false)
  })
})
