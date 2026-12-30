import type { Feature } from "geojson";

type AdminFeature = { id: string; cc?: string; zh: string; r: number[][] };
type AdminData = { a1: AdminFeature[] };
let pending: Promise<AdminData | null> | null = null;

/** Load the same public Natural Earth extract used by the Edge Function. */
export function loadAdminGeo(): Promise<AdminData | null> {
  if (pending) return pending;
  pending = (async () => {
    try {
      const base = import.meta.env?.BASE_URL ?? "/";
      const response = await fetch(`${base}data/admin.json.gz`, { cache: "force-cache" });
      if (!response.ok) return null;
      const bytes = new Uint8Array(await response.arrayBuffer());
      let text: string;
      if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
        if (typeof DecompressionStream === "undefined") return null;
        const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
        text = await new Response(stream).text();
      } else text = new TextDecoder().decode(bytes);
      const raw = JSON.parse(text) as AdminData;
      return Array.isArray(raw.a1) ? raw : null;
    } catch {
      return null;
    }
  })();
  return pending;
}

/** Convert the compact [lon, lat, ...] rings to the overlay GeoJSON shape. */
export function adminFeatures(admin: AdminData, cc: string, province = ""): Feature[] {
  return admin.a1.filter((f) => f.cc === cc && (!province || f.zh.startsWith(province))).flatMap((f) =>
    f.r.map((ring) => {
      const points: [number, number][] = [];
      for (let i = 0; i + 1 < ring.length; i += 2) points.push([ring[i] / 1000, ring[i + 1] / 1000]);
      return {
        type: "Feature" as const,
        properties: { name: f.zh },
        geometry: { type: "Polygon" as const, coordinates: [points] },
      };
    }),
  );
}
