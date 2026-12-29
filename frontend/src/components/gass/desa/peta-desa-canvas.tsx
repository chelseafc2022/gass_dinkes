"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

export interface DesaMapStat {
  desaId: string;
  kodeDesa: string;
  namaDesa: string;
  isKelurahan: boolean;
  kecamatanId: string;
  namaKecamatan: string;
  faskesId: string | null;
  namaFaskes: string | null;
  target: number;
  realisasi: number;
  persen: number | null;
  status: "HIJAU" | "KUNING" | "MERAH" | "BELUM";
  bulanan: number[];
}

export type BasemapType = "satellite" | "osm" | "topo";

const BASEMAPS: Record<
  BasemapType,
  { url: string; attribution: string; labelUrl?: string }
> = {
  satellite: {
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    labelUrl:
      "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
    attribution: "Tiles &copy; Esri",
  },
  osm: {
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: "&copy; OpenStreetMap contributors",
  },
  topo: {
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}",
    attribution: "Tiles &copy; Esri",
  },
};

// Soft harmonic colors per kecamatan so the map looks vibrant even before data entry
const KEC_PALETTE = [
  "#0284C7",
  "#0D9488",
  "#2563EB",
  "#059669",
  "#0891B2",
  "#4F46E5",
  "#10B981",
  "#0EA5E9",
  "#14B8A6",
  "#3B82F6",
];

function kecColor(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) {
    h = (h * 31 + name.charCodeAt(i)) >>> 0;
  }
  return KEC_PALETTE[h % KEC_PALETTE.length];
}

const STATUS_FILL: Record<Exclude<DesaMapStat["status"], "BELUM">, string> = {
  HIJAU: "#16A34A",
  KUNING: "#F59E0B",
  MERAH: "#DC2626",
};

export interface PuskesmasMarker {
  nama: string;
  lat: number;
  lng: number;
  kecamatan: string | null;
}

interface PetaDesaCanvasProps {
  geojson: any;
  statsByKode: Map<string, DesaMapStat>;
  allowedKodes: Set<string>;
  selectedKode: string | null;
  basemap: BasemapType;
  searchQuery: string;
  onSelectDesa: (stat: DesaMapStat | null, props: any) => void;
  fitTrigger: number;
  puskesmasMarkers?: PuskesmasMarker[];
  selectedFaskesName?: string | null;
}

export function PetaDesaCanvas({
  geojson,
  statsByKode,
  allowedKodes,
  selectedKode,
  basemap,
  searchQuery,
  onSelectDesa,
  fitTrigger,
  puskesmasMarkers = [],
  selectedFaskesName = null,
}: PetaDesaCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileRef = useRef<L.TileLayer | null>(null);
  const labelRef = useRef<L.TileLayer | null>(null);
  const layerRef = useRef<L.GeoJSON | null>(null);
  const markerLayerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [-4.33, 122.33],
      zoom: 10,
      zoomControl: false,
    });
    L.control.zoom({ position: "topright" }).addTo(map);
    const bm = BASEMAPS[basemap];
    tileRef.current = L.tileLayer(bm.url, {
      attribution: bm.attribution,
      maxZoom: 18,
    }).addTo(map);
    if (bm.labelUrl) {
      labelRef.current = L.tileLayer(bm.labelUrl, {
        maxZoom: 18,
        pane: "overlayPane",
      }).addTo(map);
    }
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      tileRef.current = null;
      labelRef.current = null;
      layerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileRef.current) map.removeLayer(tileRef.current);
    if (labelRef.current) {
      map.removeLayer(labelRef.current);
      labelRef.current = null;
    }
    const bm = BASEMAPS[basemap];
    tileRef.current = L.tileLayer(bm.url, {
      attribution: bm.attribution,
      maxZoom: 18,
    }).addTo(map);
    tileRef.current.bringToBack();
    if (bm.labelUrl) {
      labelRef.current = L.tileLayer(bm.labelUrl, {
        maxZoom: 18,
      }).addTo(map);
    }
  }, [basemap]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !geojson) return;

    if (layerRef.current) {
      map.removeLayer(layerRef.current);
      layerRef.current = null;
    }

    const q = searchQuery.trim().toLowerCase();
    const filteredFeatures = geojson.features.filter((f: any) => {
      const kode = String(f.properties?.kodeDesa || "");
      return allowedKodes.size === 0 || allowedKodes.has(kode);
    });

    const filteredGeo = {
      type: "FeatureCollection",
      features: filteredFeatures,
    };

    const isSat = basemap === "satellite";

    const layer = L.geoJSON(filteredGeo as any, {
      style: (feature: any) => {
        const kode = String(feature?.properties?.kodeDesa || "");
        const nama = String(feature?.properties?.namaDesa || "").toLowerCase();
        const kec = String(feature?.properties?.namaKecamatan || "");
        const st = statsByKode.get(kode);
        const hasData = st && st.realisasi > 0;
        const fillColor = hasData
          ? STATUS_FILL[st.status === "BELUM" ? "HIJAU" : st.status]
          : kecColor(kec);
        const isSelected = selectedKode === kode;
        const isMatch = q.length > 0 && nama.includes(q);
        return {
          color: isSelected
            ? "#EA580C"
            : isMatch
              ? "#F97316"
              : isSat
                ? "#FDE047"
                : "#FFFFFF",
          weight: isSelected ? 3.2 : isMatch ? 2.6 : isSat ? 1.15 : 1.0,
          opacity: isSelected || isMatch ? 1 : isSat ? 0.9 : 0.85,
          fillColor,
          fillOpacity: isSelected
            ? 0.72
            : q.length > 0 && !isMatch
              ? 0.1
              : hasData
                ? 0.65
                : isSat
                  ? 0.24
                  : 0.32,
        };
      },
      onEachFeature: (feature: any, lyr: L.Layer) => {
        const pr = feature?.properties || {};
        const kode = String(pr.kodeDesa || "");
        const st = statsByKode.get(kode);
        const real = st ? st.realisasi.toLocaleString("id-ID") : "0";
        const hasData = !!st && st.realisasi > 0;
        const statusLabel =
          !hasData
            ? "Belum Input"
            : st.status === "HIJAU"
              ? "Baik"
              : st.status === "KUNING"
                ? "Sedang"
                : "Kurang";
        const statusColor =
          !hasData
            ? "#64748B"
            : st.status === "HIJAU"
              ? "#15803D"
              : st.status === "KUNING"
                ? "#B45309"
                : "#B91C1C";
        const statusBg =
          !hasData
            ? "#F1F5F9"
            : st.status === "HIJAU"
              ? "#DCFCE7"
              : st.status === "KUNING"
                ? "#FEF3C7"
                : "#FEE2E2";

        lyr.bindTooltip(
          `<div style="font-family:system-ui,-apple-system,sans-serif;font-size:12px;line-height:1.4;min-width:165px;padding:2px 0">
            <div style="font-weight:700;color:#0F2942;font-size:12.5px">${pr.namaDesa || "-"}</div>
            <div style="color:#475569;font-size:11px;margin-bottom:4px">Kec. ${pr.namaKecamatan || "-"}${st?.namaFaskes ? ` · ${st.namaFaskes.replace(/^UPTD PUSKESMAS /i, "PKM ")}` : ""}</div>
            <div style="display:flex;justify-content:space-between;align-items:center;border-top:1px solid #E2E8F0;padding-top:4px;gap:10px">
              <span style="color:#334155">Realisasi: <strong style="color:#0B4EA2">${real}</strong></span>
              <span style="font-size:10px;font-weight:700;color:${statusColor};background:${statusBg};padding:1px 6px;border-radius:99px">${statusLabel}</span>
            </div>
          </div>`,
          { sticky: true, direction: "top", opacity: 0.98 },
        );

        lyr.on({
          mouseover: (e: any) => {
            const target = e.target;
            target.setStyle({ weight: 2.8, fillOpacity: 0.72, color: "#EA580C" });
            if (!L.Browser.ie && !L.Browser.opera && !L.Browser.edge) {
              target.bringToFront();
            }
          },
          mouseout: (e: any) => {
            layer.resetStyle(e.target);
          },
          click: () => {
            onSelectDesa(st || null, pr);
          },
        });
      },
    }).addTo(map);

    layerRef.current = layer;

    if (filteredFeatures.length > 0 && fitTrigger >= 0) {
      const bounds = layer.getBounds();
      if (bounds.isValid()) {
        map.fitBounds(bounds, { padding: [20, 20], maxZoom: 13 });
      }
    }
  }, [
    geojson,
    statsByKode,
    allowedKodes,
    selectedKode,
    basemap,
    searchQuery,
    onSelectDesa,
    fitTrigger,
  ]);

  // Render Puskesmas GPS markers (+ badge)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (markerLayerRef.current) {
      map.removeLayer(markerLayerRef.current);
      markerLayerRef.current = null;
    }
    if (!puskesmasMarkers.length) return;

    const norm = (s: string) =>
      s
        .toUpperCase()
        .replace(/BLUD|UPTD|PUSKESMAS/g, "")
        .replace(/[^A-Z0-9]+/g, " ")
        .trim();
    const filterKey = selectedFaskesName ? norm(selectedFaskesName) : "";

    const grp = L.layerGroup();
    for (const m of puskesmasMarkers) {
      const mKey = norm(m.nama);
      if (filterKey && mKey !== filterKey) continue;
      const icon = L.divIcon({
        className: "",
        html: `<div style="width:26px;height:26px;border-radius:999px;background:#0B4EA2;border:2.5px solid #FFFFFF;box-shadow:0 3px 10px rgba(0,0,0,0.4);display:flex;align-items:center;justify-content:center;color:#FFFFFF;font-weight:900;font-size:16px;line-height:1">+</div>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13],
      });
      const marker = L.marker([m.lat, m.lng], { icon });
      marker.bindTooltip(
        `<div style="font-family:system-ui,sans-serif;font-size:12px"><strong>${m.nama}</strong><br/><span style="color:#64748B;font-size:10px">${m.lat.toFixed(5)}, ${m.lng.toFixed(5)}</span></div>`,
        { direction: "top", offset: [0, -10] },
      );
      marker.addTo(grp);
    }
    grp.addTo(map);
    markerLayerRef.current = grp;
  }, [puskesmasMarkers, selectedFaskesName]);

  // Render Puskesmas GPS markers (+ badge)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (markerLayerRef.current) {
      map.removeLayer(markerLayerRef.current);
      markerLayerRef.current = null;
    }
    if (!puskesmasMarkers.length) return;

    const norm = (s: string) =>
      s
        .toUpperCase()
        .replace(/BLUD|UPTD|PUSKESMAS/g, "")
        .replace(/[^A-Z0-9]+/g, " ")
        .trim();
    const filterKey = selectedFaskesName ? norm(selectedFaskesName) : "";

    const grp = L.layerGroup();
    for (const m of puskesmasMarkers) {
      const mKey = norm(m.nama);
      if (filterKey && mKey !== filterKey) continue;
      const icon = L.divIcon({
        className: "",
        html: `<div style="width:26px;height:26px;border-radius:999px;background:#0B4EA2;border:2.5px solid #FFFFFF;box-shadow:0 3px 10px rgba(0,0,0,0.4);display:flex;align-items:center;justify-content:center;color:#FFFFFF;font-weight:900;font-size:16px;line-height:1">+</div>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13],
      });
      const marker = L.marker([m.lat, m.lng], { icon });
      marker.bindTooltip(
        `<div style="font-family:system-ui,sans-serif;font-size:12px"><strong>${m.nama}</strong><br/><span style="color:#64748B;font-size:10px">${m.lat.toFixed(5)}, ${m.lng.toFixed(5)}</span></div>`,
        { direction: "top", offset: [0, -10] },
      );
      marker.addTo(grp);
    }
    grp.addTo(map);
    markerLayerRef.current = grp;
  }, [puskesmasMarkers, selectedFaskesName]);

  return (
    <div
      ref={containerRef}
      className="w-full h-full min-h-[520px] rounded-xl overflow-hidden z-0"
    />
  );
}
