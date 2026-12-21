"use client";

import { useEffect, useRef } from "react";
import * as maplibregl from "maplibre-gl";
// @ts-expect-error Vite ?worker&url asset import
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  THUMB_MIN_ZOOM,
  mapZoomMode,
  toClusterGeoJson,
  type MapCityJump,
  type MapClusterPoint,
  type MapPhotoPoint,
} from "./map-data";
import { localeHref, t, type Locale } from "@/lib/i18n";

maplibregl.setWorkerUrl(workerUrl);

const MAP_STYLE = "https://tiles.openfreemap.org/styles/liberty";
const DEFAULT_CENTER: [number, number] = [114.13, 22.36];
const DEFAULT_ZOOM = 10.2;

export default function PhotoMap({
  clusters,
  cities,
  locale = "zh-Hant",
}: {
  clusters: MapClusterPoint[];
  cities: MapCityJump[];
  locale?: Locale;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);

  const jumpToCity = (city: MapCityJump) => {
    const map = mapRef.current;
    if (!map) return;
    const isSingle =
      city.bounds[0][0] === city.bounds[1][0] && city.bounds[0][1] === city.bounds[1][1];
    if (isSingle) {
      map.flyTo({ center: city.center, zoom: 13.5, duration: 500 });
    } else {
      map.fitBounds(city.bounds, { padding: 64, maxZoom: 13.5, duration: 500 });
    }
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const map = new maplibregl.Map({
      container,
      style: MAP_STYLE,
      hash: true,
      center: DEFAULT_CENTER,
      zoom: DEFAULT_ZOOM,
    });
    mapRef.current = map;

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");

    const markers = new Map<string, maplibregl.Marker>();
    let requestController: AbortController | null = null;
    let requestNumber = 0;

    const clearMarkers = () => {
      for (const m of markers.values()) m.remove();
      markers.clear();
    };

    const syncThumbnails = async () => {
      if (mapZoomMode(map.getZoom()) !== "thumbnails") {
        requestController?.abort();
        requestController = null;
        requestNumber++;
        clearMarkers();
        return;
      }
      const b = map.getBounds();
      requestController?.abort();
      requestController = new AbortController();
      const currentRequest = ++requestNumber;
      const params = new URLSearchParams({
        mode: "photos",
        west: String(b.getWest()),
        south: String(b.getSouth()),
        east: String(b.getEast()),
        north: String(b.getNorth()),
        limit: "80",
      });
      const response = await fetch(`/api/map?${params}`, {
        headers: { "x-typescene-lang": locale },
        signal: requestController.signal,
      }).catch(() => null);
      if (!response?.ok || currentRequest !== requestNumber) return;
      const payload = await response.json().catch(() => null) as { photos?: MapPhotoPoint[] } | null;
      if (!payload?.photos || currentRequest !== requestNumber) return;
      const visible = payload.photos;
      const keep = new Set(visible.map((p) => p.id));

      for (const [id, marker] of markers) {
        if (!keep.has(id)) {
          marker.remove();
          markers.delete(id);
        }
      }

      for (const p of visible) {
        if (markers.has(p.id)) continue;
        const link = document.createElement("a");
        link.className = "map-thumb";
        link.href = localeHref(`/photos/${encodeURIComponent(p.id)}`, locale);
        link.title = p.city ?? t(locale, "map.viewPhoto");

        const img = document.createElement("img");
        img.src = p.thumb;
        img.alt = p.city ? t(locale, "map.photoAlt", { city: p.city }) : t(locale, "map.photoAltFallback");
        img.loading = "lazy";
        img.decoding = "async";
        link.appendChild(img);

        const marker = new maplibregl.Marker({ element: link, anchor: "center" })
          .setLngLat([p.lng, p.lat])
          .addTo(map);
        markers.set(p.id, marker);
      }
    };

    map.on("style.load", () => {
      const geojson = toClusterGeoJson(clusters);

      map.addSource("photos-heat", {
        type: "geojson",
        data: geojson,
      });

      map.addLayer({
        id: "photo-heatmap",
        type: "heatmap",
        source: "photos-heat",
        maxzoom: THUMB_MIN_ZOOM + 1,
        paint: {
          "heatmap-weight": [
            "interpolate",
            ["linear"],
            ["get", "count"],
            1, 0.25,
            10, 0.8,
            100, 1.5,
          ],
          "heatmap-intensity": ["interpolate", ["linear"], ["zoom"], 0, 2, THUMB_MIN_ZOOM, 3.5],
          "heatmap-radius": ["interpolate", ["linear"], ["zoom"], 0, 20, THUMB_MIN_ZOOM, 32],
          "heatmap-opacity": [
            "interpolate",
            ["linear"],
            ["zoom"],
            THUMB_MIN_ZOOM - 1,
            0.85,
            THUMB_MIN_ZOOM + 0.5,
            0,
          ],
          "heatmap-color": [
            "interpolate",
            ["linear"],
            ["heatmap-density"],
            0, "rgba(0,0,0,0)",
            0.2, "rgba(56, 189, 248, 0.55)",
            0.45, "rgba(250, 204, 21, 0.78)",
            0.7, "rgba(249, 115, 22, 0.9)",
            1, "rgba(239, 68, 68, 0.95)",
          ],
        },
      });

      map.on("click", (e) => {
        if (mapZoomMode(map.getZoom()) !== "heatmap") return;
        map.easeTo({
          center: e.lngLat,
          zoom: Math.min(map.getZoom() + 3, THUMB_MIN_ZOOM),
        });
      });

      syncThumbnails();
    });

    map.on("moveend", syncThumbnails);

    return () => {
      clearMarkers();
      requestController?.abort();
      requestNumber++;
      mapRef.current = null;
      map.remove();
    };
  }, [clusters, locale]);

  return (
    <>
      {cities.length > 0 && (
        <div className="map-city-bar" role="toolbar" aria-label={t(locale, "map.jumpCities")}>
          {cities.map((c) => (
            <button key={c.city} type="button" className="map-city-btn" onClick={() => jumpToCity(c)}>
              {c.city}
              <span>{c.count}</span>
            </button>
          ))}
        </div>
      )}
      <div ref={containerRef} className="world-map-canvas" aria-label={t(locale, "map.canvas")} />
    </>
  );
}
