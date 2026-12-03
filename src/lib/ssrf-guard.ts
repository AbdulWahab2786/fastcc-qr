import dns from "node:dns";
import net from "node:net";
import { getSiteBaseUrl } from "@/lib/site-url";

export interface SsrfValidationOptions {
  requireHttps?: boolean;
  dnsLookup?: (hostname: string) => Promise<{ address: string; family: number }[]>;
}

export interface SsrfValidationResult {
  ok: boolean;
  normalizedUrl?: string;
  hostname?: string;
  error?: string;
}

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata.google.internal",
  "metadata.goog",
  "host.docker.internal",
  "gateway.docker.internal",
  "kubernetes.default.svc",
]);

const BLOCKED_HOSTNAME_SUFFIXES = [
  ".localhost",
  ".local",
  ".internal",
  ".localdomain",
  ".home.arpa",
];

const BLOCKED_PORTS = new Set([
  21, 22, 23, 25, 53, 110, 111, 135, 139, 143, 445, 993, 995, 1433, 1521, 2049,
  2375, 2376, 3306, 3389, 5432, 5900, 6379, 9200, 11211, 27017,
]);

function getSelfLoopHostnames(): Set<string> {
  const hosts = new Set<string>(["qrfast.cc", "www.qrfast.cc", "fastcc-qr.vercel.app"]);
  try {
    const base = new URL(getSiteBaseUrl());
    if (base.hostname) {
      hosts.add(base.hostname.toLowerCase());
    }
  } catch {
    // Ignore invalid env site URL
  }
  return hosts;
}

function stripIpv6ZoneAndBrackets(raw: string): string {
  let clean = raw.trim().toLowerCase();
  if (clean.startsWith("[") && clean.endsWith("]")) {
    clean = clean.slice(1, -1);
  }
  const zoneIdx = clean.indexOf("%");
  if (zoneIdx !== -1) {
    clean = clean.slice(0, zoneIdx);
  }
  return clean;
}

function parseIpv4ToUint32(ip: string): number | null {
  if (!net.isIPv4(ip)) return null;
  const parts = ip.split(".").map((n) => Number.parseInt(n, 10));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return null;
  }
  return (
    ((parts[0] << 24) >>> 0) +
    ((parts[1] << 16) >>> 0) +
    ((parts[2] << 8) >>> 0) +
    (parts[3] >>> 0)
  );
}

function isBlockedIpv4Uint32(ipNum: number): boolean {
  const b0 = (ipNum >>> 24) & 0xff;
  const b1 = (ipNum >>> 16) & 0xff;
  const b2 = (ipNum >>> 8) & 0xff;

  if (b0 === 0) return true; // 0.0.0.0/8 (this network)
  if (b0 === 10) return true; // 10.0.0.0/8 (RFC1918)
  if (b0 === 100 && b1 >= 64 && b1 <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (b0 === 127) return true; // 127.0.0.0/8 (loopback)
  if (b0 === 169 && b1 === 254) return true; // 169.254.0.0/16 (link-local / cloud metadata)
  if (b0 === 172 && b1 >= 16 && b1 <= 31) return true; // 172.16.0.0/12 (RFC1918)
  if (b0 === 192 && b1 === 0 && b2 === 0) return true; // 192.0.0.0/24
  if (b0 === 192 && b1 === 0 && b2 === 2) return true; // 192.0.2.0/24 (TEST-NET-1)
  if (b0 === 192 && b1 === 168) return true; // 192.168.0.0/16 (RFC1918)
  if (b0 === 198 && (b1 === 18 || b1 === 19)) return true; // 198.18.0.0/15
  if (b0 === 198 && b1 === 51 && b2 === 100) return true; // 198.51.100.0/24 (TEST-NET-2)
  if (b0 === 203 && b1 === 0 && b2 === 113) return true; // 203.0.113.0/24 (TEST-NET-3)
  if (b0 >= 224) return true; // 224.0.0.0/4 multicast + 240.0.0.0/4 reserved/broadcast

  return false;
}

function expandIpv6ToHextets(ip: string): number[] | null {
  const clean = stripIpv6ZoneAndBrackets(ip);
  if (!net.isIPv6(clean)) return null;

  const doubleColonParts = clean.split("::");
  if (doubleColonParts.length > 2) return null;

  const parseSegment = (segment: string): number[] | null => {
    if (!segment) return [];
    const tokens = segment.split(":");
    const out: number[] = [];
    for (let i = 0; i < tokens.length; i += 1) {
      const tok = tokens[i];
      if (tok.includes(".")) {
        if (i !== tokens.length - 1) return null;
        const ipv4 = parseIpv4ToUint32(tok);
        if (ipv4 === null) return null;
        out.push((ipv4 >>> 16) & 0xffff, ipv4 & 0xffff);
      } else {
        if (!/^[0-9a-f]{1,4}$/i.test(tok)) return null;
        out.push(Number.parseInt(tok, 16));
      }
    }
    return out;
  };

  const head = parseSegment(doubleColonParts[0] ?? "");
  if (!head) return null;

  if (doubleColonParts.length === 1) {
    return head.length === 8 ? head : null;
  }

  const tail = parseSegment(doubleColonParts[1] ?? "");
  if (!tail) return null;

  const missing = 8 - (head.length + tail.length);
  if (missing < 1) return null;

  return [...head, ...new Array<number>(missing).fill(0), ...tail];
}

/**
 * Returns true if an IPv4 or IPv6 address belongs to loopback, private, link-local,
 * metadata, CGNAT, multicast, ULA, NAT64, or IPv4-mapped reserved ranges.
 */
export function isBlockedIp(rawIp: string): boolean {
  const clean = stripIpv6ZoneAndBrackets(rawIp);
  if (!clean) return true;

  const ipv4Num = parseIpv4ToUint32(clean);
  if (ipv4Num !== null) {
    return isBlockedIpv4Uint32(ipv4Num);
  }

  const hextets = expandIpv6ToHextets(clean);
  if (!hextets) return true;

  const isAllZeroPrefix6 = hextets.slice(0, 6).every((h) => h === 0);
  const isAllZeroPrefix5 = hextets.slice(0, 5).every((h) => h === 0);

  // ::/128 (unspecified) and ::1/128 (loopback)
  if (isAllZeroPrefix6 && hextets[6] === 0 && (hextets[7] === 0 || hextets[7] === 1)) {
    return true;
  }

  // IPv4-mapped IPv6 ::ffff:0:0/96 and deprecated IPv4-compatible ::/96
  if (
    (isAllZeroPrefix5 && hextets[5] === 0xffff) ||
    (isAllZeroPrefix6 && (hextets[6] !== 0 || hextets[7] > 1))
  ) {
    const mappedIpv4 = ((hextets[6] << 16) >>> 0) + (hextets[7] >>> 0);
    return isBlockedIpv4Uint32(mappedIpv4);
  }

  // NAT64 64:ff9b::/96 -> inspect embedded IPv4
  if (
    hextets[0] === 0x0064 &&
    hextets[1] === 0xff9b &&
    hextets[2] === 0 &&
    hextets[3] === 0 &&
    hextets[4] === 0 &&
    hextets[5] === 0
  ) {
    const embeddedIpv4 = ((hextets[6] << 16) >>> 0) + (hextets[7] >>> 0);
    return isBlockedIpv4Uint32(embeddedIpv4);
  }

  // fc00::/7 (Unique Local Addresses: fc00..fdff)
  if ((hextets[0] & 0xfe00) === 0xfc00) return true;

  // fe80::/10 (Link-Local)
  if ((hextets[0] & 0xffc0) === 0xfe80) return true;

  // fec0::/10 (Deprecated Site-Local)
  if ((hextets[0] & 0xffc0) === 0xfec0) return true;

  // ff00::/8 (Multicast)
  if ((hextets[0] & 0xff00) === 0xff00) return true;

  // 100::/64 (Discard-Only)
  if (
    hextets[0] === 0x0100 &&
    hextets[1] === 0 &&
    hextets[2] === 0 &&
    hextets[3] === 0
  ) {
    return true;
  }

  // 2001:db8::/32 (Documentation)
  if (hextets[0] === 0x2001 && hextets[1] === 0x0db8) return true;

  return false;
}

/** Validates webhook URL syntax, scheme, port, hostname, self-loops, and literal IPs. */
export function validateWebhookUrlStructure(
  rawUrl: string,
  options?: Pick<SsrfValidationOptions, "requireHttps">,
): SsrfValidationResult {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) {
    return { ok: false, error: "Webhook URL must be between 1 and 2048 characters." };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: "Invalid webhook URL format." };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, error: "Webhook URLs must not contain embedded credentials." };
  }

  const requireHttps = options?.requireHttps ?? process.env.NODE_ENV === "production";
  if (requireHttps) {
    if (parsed.protocol !== "https:") {
      return { ok: false, error: "Webhook URLs must use HTTPS in production." };
    }
  } else if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { ok: false, error: "Webhook URL must use HTTP or HTTPS." };
  }

  if (parsed.port) {
    const portNum = Number.parseInt(parsed.port, 10);
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
      return { ok: false, error: "Invalid port in webhook URL." };
    }
    if (BLOCKED_PORTS.has(portNum)) {
      return { ok: false, error: `Port ${portNum} is blocked by SSRF policy.` };
    }
  }

  const hostname = stripIpv6ZoneAndBrackets(parsed.hostname).replace(/\.+$/, "");
  if (!hostname) {
    return { ok: false, error: "Webhook URL is missing a valid hostname." };
  }

  if (
    BLOCKED_HOSTNAMES.has(hostname) ||
    BLOCKED_HOSTNAME_SUFFIXES.some((suffix) => hostname.endsWith(suffix))
  ) {
    return {
      ok: false,
      error: "Webhook URLs pointing to localhost or internal hosts are blocked.",
    };
  }

  const selfHosts = getSelfLoopHostnames();
  for (const selfHost of selfHosts) {
    if (hostname === selfHost || hostname.endsWith(`.${selfHost}`)) {
      return {
        ok: false,
        error: "Self-referential webhook URLs targeting FastCC QR are blocked.",
      };
    }
  }

  if (net.isIP(hostname) !== 0 && isBlockedIp(hostname)) {
    return {
      ok: false,
      error: "Webhook URLs targeting private, loopback, or reserved IP ranges are blocked.",
    };
  }

  return {
    ok: true,
    normalizedUrl: parsed.toString(),
    hostname,
  };
}

async function defaultDnsLookup(
  hostname: string,
): Promise<{ address: string; family: number }[]> {
  return dns.promises.lookup(hostname, { all: true, verbatim: true });
}

/**
 * Full pre-flight SSRF check: validates URL structure AND resolves DNS records
 * to reject any hostname that resolves to private/loopback/reserved IPs.
 */
export async function assertSafeWebhookUrl(
  rawUrl: string,
  options?: SsrfValidationOptions,
): Promise<SsrfValidationResult> {
  const structural = validateWebhookUrlStructure(rawUrl, options);
  if (!structural.ok || !structural.hostname) {
    return structural;
  }

  if (net.isIP(structural.hostname) !== 0) {
    return structural;
  }

  const lookupFn = options?.dnsLookup ?? defaultDnsLookup;
  try {
    const records = await lookupFn(structural.hostname);
    if (!records || records.length === 0) {
      return { ok: false, error: "Webhook hostname could not be resolved." };
    }

    for (const record of records) {
      if (isBlockedIp(record.address)) {
        return {
          ok: false,
          error: "Webhook hostname resolved to a blocked private or reserved IP address.",
        };
      }
    }

    return structural;
  } catch {
    return {
      ok: false,
      error: "DNS resolution failed for webhook hostname.",
    };
  }
}

/**
 * Node.js `http/https.request` custom `lookup` function that validates every
 * resolved IP at socket dial time, mitigating DNS-rebinding (ToCToU) attacks.
 */
export function createSsrfSafeLookup(
  dnsLookupFn?: (hostname: string) => Promise<{ address: string; family: number }[]>,
): net.LookupFunction {
  return (hostname, options, callback) => {
    const cleanHost = stripIpv6ZoneAndBrackets(hostname).replace(/\.+$/, "");
    if (net.isIP(cleanHost) !== 0) {
      if (isBlockedIp(cleanHost)) {
        callback(new Error("SSRF policy blocked reserved IP target"), "", 4);
        return;
      }
      const family = net.isIPv6(cleanHost) ? 6 : 4;
      if (options.all) {
        callback(null, [{ address: cleanHost, family }] as unknown as string, family);
      } else {
        callback(null, cleanHost, family);
      }
      return;
    }

    const resolve = dnsLookupFn ?? defaultDnsLookup;
    resolve(cleanHost)
      .then((records) => {
        if (!records || records.length === 0) {
          callback(new Error("DNS lookup returned no addresses"), "", 4);
          return;
        }
        const safeRecords = records.filter((rec) => !isBlockedIp(rec.address));
        if (safeRecords.length !== records.length || safeRecords.length === 0) {
          callback(
            new Error("SSRF policy blocked private or reserved DNS resolution"),
            "",
            4,
          );
          return;
        }
        if (options.all) {
          callback(null, safeRecords as unknown as string, safeRecords[0].family);
        } else {
          const preferred =
            options.family === 4 || options.family === 6
              ? (safeRecords.find((r) => r.family === options.family) ?? safeRecords[0])
              : safeRecords[0];
          callback(null, preferred.address, preferred.family);
        }
      })
      .catch((err: unknown) => {
        callback(
          err instanceof Error ? err : new Error("DNS lookup failed"),
          "",
          4,
        );
      });
  };
}
