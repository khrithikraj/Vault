import type { FoodSpotBranch, VaultCoords, VaultItem } from '../../src/types/app'

export type NearbyFixtureItem = Omit<VaultItem, 'category_id'> & {
  categoryName: string
  city: string
  sourceUrl: string
  coordinateNote: string
}

export type NearbyCityFixture = {
  city: string
  origin: { lat: number; lng: number }
  originLabel: string
  originSourceUrl: string
}

const WIKIDATA = 'https://www.wikidata.org/wiki/'

export const NEARBY_CITIES: NearbyCityFixture[] = [
  {
    city: 'Bengaluru',
    origin: { lat: 12.979693, lng: 77.590658 },
    originLabel: 'Vidhana Soudha',
    originSourceUrl: `${WIKIDATA}Q283257`,
  },
  {
    city: 'Hyderabad',
    origin: { lat: 17.36160692, lng: 78.47465723 },
    originLabel: 'Charminar',
    originSourceUrl: `${WIKIDATA}Q1771696`,
  },
  {
    city: 'Chennai',
    origin: { lat: 13.03388889, lng: 80.26972222 },
    originLabel: 'Kapaleeshwarar Temple',
    originSourceUrl: `${WIKIDATA}Q1587164`,
  },
  {
    city: 'Anantapur',
    origin: { lat: 14.683333333, lng: 77.6 },
    originLabel: 'Ananthapuram city reference point',
    originSourceUrl: `${WIKIDATA}Q760144`,
  },
  {
    city: 'Visakhapatnam',
    origin: { lat: 17.723, lng: 83.301 },
    originLabel: 'Visakhapatnam Urban mandal reference point',
    originSourceUrl: `${WIKIDATA}Q18395504`,
  },
]

type PlaceDefinition = {
  id: string
  title: string
  city: string
  lat: number
  lng: number
  categoryName?: string
  status?: VaultItem['status']
  sourceUrl: string
  coordinateNote?: string
}

const places: PlaceDefinition[] = [
  { id: 'blr-cubbon-park', title: 'Cubbon Park', city: 'Bengaluru', lat: 12.975, lng: 77.593333333, sourceUrl: `${WIKIDATA}Q3633776` },
  { id: 'blr-planetarium', title: 'Jawaharlal Nehru Planetarium', city: 'Bengaluru', lat: 12.984733333, lng: 77.589788888, sourceUrl: `${WIKIDATA}Q13112147` },
  { id: 'blr-military-memorial', title: 'National Military Memorial', city: 'Bengaluru', lat: 12.985521, lng: 77.590458, sourceUrl: `${WIKIDATA}Q18379547` },
  { id: 'blr-high-court', title: 'Karnataka High Court', city: 'Bengaluru', lat: 12.977836, lng: 77.592572, sourceUrl: `${WIKIDATA}Q2443381` },
  { id: 'blr-attara-kacheri', title: 'Attara Kacheri', city: 'Bengaluru', lat: 12.978055555, lng: 77.5925, sourceUrl: `${WIKIDATA}Q104755615` },
  { id: 'blr-bannerghatta', title: 'Bannerghatta National Park', city: 'Bengaluru', lat: 12.80083333, lng: 77.57555556, sourceUrl: `${WIKIDATA}Q2588520` },
  { id: 'hyd-charminar', title: 'Charminar', city: 'Hyderabad', lat: 17.36160692, lng: 78.47465723, sourceUrl: `${WIKIDATA}Q1771696` },
  { id: 'hyd-mecca-masjid', title: 'Mecca Masjid', city: 'Hyderabad', lat: 17.360555555, lng: 78.473333333, sourceUrl: `${WIKIDATA}Q536288` },
  { id: 'hyd-laad-bazaar', title: 'Laad Bazaar', city: 'Hyderabad', lat: 17.361923, lng: 78.472842, categoryName: 'Things To Buy', sourceUrl: `${WIKIDATA}Q6466530` },
  { id: 'hyd-char-kaman', title: 'Char Kaman', city: 'Hyderabad', lat: 17.36222222, lng: 78.47472222, sourceUrl: `${WIKIDATA}Q5073641` },
  { id: 'hyd-sardar-mahal', title: 'Sardar Mahal', city: 'Hyderabad', lat: 17.3609, lng: 78.4764, sourceUrl: `${WIKIDATA}Q7423702` },
  { id: 'hyd-golconda', title: 'Golconda Fort', city: 'Hyderabad', lat: 17.383309, lng: 78.401053, sourceUrl: `${WIKIDATA}Q17986822` },
  { id: 'hyd-hussain-sagar', title: 'Hussain Sagar', city: 'Hyderabad', lat: 17.42222, lng: 78.47389, sourceUrl: `${WIKIDATA}Q3275994` },
  { id: 'chn-kapaleeshwarar', title: 'Kapaleeshwarar Temple', city: 'Chennai', lat: 13.03388889, lng: 80.26972222, sourceUrl: `${WIKIDATA}Q1587164` },
  { id: 'chn-kachchaleswarar', title: 'Kachchaleswarar Temple', city: 'Chennai', lat: 13.033634, lng: 80.270199, sourceUrl: `${WIKIDATA}Q6344625` },
  { id: 'chn-velleeswarar', title: 'Velleeswarar Temple', city: 'Chennai', lat: 13.032222222, lng: 80.269444444, sourceUrl: `${WIKIDATA}Q7919166` },
  { id: 'chn-tirumailai-station', title: 'Tirumailai Railway Station', city: 'Chennai', lat: 13.03497, lng: 80.267038, sourceUrl: `${WIKIDATA}Q7785353` },
  { id: 'chn-ramakrishna-math', title: 'Sri Ramakrishna Math', city: 'Chennai', lat: 13.0308, lng: 80.2672, sourceUrl: `${WIKIDATA}Q7586210` },
  { id: 'chn-marina-beach', title: 'Marina Beach', city: 'Chennai', lat: 13.05418, lng: 80.28368, sourceUrl: `${WIKIDATA}Q673659` },
  { id: 'chn-fort-st-george', title: 'Fort St. George', city: 'Chennai', lat: 13.07972222, lng: 80.28694444, sourceUrl: `${WIKIDATA}Q1438739` },
  { id: 'chn-central-station', title: 'Chennai Central', city: 'Chennai', lat: 13.0814279, lng: 80.2729073, sourceUrl: `${WIKIDATA}Q5091428` },
  { id: 'ant-clock-tower', title: 'Anantapur Clock Tower', city: 'Anantapur', lat: 14.681141, lng: 77.596248, sourceUrl: `${WIKIDATA}Q28170038` },
  { id: 'ant-railway-station', title: 'Anantapur Railway Station', city: 'Anantapur', lat: 14.686478, lng: 77.595312, sourceUrl: `${WIKIDATA}Q28035273` },
  { id: 'ant-police-ground', title: 'Police Parade Ground', city: 'Anantapur', lat: 14.6746, lng: 77.5939, sourceUrl: `${WIKIDATA}Q118875536` },
  { id: 'ant-stadium', title: 'Neelam Sanjeeva Reddy Stadium', city: 'Anantapur', lat: 14.67827778, lng: 77.59030833, sourceUrl: `${WIKIDATA}Q6986772` },
  { id: 'ant-government-college', title: 'Government College, Anantapur', city: 'Anantapur', lat: 14.6834044, lng: 77.5952018, sourceUrl: `${WIKIDATA}Q25569269` },
  { id: 'viz-city-central-park', title: 'City Central Park', city: 'Visakhapatnam', lat: 17.721753, lng: 83.305728, sourceUrl: `${WIKIDATA}Q38250834` },
  { id: 'viz-vuda-park', title: 'VUDA Park', city: 'Visakhapatnam', lat: 17.72408, lng: 83.339281, sourceUrl: `${WIKIDATA}Q24945964` },
  { id: 'viz-tenneti-park', title: 'Tenneti Park', city: 'Visakhapatnam', lat: 17.747944, lng: 83.349915, sourceUrl: `${WIKIDATA}Q28154517` },
  { id: 'viz-visakha-museum', title: 'Visakha Museum', city: 'Visakhapatnam', lat: 17.720707, lng: 83.333831, sourceUrl: `${WIKIDATA}Q17027516` },
  { id: 'viz-kailasagiri', title: 'Kailasagiri', city: 'Visakhapatnam', lat: 17.748992, lng: 83.342236, sourceUrl: `${WIKIDATA}Q17061607` },
]

function makeCoords(place: PlaceDefinition, provenance: VaultCoords['provenance'] = 'geocoding'): VaultCoords {
  const address = `${place.title}, ${place.city}`
  return {
    lat: place.lat,
    lng: place.lng,
    provenance,
    addressSnapshot: address,
    resolvedAt: '2026-01-01T00:00:00.000Z',
    accuracy: 'street',
  }
}

function makePlaceItem(place: PlaceDefinition, index: number): NearbyFixtureItem {
  const address = `${place.title}, ${place.city}`
  const categoryName = place.categoryName ?? 'Places To Visit'
  const coords = makeCoords(place, place.id === 'blr-cubbon-park' ? 'manual' : 'geocoding')

  return {
    id: place.id,
    user_id: 'nearby-fixture-user',
    categoryName,
    city: place.city,
    sourceUrl: place.sourceUrl,
    coordinateNote: place.coordinateNote ?? 'Wikidata representative coordinate; not independently verified as a venue entrance or turn-by-turn destination pin.',
    title: place.title,
    notes: null,
    image_url: null,
    source_url: null,
    tags: [],
    status: place.status ?? (index % 3 === 0 ? 'done' : 'saved'),
    metadata: {
      address,
      location: address,
      __coords: coords,
    },
    is_favorite: false,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    deleted_at: null,
  }
}

function makeBranch(
  id: string,
  name: string,
  address: string,
  lat: number,
  lng: number,
  search: string,
): FoodSpotBranch {
  return {
    id,
    name,
    address,
    mapUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(search)}`,
    coords: {
      lat,
      lng,
      provenance: 'geocoding',
      addressSnapshot: address,
      resolvedAt: '2026-01-01T00:00:00.000Z',
      accuracy: 'street',
    },
  }
}

const foodBranches = [
  makeBranch('mtr-lalbagh', 'Lalbagh Road', 'MTR 1924, Lalbagh Road, Bengaluru', 12.9558, 77.5822, 'MTR 1924 Lalbagh Road Bengaluru'),
  makeBranch('mtr-indiranagar', 'Indiranagar', 'MTR, Indiranagar, Bengaluru', 12.978, 77.64, 'MTR Indiranagar Bengaluru'),
]

const branchItem: NearbyFixtureItem = {
  id: 'blr-mtr-branches',
  user_id: 'nearby-fixture-user',
  categoryName: 'Food Spots',
  city: 'Bengaluru',
  sourceUrl: 'https://www.google.com/maps/search/?api=1&query=MTR+1924+Bengaluru',
  coordinateNote: 'Approximate search-result locations for a real food brand; verify destination entrances before navigation.',
  title: 'MTR food spot branches',
  notes: null,
  image_url: null,
  source_url: null,
  tags: [],
  status: 'saved',
  metadata: { __branches: foodBranches },
  is_favorite: false,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
  deleted_at: null,
}

const unresolvedItems: NearbyFixtureItem[] = [
  {
    id: 'blr-missing-coordinates',
    user_id: 'nearby-fixture-user',
    categoryName: 'Places To Visit',
    city: 'Bengaluru',
    sourceUrl: `${WIKIDATA}Q283257`,
    coordinateNote: 'No coordinate record; intentionally unresolved fixture.',
    title: 'Bengaluru item missing coordinates',
    notes: null,
    image_url: null,
    source_url: null,
    tags: [],
    status: 'saved',
    metadata: { location: 'Vidhana Soudha, Bengaluru' },
    is_favorite: false,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    deleted_at: null,
  },
  {
    id: 'blr-stale-wrong-coordinate',
    user_id: 'nearby-fixture-user',
    categoryName: 'Places To Visit',
    city: 'Bengaluru',
    sourceUrl: `${WIKIDATA}Q283257`,
    coordinateNote: 'Deliberately stale coordinate snapshot; should not appear as a fresh Nearby result.',
    title: 'Bengaluru item with stale coordinates',
    notes: null,
    image_url: null,
    source_url: null,
    tags: [],
    status: 'saved',
    metadata: {
      location: 'A different destination, Bengaluru',
      __coords: {
        lat: 12.979693,
        lng: 77.590658,
        provenance: 'geocoding',
        addressSnapshot: 'Old Vidhana Soudha address',
        resolvedAt: '2026-01-01T00:00:00.000Z',
      } satisfies VaultCoords,
    },
    is_favorite: false,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    deleted_at: null,
  },
]

export const NEARBY_SEED_ITEMS: NearbyFixtureItem[] = [
  ...places.map(makePlaceItem),
  branchItem,
  ...unresolvedItems,
]

export const NEARBY_FIXTURE_SOURCES = places.map((place, index) => ({
  id: place.id,
  title: place.title,
  city: place.city,
  latitude: place.lat,
  longitude: place.lng,
  category: place.categoryName ?? 'Places To Visit',
  status: place.status ?? (index % 3 === 0 ? 'done' : 'saved'),
  sourceUrl: place.sourceUrl,
  coordinateNote: place.coordinateNote ?? 'Wikidata representative coordinate; not independently verified as a venue entrance or turn-by-turn destination pin.',
}))

export const NEARBY_BRANCH_FIXTURES = foodBranches
export const NEARBY_UNRESOLVED_FIXTURES = unresolvedItems.map((item) => ({
  id: item.id,
  title: item.title,
  city: item.city,
  location: item.metadata.location,
  coordinateRecord: item.metadata.__coords ?? null,
  sourceUrl: item.sourceUrl,
  note: item.coordinateNote,
}))
