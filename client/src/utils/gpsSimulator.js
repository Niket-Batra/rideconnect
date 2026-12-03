// utils/gpsSimulator.js
// Presentation Motion Engine:
// Generates realistic, smooth GPS vehicle navigation along road coordinates.
// Computes real-time heading/bearing angles and dispatches interpolated ticks.

function calculateBearing(startLat, startLng, endLat, endLng) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const toDeg = (rad) => (rad * 180) / Math.PI;

  const φ1 = toRad(startLat);
  const φ2 = toRad(endLat);
  const Δλ = toRad(endLng - startLng);

  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x =
    Math.cos(φ1) * Math.sin(φ2) -
    Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);

  const θ = Math.atan2(y, x);
  return (toDeg(θ) + 360) % 360;
}

// Subdivides a coarse array of waypoints into dense, evenly-spaced animation points
function densifyPath(points, totalSteps = 60) {
  if (!points || points.length === 0) return [];
  if (points.length === 1) return points;

  // Normalize points to { lat, lng }
  const normalized = points.map((p) => {
    if (typeof p.lat === "function") {
      return { lat: p.lat(), lng: p.lng() };
    }
    return { lat: Number(p.lat), lng: Number(p.lng) };
  });

  const dense = [];
  const segments = normalized.length - 1;
  const stepsPerSegment = Math.max(Math.floor(totalSteps / segments), 3);

  for (let i = 0; i < segments; i++) {
    const p1 = normalized[i];
    const p2 = normalized[i + 1];
    const heading = calculateBearing(p1.lat, p1.lng, p2.lat, p2.lng);

    for (let s = 0; s < stepsPerSegment; s++) {
      const t = s / stepsPerSegment;
      dense.push({
        lat: p1.lat + (p2.lat - p1.lat) * t,
        lng: p1.lng + (p2.lng - p1.lng) * t,
        heading
      });
    }
  }

  // Add final point
  const last = normalized[normalized.length - 1];
  const secondLast = normalized[normalized.length - 2] || last;
  dense.push({
    lat: last.lat,
    lng: last.lng,
    heading: calculateBearing(secondLast.lat, secondLast.lng, last.lat, last.lng)
  });

  return dense;
}

export class GPSSimulator {
  constructor() {
    this.timer = null;
    this.currentIndex = 0;
    this.points = [];
    this.isRunning = false;
  }

  start({ points, onTick, onComplete, speedMultiplier = 1, intervalMs = 1200 }) {
    this.stop();

    if (!points || points.length < 2) {
      if (points && points.length === 1) {
        onTick?.(points[0]);
      }
      onComplete?.();
      return;
    }

    this.points = densifyPath(points, 50);
    this.currentIndex = 0;
    this.isRunning = true;

    const effectiveInterval = Math.max(Math.floor(intervalMs / speedMultiplier), 400);

    // Initial tick
    const firstPoint = this.points[0];
    onTick?.({
      ...firstPoint,
      progressPercent: 0,
      isArrived: false
    });

    this.timer = setInterval(() => {
      this.currentIndex++;

      if (this.currentIndex >= this.points.length) {
        const finalPoint = this.points[this.points.length - 1];
        onTick?.({
          ...finalPoint,
          progressPercent: 100,
          isArrived: true
        });
        this.stop();
        onComplete?.();
        return;
      }

      const current = this.points[this.currentIndex];
      const progressPercent = Math.round((this.currentIndex / (this.points.length - 1)) * 100);

      onTick?.({
        ...current,
        progressPercent,
        isArrived: false
      });
    }, effectiveInterval);
  }

  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.isRunning = false;
  }
}

export default GPSSimulator;
