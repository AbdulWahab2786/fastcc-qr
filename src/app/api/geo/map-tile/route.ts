import { NextResponse } from "next/server";

function latLonToTile(lat: number, lon: number, zoom: number): {
  x: number;
  y: number;
} {
  const n = 2 ** zoom;
  const x = Math.floor(((lon + 180) / 360) * n);
  const latRad = (lat * Math.PI) / 180;
  const y = Math.floor(
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) *
      n,
  );
  return {
    x: Math.max(0, Math.min(n - 1, x)),
    y: Math.max(0, Math.min(n - 1, y)),
  };
}

/**
 * Same-origin OSM map tile proxy to prevent <canvas> CORS tainting
 * when baking the "GPS Map Camera" mini-map thumbnail onto inspection photos.
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const lat = Number.parseFloat(searchParams.get("lat") ?? "");
  const lon = Number.parseFloat(searchParams.get("lon") ?? "");
  const rawZoom = Number.parseInt(searchParams.get("z") ?? "15", 10);

  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    lat < -85.0511 ||
    lat > 85.0511 ||
    lon < -180 ||
    lon > 180
  ) {
    return NextResponse.json(
      { error: "Invalid coordinates." },
      { status: 400 },
    );
  }

  const zoom = Number.isFinite(rawZoom)
    ? Math.max(12, Math.min(17, rawZoom))
    : 15;
  const { x, y } = latLonToTile(lat, lon, zoom);

  try {
    const upstream = await fetch(
      `https://tile.openstreetmap.org/${zoom}/${x}/${y}.png`,
      {
        headers: {
          "User-Agent": "FastCC-QR/1.0 (https://qrfast.cc)",
        },
        signal: AbortSignal.timeout(2500),
      },
    );

    if (!upstream.ok) {
      return NextResponse.json(
        { error: "Map tile unavailable." },
        { status: 502 },
      );
    }

    const buffer = await upstream.arrayBuffer();
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "public, max-age=86400, s-maxage=86400",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Map tile request timed out." },
      { status: 504 },
    );
  }
}
