import { NextRequest, NextResponse } from 'next/server'

type PlaceLabel = { label: string; area?: string; city?: string; region?: string; country?: string }

const pick = (value: unknown) => (typeof value === 'string' ? value.trim().slice(0, 80) : '')

function composeLabel(parts: string[]) {
  const seen = new Set<string>()
  const unique: string[] = []
  for (const part of parts) {
    const value = part.trim()
    if (!value) continue
    const key = value.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    unique.push(value)
  }
  return unique.join(', ').slice(0, 120)
}

async function fromNominatim(latitude: number, longitude: number): Promise<PlaceLabel | null> {
  const params = new URLSearchParams({ format: 'jsonv2', lat: String(latitude), lon: String(longitude), zoom: '18', addressdetails: '1' })
  const response = await fetch(`https://nominatim.openstreetmap.org/reverse?${params}`, {
    headers: { 'User-Agent': 'EcoPulse AI location lookup' },
    next: { revalidate: 86400 },
  })
  if (!response.ok) return null
  const body = await response.json()
  const address = body.address || {}
  const area = pick(address.suburb || address.quarter || address.neighbourhood || address.village || address.hamlet || address.city_district)
  const city = pick(address.city || address.town || address.municipality || address.county)
  const region = pick(address.state || address.province || address.region)
  const country = pick(address.country)
  const label = composeLabel([area, city, region]) || composeLabel([area, city, country])
  if (!label) return null
  return { label, area: area || undefined, city: city || undefined, region: region || undefined, country: country || undefined }
}

async function fromBigDataCloud(latitude: number, longitude: number): Promise<PlaceLabel | null> {
  const params = new URLSearchParams({ latitude: String(latitude), longitude: String(longitude), localityLanguage: 'en' })
  const response = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?${params}`, { next: { revalidate: 86400 } })
  if (!response.ok) return null
  const body = await response.json()
  const locality = pick(body.locality)
  const city = pick(body.city)
  const region = pick(body.principalSubdivision)
  const country = pick(body.countryName)
  const label = composeLabel([city || locality || region || country, region]) || composeLabel([city || locality || country])
  if (!label) return null
  return { label, area: locality && locality.toLowerCase() !== city.toLowerCase() ? locality : city || undefined, city: city || undefined, region: region || undefined, country: country || undefined }
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url)
  const latitude = Number(url.searchParams.get('latitude'))
  const longitude = Number(url.searchParams.get('longitude'))
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    return NextResponse.json({ error: 'A valid latitude and longitude are required.' }, { status: 400 })
  }
  try {
    let place = await fromNominatim(latitude, longitude)
    if (!place) place = await fromBigDataCloud(latitude, longitude)
    if (!place) return NextResponse.json({ error: 'No place name found for these coordinates.' }, { status: 404 })
    return NextResponse.json(place, { headers: { 'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800' } })
  } catch {
    return NextResponse.json({ error: 'Location name lookup is unavailable.' }, { status: 503 })
  }
}
