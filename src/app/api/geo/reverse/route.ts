import { NextResponse } from "next/server";

interface NominatimAddress {
  suburb?: string;
  neighbourhood?: string;
  city_district?: string;
  town?: string;
  city?: string;
  county?: string;
  state_district?: string;
  state?: string;
}

interface NominatimResponse {
  address?: NominatimAddress;
}

function buildCompactAreaLabel(addr: NominatimAddress | undefined): string | null {
  if (!addr) return null;
  const area =
    addr.suburb || addr.neighbourhood || addr.city_district || addr.town;
  const city = addr.city || addr.county || addr.state_district;
  const state = addr.state;

  const parts = [area, city, state]
    .map((p) => p?.trim())
    .filter((p): p is string => Boolean(p));

  const deduped: string[] = [];
  for (const part of parts) {
    if (!deduped.some((existing) => existing.toLowerCase() === part.toLowerCase())) {
      deduped.push(part);
    }
  }

  return deduped.length > 0 ? deduped.slice(0, 3).join(", ") : null;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const lat = Number.parseFloat(searchParams.get("lat") ?? "");
  const lon = Number.parseFloat(searchParams.get("lon") ?? "");

  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -90 ||
    lat > 90 ||
    lon < -180 ||
    lon > 180
  ) {
    return NextResponse.json({ areaLabel: null }, { status: 400 });
  }

  try {
    const upstream = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
        lat.toFixed(6),
      )}&lon=${encodeURIComponent(lon.toFixed(6))}&zoom=14&addressdetails=1`,
      {
        headers: {
          "User-Agent": "FastCC-QR/1.0 (https://qrfast.cc)",
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(2000),
      },
    );

    if (!upstream.ok) {
      return NextResponse.json({ areaLabel: null });
    }

    const data = (await upstream.json()) as NominatimResponse;
    return NextResponse.json(
      { areaLabel: buildCompactAreaLabel(data.address) },
      {
        headers: {
          "Cache-Control": "public, max-age=3600",
        },
      },
    );
  } catch {
    return NextResponse.json({ areaLabel: null });
  }
}
