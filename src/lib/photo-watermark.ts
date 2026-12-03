const MAX_WATERMARK_WIDTH = 1440;
const JPEG_QUALITY = 0.82;
const GPS_TIMEOUT_MS = 4000;
const GEO_FETCH_TIMEOUT_MS = 2500;

export interface StampedPhotoOptions {
  assetTitle?: string;
  staffName?: string;
}

export interface StampedPhotoResult {
  stampedFile: File;
  rawHash: string | null;
}

interface GpsCoordinates {
  lat: number;
  lon: number;
}

interface DrawableSource {
  width: number;
  height: number;
  draw: (
    ctx: CanvasRenderingContext2D,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
  ) => void;
  cleanup: () => void;
}

/** Computes a SHA-256 hex digest of the raw captured image before any canvas edits. */
export async function computeRawFileSha256(
  file: File,
): Promise<string | null> {
  if (typeof crypto === "undefined" || !crypto.subtle) {
    return null;
  }
  try {
    const buffer = await file.arrayBuffer();
    const digest = await crypto.subtle.digest("SHA-256", buffer);
    const bytes = new Uint8Array(digest);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    return null;
  }
}

function formatLocalTimestampWithZone(date: Date): string {
  const formatted = date
    .toLocaleString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
      timeZoneName: "short",
    })
    .replace(/\b(am|pm)\b/gi, (match) => match.toUpperCase());
  return formatted;
}

function formatLatLon(coords: GpsCoordinates): string {
  const latDir = coords.lat >= 0 ? "N" : "S";
  const lonDir = coords.lon >= 0 ? "E" : "W";
  return `Lat ${Math.abs(coords.lat).toFixed(5)}° ${latDir}, Long ${Math.abs(coords.lon).toFixed(5)}° ${lonDir}`;
}

function getGpsCoordinates(): Promise<GpsCoordinates | null> {
  if (typeof navigator === "undefined" || !navigator.geolocation) {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (coords: GpsCoordinates | null) => {
      if (settled) return;
      settled = true;
      resolve(coords);
    };

    const guardTimer = setTimeout(() => {
      finish(null);
    }, GPS_TIMEOUT_MS + 250);

    try {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          clearTimeout(guardTimer);
          finish({
            lat: position.coords.latitude,
            lon: position.coords.longitude,
          });
        },
        () => {
          clearTimeout(guardTimer);
          finish(null);
        },
        {
          enableHighAccuracy: true,
          timeout: GPS_TIMEOUT_MS,
          maximumAge: 60_000,
        },
      );
    } catch {
      clearTimeout(guardTimer);
      finish(null);
    }
  });
}

async function loadImageSource(blob: Blob): Promise<DrawableSource> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(blob);
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, dx, dy, dw, dh) => ctx.drawImage(bitmap, dx, dy, dw, dh),
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fall through to HTMLImageElement loader.
    }
  }

  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      resolve({
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        draw: (ctx, dx, dy, dw, dh) => ctx.drawImage(img, dx, dy, dw, dh),
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Could not decode image file."));
    };
    img.src = objectUrl;
  });
}

async function fetchSameOriginMapTile(
  coords: GpsCoordinates,
): Promise<DrawableSource | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), GEO_FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(
        `/api/geo/map-tile?lat=${encodeURIComponent(coords.lat.toFixed(6))}&lon=${encodeURIComponent(coords.lon.toFixed(6))}&z=15`,
        { signal: controller.signal },
      );
      if (!res.ok) return null;
      const blob = await res.blob();
      return await loadImageSource(blob);
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return null;
  }
}

async function fetchReverseGeocodeArea(
  coords: GpsCoordinates,
): Promise<string | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), GEO_FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(
        `/api/geo/reverse?lat=${encodeURIComponent(coords.lat.toFixed(6))}&lon=${encodeURIComponent(coords.lon.toFixed(6))}`,
        { signal: controller.signal },
      );
      if (!res.ok) return null;
      const data = (await res.json()) as { areaLabel?: unknown };
      return typeof data.areaLabel === "string" && data.areaLabel.trim()
        ? data.areaLabel.trim()
        : null;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return null;
  }
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawVectorMiniMapFallback(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
): void {
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(x, y, size, size);

  ctx.strokeStyle = "rgba(148, 163, 184, 0.22)";
  ctx.lineWidth = 1;
  const step = Math.max(12, Math.round(size / 5));
  for (let gx = x + step; gx < x + size; gx += step) {
    ctx.beginPath();
    ctx.moveTo(gx, y);
    ctx.lineTo(gx, y + size);
    ctx.stroke();
  }
  for (let gy = y + step; gy < y + size; gy += step) {
    ctx.beginPath();
    ctx.moveTo(x, gy);
    ctx.lineTo(x + size, gy);
    ctx.stroke();
  }

  const cx = x + size / 2;
  const cy = y + size / 2;
  ctx.strokeStyle = "rgba(56, 189, 248, 0.28)";
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.24, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.4, 0, Math.PI * 2);
  ctx.stroke();
}

function drawGpsPin(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  pinRadius: number,
): void {
  ctx.save();
  ctx.fillStyle = "rgba(239, 68, 68, 0.28)";
  ctx.beginPath();
  ctx.arc(cx, cy, pinRadius * 1.7, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#ef4444";
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = Math.max(1.5, pinRadius * 0.25);
  ctx.beginPath();
  ctx.arc(cx, cy - pinRadius * 0.2, pinRadius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(cx, cy - pinRadius * 0.2, pinRadius * 0.36, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function truncateTextToWidth(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 3 && ctx.measureText(`${trimmed}...`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}...`;
}

function buildStampedFileName(originalName: string): string {
  const baseName = originalName.replace(/\.[^/.]+$/, "").trim() || "inspection";
  return `${baseName}-verified.jpg`;
}

/**
 * Computes the raw image SHA-256 hash before drawing, then bakes a
 * "GPS Map Camera" dark translucent geotagged card onto the bottom of the
 * compressed JPEG (max width 1440px, 0.82 quality).
 */
export async function stampInspectionPhoto(
  file: File,
  options?: StampedPhotoOptions,
): Promise<StampedPhotoResult> {
  const rawHashPromise = computeRawFileSha256(file);

  if (typeof document === "undefined") {
    return { stampedFile: file, rawHash: await rawHashPromise };
  }

  let mapTileSource: DrawableSource | null = null;
  let mainSource: DrawableSource | null = null;
  const canvas = document.createElement("canvas");

  try {
    const [rawHash, gps, source] = await Promise.all([
      rawHashPromise,
      getGpsCoordinates(),
      loadImageSource(file),
    ]);
    mainSource = source;

    let areaLabel: string | null = null;
    if (gps) {
      const [tileResult, areaResult] = await Promise.allSettled([
        fetchSameOriginMapTile(gps),
        fetchReverseGeocodeArea(gps),
      ]);
      if (tileResult.status === "fulfilled") {
        mapTileSource = tileResult.value;
      }
      if (areaResult.status === "fulfilled") {
        areaLabel = areaResult.value;
      }
    }

    const srcWidth = Math.max(1, source.width);
    const srcHeight = Math.max(1, source.height);
    const scale =
      srcWidth > MAX_WATERMARK_WIDTH ? MAX_WATERMARK_WIDTH / srcWidth : 1;
    const targetWidth = Math.round(srcWidth * scale);
    const targetHeight = Math.round(srcHeight * scale);

    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return { stampedFile: file, rawHash };
    }

    source.draw(ctx, 0, 0, targetWidth, targetHeight);

    const outerMargin = Math.max(10, Math.round(targetWidth * 0.018));
    const cardPad = Math.max(10, Math.round(targetWidth * 0.016));
    const mapSize = Math.max(
      76,
      Math.min(156, Math.round(targetWidth * 0.165)),
    );
    const cardHeight = mapSize + cardPad * 2;
    const cardWidth = targetWidth - outerMargin * 2;
    const cardX = outerMargin;
    const cardY = Math.max(outerMargin, targetHeight - cardHeight - outerMargin);

    // Dark translucent overlay card
    ctx.save();
    drawRoundedRectPath(ctx, cardX, cardY, cardWidth, cardHeight, 12);
    ctx.fillStyle = "rgba(0, 0, 0, 0.78)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    // Left Mini-Map Thumbnail
    const mapX = cardX + cardPad;
    const mapY = cardY + cardPad;
    ctx.save();
    drawRoundedRectPath(ctx, mapX, mapY, mapSize, mapSize, 8);
    ctx.clip();

    if (mapTileSource) {
      mapTileSource.draw(ctx, mapX, mapY, mapSize, mapSize);
    } else {
      drawVectorMiniMapFallback(ctx, mapX, mapY, mapSize);
    }

    drawGpsPin(
      ctx,
      mapX + mapSize / 2,
      mapY + mapSize * 0.44,
      Math.max(5, Math.round(mapSize * 0.075)),
    );

    // GEO VERIFIED / TIME VERIFIED pill
    const pillH = Math.max(16, Math.round(mapSize * 0.2));
    const pillFontSize = Math.max(8, Math.round(pillH * 0.56));
    ctx.fillStyle = gps ? "#16a34a" : "#334155";
    ctx.fillRect(mapX, mapY + mapSize - pillH, mapSize, pillH);
    ctx.fillStyle = "#ffffff";
    ctx.font = `700 ${pillFontSize}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(
      gps ? "GEO VERIFIED" : "TIME VERIFIED",
      mapX + mapSize / 2,
      mapY + mapSize - pillH / 2 + 0.5,
    );
    ctx.restore();

    // Right Metadata Block
    const textX = mapX + mapSize + cardPad;
    const maxTextWidth = Math.max(80, cardX + cardWidth - cardPad - textX);
    const titleFontSize = Math.max(12, Math.min(22, Math.round(mapSize * 0.16)));
    const bodyFontSize = Math.max(10, Math.min(18, Math.round(mapSize * 0.13)));
    const lineStep = Math.round((mapSize - titleFontSize) / 3.15);

    ctx.textAlign = "left";
    ctx.textBaseline = "top";

    const locationHeadline = gps
      ? areaLabel || "GPS Coordinates Verified"
      : "Location Unavailable (Time Stamped)";
    const coordsLine = gps ? formatLatLon(gps) : "GPS: Unavailable";
    const timeLine = formatLocalTimestampWithZone(new Date());
    const assetLabel = options?.assetTitle?.trim() || "FastCC QR Asset";
    const staffLabel = options?.staffName?.trim() || "Frontline Staff";
    const footerLine = `${assetLabel} • ${staffLabel}`;

    ctx.fillStyle = "#ffffff";
    ctx.font = `700 ${titleFontSize}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
    ctx.fillText(
      truncateTextToWidth(ctx, locationHeadline, maxTextWidth),
      textX,
      mapY + 2,
    );

    ctx.fillStyle = "#e2e8f0";
    ctx.font = `600 ${bodyFontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
    ctx.fillText(
      truncateTextToWidth(ctx, coordsLine, maxTextWidth),
      textX,
      mapY + 2 + lineStep,
    );

    ctx.fillStyle = "#cbd5e1";
    ctx.font = `500 ${bodyFontSize}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
    ctx.fillText(
      truncateTextToWidth(ctx, timeLine, maxTextWidth),
      textX,
      mapY + 2 + lineStep * 2,
    );

    ctx.fillStyle = "#94a3b8";
    ctx.font = `600 ${bodyFontSize}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
    ctx.fillText(
      truncateTextToWidth(ctx, footerLine, maxTextWidth),
      textX,
      mapY + 2 + lineStep * 3,
    );

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((result) => resolve(result), "image/jpeg", JPEG_QUALITY);
    });

    if (!blob) {
      return { stampedFile: file, rawHash };
    }

    return {
      stampedFile: new File([blob], buildStampedFileName(file.name), {
        type: "image/jpeg",
        lastModified: Date.now(),
      }),
      rawHash,
    };
  } catch {
    return { stampedFile: file, rawHash: await rawHashPromise };
  } finally {
    mainSource?.cleanup();
    mapTileSource?.cleanup();
    canvas.width = 0;
    canvas.height = 0;
  }
}
