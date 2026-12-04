import { useState, useEffect, useRef } from "react";
import { useParams, Link } from "react-router-dom";
import { GoogleMap, Marker, Polyline, useJsApiLoader } from "@react-google-maps/api";
import api from "../api/axios";
import socket from "../api/socket";
import { useToast } from "../components/useToast";
import { fetchSmartRoute, fitMapToPoints } from "../utils/mapRouting";
import { maskPhone } from "../utils/formatPrivacy";
import "./PublicTracking.css";

const MAP_STYLE = [
  { elementType: "geometry", stylers: [{ color: "#EEF2F6" }] },
  { elementType: "labels.text.stroke", stylers: [{ color: "#FFFFFF" }] },
  { elementType: "labels.text.fill", stylers: [{ color: "#475569" }] },
  { featureType: "administrative", elementType: "geometry", stylers: [{ color: "#CBD5E1" }] },
  { featureType: "poi", elementType: "geometry", stylers: [{ color: "#E2E8F0" }] },
  { featureType: "poi", elementType: "labels.text.fill", stylers: [{ color: "#64748B" }] },
  { featureType: "poi", elementType: "labels.icon", stylers: [{ visibility: "off" }] },
  { featureType: "poi.park", elementType: "geometry", stylers: [{ color: "#DCFCE7" }] },
  { featureType: "road", elementType: "geometry", stylers: [{ color: "#FFFFFF" }] },
  { featureType: "road", elementType: "geometry.stroke", stylers: [{ color: "#E2E8F0" }] },
  { featureType: "road.highway", elementType: "geometry", stylers: [{ color: "#FED7AA" }] },
  { featureType: "road.highway", elementType: "geometry.stroke", stylers: [{ color: "#FB923C" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#DBEAFE" }] }
];

const MAP_OPTIONS = {
  styles: MAP_STYLE,
  disableDefaultUI: true,
  zoomControl: false
};
const LIBRARIES = ["places"];

export default function PublicTracking() {
  const { shareId } = useParams();
  const showToast = useToast();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [ride, setRide] = useState(null);
  const [driverLocation, setDriverLocation] = useState(null);
  const [routePath, setRoutePath] = useState([]);
  const [routeKey, setRouteKey] = useState("init");
  const [showSosModal, setShowSosModal] = useState(false);
  const mapRef = useRef(null);
  const driverLocRef = useRef(null);
  useEffect(() => {
    driverLocRef.current = driverLocation;
  }, [driverLocation]);

  const { isLoaded } = useJsApiLoader({
    googleMapsApiKey: import.meta.env.VITE_GOOGLE_MAPS_API_KEY,
    libraries: LIBRARIES
  });

  // Fetch initial ride state
  useEffect(() => {
    async function fetchTrackingData() {
      try {
        setLoading(true);
        const res = await api.get(`/ride/track/${shareId}`);
        const data = res.data.tracking;
        setRide(data);
        if (data.currentDriverLocation?.lat) {
          setDriverLocation(data.currentDriverLocation);
        } else if (data.pickupLocation) {
          setDriverLocation(data.pickupLocation);
        }
      } catch (err) {
        console.error(err);
        setError("This live tracking link is either invalid or has expired.");
      } finally {
        setLoading(false);
      }
    }
    fetchTrackingData();
  }, [shareId]);

  // Connect socket and join specific ride room
  useEffect(() => {
    if (!ride?.rideId) return;

    const handleConnect = () => {
      socket.emit("join_ride_room", { rideId: ride.rideId });
    };

    socket.on("connect", handleConnect);
    socket.connect();
    if (socket.connected) {
      handleConnect();
    }

    const handleLocation = (data) => {
      setDriverLocation({ lat: data.lat, lng: data.lng, heading: data.heading });
    };

    const handleAccepted = (data) => {
      setRide((prev) =>
        prev
          ? {
              ...prev,
              status: "accepted",
              driver: {
                name: data.driverName || "Captain",
                phone: data.driverPhone || "+91 98765 43210",
                vehicleType: data.vehicle || prev.vehicleType || "Auto",
                vehicleNumber: data.vehicleNumber || "PB 11 AT 4521",
                rating: data.rating || 4.8,
                verifiedWomanCaptain: Boolean(data.verifiedWomanCaptain)
              }
            }
          : prev
      );
      showToast("Captain assigned and heading to pickup!", "info");
    };

    const handleStarted = () => {
      setRide((prev) => ({ ...prev, status: "in_progress" }));
      showToast("Trip has officially started!", "success");
    };

    const handleCompleted = () => {
      setRide((prev) => ({ ...prev, status: "completed" }));
      showToast("Trip has reached destination!", "info");
    };

    const handleCancelled = () => {
      setRide((prev) => ({ ...prev, status: "cancelled" }));
      showToast("This trip was cancelled.", "warning");
    };

    const handleDropRejected = () => {
      setRide((prev) => ({ ...prev, endCompletionStatus: "rejected" }));
      showToast("🛡️ Rider paused drop-off — live tracking continues!", "info");
    };

    socket.on("driver_location_update", handleLocation);
    socket.on("ride_accepted_update", handleAccepted);
    socket.on("ride_started_update", handleStarted);
    socket.on("ride_completed_update", handleCompleted);
    socket.on("ride_cancelled_update", handleCancelled);
    socket.on("end_trip_rejected", handleDropRejected);

    return () => {
      socket.off("connect", handleConnect);
      socket.off("driver_location_update", handleLocation);
      socket.off("ride_accepted_update", handleAccepted);
      socket.off("ride_started_update", handleStarted);
      socket.off("ride_completed_update", handleCompleted);
      socket.off("ride_cancelled_update", handleCancelled);
      socket.off("end_trip_rejected", handleDropRejected);
      socket.disconnect();
    };
  }, [ride?.rideId, showToast]);

  // Calculate route polyline cleanly without re-querying every GPS tick
  useEffect(() => {
    if (!isLoaded || !ride) return;
    let cancelled = false;
    const origin =
      ride.status === "accepted" && driverLocRef.current
        ? driverLocRef.current
        : ride.pickupLocation;
    const destination =
      ride.status === "accepted" ? ride.pickupLocation : ride.dropoffLocation;

    if (!origin || !destination) return;
    const nextKey = `${ride.rideId}-${ride.status}`;

    fetchSmartRoute(origin, destination).then((points) => {
      if (cancelled) return;
      setRoutePath(points);
      setRouteKey(nextKey);
      if (mapRef.current && points.length > 0) {
        fitMapToPoints(mapRef.current, points, { top: 90, right: 40, bottom: 290, left: 40 });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [isLoaded, ride]);

  const copyShareLink = () => {
    navigator.clipboard.writeText(window.location.href);
    showToast("Live tracking link copied to clipboard!", "success");
  };

  if (loading) {
    return (
      <div className="track-loading-screen">
        <div className="spinner"></div>
        <p>Loading live tracking...</p>
      </div>
    );
  }

  if (error || !ride) {
    return (
      <div className="track-error-screen">
        <h2>⚠️ Tracking Link Expired</h2>
        <p>{error || "Could not locate this ride."}</p>
        <Link to="/login" className="back-home-btn">Go to RideConnect</Link>
      </div>
    );
  }

  const pickup = ride.pickupLocation;
  const dropoff = ride.dropoffLocation;

  return (
    <div className="track-page">
      {/* Top Header */}
      <div className="track-header">
        <div className="track-logo">
          🛡️ RideConnect <span>Live Share</span>
        </div>
        <div className="track-header-actions">
          <button className="sos-pill-btn" onClick={() => setShowSosModal(true)}>
            🚨 SOS Helpline
          </button>
          <button className="share-link-btn" onClick={copyShareLink}>
            📋 Copy Link
          </button>
        </div>
      </div>

      {/* Map Display */}
      <div className="track-map-shell">
        {isLoaded ? (
          <GoogleMap
            mapContainerClassName="track-map-container"
            center={driverLocation || pickup}
            zoom={14}
            options={MAP_OPTIONS}
            onLoad={(map) => {
              mapRef.current = map;
            }}
          >
            {pickup && (
              <Marker
                position={pickup}
                icon={{
                  path: window.google.maps.SymbolPath.CIRCLE,
                  scale: 9,
                  fillColor: "#138808",
                  fillOpacity: 1,
                  strokeColor: "#FFFFFF",
                  strokeWeight: 2.5
                }}
                label="P"
              />
            )}
            {dropoff && (
              <Marker
                position={dropoff}
                icon={{
                  path: window.google.maps.SymbolPath.CIRCLE,
                  scale: 9,
                  fillColor: "#FF7A00",
                  fillOpacity: 1,
                  strokeColor: "#FFFFFF",
                  strokeWeight: 2.5
                }}
                label="D"
              />
            )}
            {driverLocation && (
              <Marker
                position={driverLocation}
                label="🚗"
              />
            )}
            {routePath.length > 0 && (
              <>
                <Polyline
                  key={`t-halo-${routeKey}`}
                  path={routePath}
                  options={{ strokeColor: "#0A194E", strokeOpacity: 0.22, strokeWeight: 10 }}
                />
                <Polyline
                  key={`t-line-${routeKey}`}
                  path={routePath}
                  options={{ strokeColor: "#0A194E", strokeOpacity: 0.95, strokeWeight: 4 }}
                />
              </>
            )}
          </GoogleMap>
        ) : (
          <div className="track-loading">Connecting to map network...</div>
        )}
      </div>

      {/* Floating Bottom Card */}
      <div className="track-bottom-card">
        <div className="status-banner">
          <span className="live-pulse"></span>
          <span className="status-text">
            {ride.serviceMode === "parcel" ? "📦 Express Parcel · " : ""}
            {ride.status === "requested" && "Ride Requested · Awaiting Driver"}
            {ride.status === "accepted" && "Captain En Route to Pickup"}
            {ride.status === "in_progress" &&
              (ride.endCompletionStatus === "rejected"
                ? "🛡️ Rider Not Dropped at Destination · Live Tracking Active"
                : "En Route to Drop-off")}
            {ride.status === "completed" && "Completed Safely"}
            {ride.status === "cancelled" && "Ride Cancelled"}
          </span>
        </div>

        {/* Route Details */}
        <div className="track-stops">
          <div className="track-stop">
            <span className="dot dot-pickup"></span>
            <div>
              <small>Pickup Point</small>
              <p>{ride.pickupAddress}</p>
            </div>
          </div>
          <div className="track-stop">
            <span className="dot dot-drop"></span>
            <div>
              <small>Drop-off Destination</small>
              <p>{ride.dropoffAddress}</p>
            </div>
          </div>
        </div>

        {/* Driver Details */}
        {ride.driver && (
          <div className="track-driver-box">
            <div className="track-driver-avatar">
              {ride.driver.name.charAt(0)}
            </div>
            <div className="track-driver-meta">
              <div className="track-driver-name">
                {ride.driver.name}
                {ride.driver.verifiedWomanCaptain && (
                  <span className="track-woman-badge">🌸 Verified Woman Captain</span>
                )}
              </div>
              <div className="track-driver-vehicle">
                {ride.driver.vehicleType} · {ride.driver.vehicleNumber} · 🔒 {maskPhone(ride.driver.phone)}
              </div>
            </div>
            <div className="track-driver-rating">
              ★ {ride.driver.rating || "4.8"}
            </div>
          </div>
        )}

        <div className="track-fare-pill">
          <span>Total Fare: <strong>₹{ride.fare}</strong></span>
          <span className="track-pay-mode">
            {ride.paymentMethod === "wallet" ? "👛 RideConnect Wallet (Prepaid)" : ride.paymentMethod === "cash" ? "💵 Cash on Arrival" : "📱 UPI / QR"}
          </span>
        </div>

        <div className="safety-note">
          🔒 Real-time GPS encrypted broadcast. Ride protected by RideConnect Zero-Trust Safety Protocol.
        </div>
      </div>

      {/* SOS Modal */}
      {showSosModal && (
        <div className="sos-overlay">
          <div className="sos-card">
            <h3>🚨 Emergency Helpline</h3>
            <p>If you or the rider feel unsafe, reach out to emergency services immediately.</p>
            <div className="sos-actions">
              <a href="tel:112" className="sos-call-btn sos-police">
                📞 Call Police (112)
              </a>
              <a href="tel:108" className="sos-call-btn sos-medical">
                🚑 Call Emergency Helpline (108)
              </a>
            </div>
            <button className="sos-close-btn" onClick={() => setShowSosModal(false)}>
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
