import { NextRequest, NextResponse } from 'next/server'

type PlaceLabel = { label: string; area?: string; city?: string; region?: string; country?: string }

const clean = (value: unknown) => (typeof value === 'string' ? value.trim().slice(0, 80) : '')

async function fromBigDataCloud(latitude: number, longitude: number): Promise<PlaceLabel | null> {
  const params = new URLSearchParams({ latitude: String(latitude), longitude: String(longitude), localityLanguage: 'en' })
  const response = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?${params}`, { next: { revalidate: 86400 } })
  if (!response.ok) return null
  const body = await response.json()
  const locality = clean(body.locality)
  const city = clean(body.city)
  const region = clean(body.principalSubdivision)
  const country = clean(body.countryName)
  const primary = city || locality || region || country
  if (!primary) return null
  const secondary = [region, country].find((part) => part && part.toLowerCase() !== primary.toLowerCase())
  return { label: secondary ? `${primary}, ${secondary}` : primary, area: locality || city || undefined, city: city || undefined, region: region || undefined, country: country || undefined }
}

async function fromNominatim(latitude: number, longitude: number): Promise<PlaceLabel | null> {
  const params = new URLSearchParams({ format: 'jsonv2', lat: String(latitude), lon: String(longitude), zoom: '10', addressdetails: '1' })
  const response = await fetch(`https://nominatim.openstreetmap.org/reverse?${params}`, {
    headers: { 'User-Agent': 'EcoPulse AI location lookup' },
    next: { revalidate: 86400 },
  })
  if (!response.ok) return null
  const body = await response.json()
  const address = body.address || {}
  const area = clean(address.suburb || address.neighbourhood || address.village || address.town || address.hamlet)
  const city = clean(address.city || address.town || address.municipality || address.county)
  const region = clean(address.state || address.province || address.region)
  const country = clean(address.country)
  const primary = city || area || region || country
  if (!primary) return null
  const secondary = [region, country].find((part) => part && part.toLowerCase() !== primary.toLowerCase())
  return {
    label: secondary ? `${primary}, ${secondary}` : primary,
    area: area || undefined,
    city: city || undefined,
    region: region || undefined,
    country: country || undefined,
  }
}

export async function GET(request: NextRequest) {
  const url = new URL(request.url)
  const latitude = Number(url.searchParams.get('latitude'))
  const longitude = Number(url.searchParams.get('longitude'))
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    return NextResponse.json({ error: 'A valid latitude and longitude are required.' }, { status: 400 })
  }
  try {
    let place = await fromBigDataCloud(latitude, longitude)
    if (!place) place = await fromNominatim(latitude, longitude)
    if (!place) return NextResponse.json({ error: 'No place name found for these coordinates.' }, { status: 404 })
    return NextResponse.json(place, { headers: { 'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800' } })
  } catch {
    return NextResponse.json({ error: 'Location name lookup is unavailable.' }, { status: 503 })
  }
}
