// utils/mapRouting.js
// Smart road routing helper with high-resolution step paths,
// gated-road detour detection, and deterministic polyline keys.

function haversineKm(a, b) {
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}

function extractDetailedPath(route) {
  const pts = [];
  const legs = route?.legs || [];
  for (const leg of legs) {
    const steps = leg.steps || [];
    for (const step of steps) {
      const stepPath = step.path || [];
      for (const p of stepPath) {
        const lat = typeof p.lat === "function" ? p.lat() : Number(p.lat);
        const lng = typeof p.lng === "function" ? p.lng() : Number(p.lng);
        const last = pts[pts.length - 1];
        if (!last || last.lat !== lat || last.lng !== lng) {
          pts.push({ lat, lng });
        }
      }
    }
  }
  if (pts.length >= 2) return pts;

  const overview = route?.overview_path || [];
  return overview.map((p) => ({
    lat: typeof p.lat === "function" ? p.lat() : Number(p.lat),
    lng: typeof p.lng === "function" ? p.lng() : Number(p.lng)
  }));
}

function requestRoute(service, origin, destination, travelMode) {
  return new Promise((resolve) => {
    service.route({ origin, destination, travelMode }, (result, status) => {
      if (status === "OK" && result?.routes?.[0]) {
        const route = result.routes[0];
        const meters = route.legs?.reduce((acc, l) => acc + (l.distance?.value || 0), 0) || 0;
        resolve({
          ok: true,
          km: meters / 1000,
          points: extractDetailedPath(route)
        });
      } else {
        resolve({ ok: false, km: Infinity, points: [] });
      }
    });
  });
}

/**
 * Fetches an accurate, road-hugging route between `origin` and `destination`.
 * Avoids unrealistic gated-campus or U-turn highway detours by falling back
 * to pedestrian/two-wheeler street paths when driving detours > 2.3x straight line.
 */
export async function fetchSmartRoute(origin, destination) {
  if (!origin?.lat || !origin?.lng || !destination?.lat || !destination?.lng) {
    return [];
  }

  if (!window.google?.maps?.DirectionsService) {
    return [origin, destination];
  }

  const service = new window.google.maps.DirectionsService();
  const straightKm = haversineKm(origin, destination);

  const driving = await requestRoute(
    service,
    origin,
    destination,
    window.google.maps.TravelMode.DRIVING
  );

  // Use driving route if reasonable (not an absurd gated-road U-turn loop)
  const maxReasonableKm = Math.max(straightKm * 2.3, straightKm + 2.0);
  if (driving.ok && driving.points.length >= 2 && driving.km <= maxReasonableKm) {
    return driving.points;
  }

  // Fallback to street/lane path (e.g. for two-wheelers/autos inside restricted campus gates)
  const localPath = await requestRoute(
    service,
    origin,
    destination,
    window.google.maps.TravelMode.WALKING
  );

  if (localPath.ok && localPath.points.length >= 2 && localPath.km <= maxReasonableKm * 1.2) {
    return localPath.points;
  }

  if (driving.ok && driving.points.length >= 2) {
    return driving.points;
  }

  return [origin, destination];
}

export function fitMapToPoints(map, points, padding) {
  if (!map || !window.google?.maps?.LatLngBounds || !points?.length) return;
  const bounds = new window.google.maps.LatLngBounds();
  for (const pt of points) {
    if (pt?.lat != null && pt?.lng != null) {
      bounds.extend({ lat: Number(pt.lat), lng: Number(pt.lng) });
    }
  }
  map.fitBounds(bounds, padding || { top: 80, right: 60, bottom: 80, left: 60 });
}
