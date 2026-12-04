import { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { GoogleMap, Marker, Polyline, useJsApiLoader } from "@react-google-maps/api";
import socket from "../api/socket";
import api from "../api/axios";
import { useToast } from "../components/useToast";
import GPSSimulator from "../utils/gpsSimulator";
import { fetchSmartRoute, fitMapToPoints } from "../utils/mapRouting";
import ProfileDrawer from "../components/ProfileDrawer";
import RideChatBox from "../components/RideChatBox";
import "./DriverDashboard.css";

const DEFAULT_DRIVER_LOCATION = { lat: 30.3500, lng: 76.3600 };
const LIBRARIES = ["places"];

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
  { featureType: "transit", elementType: "geometry", stylers: [{ color: "#E2E8F0" }] },
  { featureType: "water", elementType: "geometry", stylers: [{ color: "#DBEAFE" }] }
];

const MAP_OPTIONS = {
  styles: MAP_STYLE,
  disableDefaultUI: true,
  zoomControl: false
};

export default function DriverDashboard() {
  const navigate = useNavigate();
  const showToast = useToast();

  const [user, setUser] = useState(() => JSON.parse(localStorage.getItem("user") || "{}"));
  const isWomanCaptain = Boolean(user.verifiedWomanCaptain || user.gender === "female");

  const [isOnline, setIsOnline] = useState(true);
  const [sheRideOnly, setSheRideOnly] = useState(false);
  const sheRideOnlyRef = useRef(false);
  useEffect(() => {
    sheRideOnlyRef.current = sheRideOnly;
  }, [sheRideOnly]);
  const [simulatorMode, setSimulatorMode] = useState(true); // Default true for presentation demo
  const [driverLocation, setDriverLocation] = useState(DEFAULT_DRIVER_LOCATION);

  // Active Trip State
  const [incomingRequest, setIncomingRequest] = useState(null);
  const [activeTrip, setActiveTrip] = useState(null);
  const activeTripRef = useRef(null);
  useEffect(() => {
    activeTripRef.current = activeTrip;
  }, [activeTrip]);
  const [tripStage, setTripStage] = useState("pickup"); // "pickup" | "arrived_pickup" | "dropoff" | "completed"
  const [routePath, setRoutePath] = useState([]);
  const [routeKey, setRouteKey] = useState("init");
  const mapRef = useRef(null);

  // 4-Digit OTP State & Parcel Delivery PIN
  const [enteredOtp, setEnteredOtp] = useState(["", "", "", ""]);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [deliveryPinInput, setDeliveryPinInput] = useState("");
  const [verifyingPin, setVerifyingPin] = useState(false);
  const [endingTrip, setEndingTrip] = useState(false);
  const [dropCheckState, setDropCheckState] = useState(null);
  const [endOtpInput, setEndOtpInput] = useState("");
  const [verifyingEndOtp, setVerifyingEndOtp] = useState(false);
  const [chatMessages, setChatMessages] = useState([]);

  // Driver Earnings & Stats
  const [stats, setStats] = useState({
    earnings: user.earnings || 420,
    completedRides: user.completedRides || 8,
    rating: user.rating || 4.8
  });

  const [lastEarned, setLastEarned] = useState(null);
  const [showProfileDrawer, setShowProfileDrawer] = useState(false);
  const [sheetCollapsed, setSheetCollapsed] = useState(false);
  const dragStartYRef = useRef(null);

  const handleDragStart = (clientY) => {
    dragStartYRef.current = clientY;
  };

  const handleDragEnd = (clientY) => {
    if (dragStartYRef.current == null) return;
    const deltaY = clientY - dragStartYRef.current;
    dragStartYRef.current = null;
    if (deltaY > 36) setSheetCollapsed(true);
    else if (deltaY < -36) setSheetCollapsed(false);
  };

  const simulatorRef = useRef(new GPSSimulator());
  const otpInputRefs = [useRef(null), useRef(null), useRef(null), useRef(null)];

  const { isLoaded } = useJsApiLoader({
    googleMapsApiKey: import.meta.env.VITE_GOOGLE_MAPS_API_KEY,
    libraries: LIBRARIES
  });

  // Run GPS Simulator along path
  const startSimulationAlong = useCallback((points, stage, trip) => {
    simulatorRef.current.start({
      points,
      speedMultiplier: 2.2, // Smooth pace for presentation
      onTick: (point) => {
        setDriverLocation({ lat: point.lat, lng: point.lng });

        // Broadcast to ride room so Rider & Public Tracker move simultaneously
        if (trip?.rideId) {
          socket.emit("update_driver_location", {
            rideId: trip.rideId,
            driverId: user.id,
            lat: point.lat,
            lng: point.lng,
            heading: point.heading
          });
        }
      },
      onComplete: () => {
        if (stage === "pickup") {
          setTripStage("arrived_pickup");
          showToast("You have arrived at pickup! Ask rider for 4-digit Start OTP.", "success");
        } else if (stage === "dropoff") {
          showToast("Arrived at destination! Complete trip to receive fare.", "info");
        }
      }
    });
  }, [showToast, user.id]);

  // Load driver stats, refresh profile & recover active ride if page refreshed
  useEffect(() => {
    if (!user.id) {
      navigate("/login");
      return;
    }

    api.get("/auth/me").then((res) => {
      if (res.data?.user) {
        localStorage.setItem("user", JSON.stringify(res.data.user));
        setUser(res.data.user);
      }
    }).catch(() => {});

    api.get("/ride/driver/stats").then((res) => {
      if (res.data?.stats) {
        setStats(res.data.stats);
      }
    }).catch(() => {});

    api.get("/ride/active").then((res) => {
      const r = res.data?.activeRide;
      if (r && (r.status === "accepted" || r.status === "in_progress")) {
        const hydratedTrip = {
          rideId: r._id,
          riderName: r.riderId?.name || "Rider",
          pickupAddress: r.pickupAddress,
          dropoffAddress: r.dropoffAddress,
          lat: r.pickupLocation?.lat,
          lng: r.pickupLocation?.lng,
          dropoffLat: r.dropoffLocation?.lat,
          dropoffLng: r.dropoffLocation?.lng,
          distanceKm: r.distanceKm,
          vehicleType: r.vehicleType,
          fare: r.originalFare || r.fare,
          paymentMethod: r.paymentMethod || "upi",
          womenOnlyMode: Boolean(r.womenOnlyMode),
          serviceMode: r.serviceMode || "ride",
          parcelDetails: r.parcelDetails || null
        };
        setActiveTrip(hydratedTrip);
        setChatMessages(Array.isArray(r.messages) ? r.messages : []);
        if (r.endCompletionStatus === "pending_rider") {
          setDropCheckState({
            status: "pending_rider",
            isEarlyDrop: Boolean(r.endIsEarlyDrop),
            distanceRemainingKm: r.endRequestedDistanceKm || 0
          });
        } else if (r.endCompletionStatus === "rejected") {
          setDropCheckState({
            status: "rejected",
            message: "Rider reported not at destination — continue trip."
          });
        } else {
          setDropCheckState(null);
        }
        setTripStage(r.status === "in_progress" ? "dropoff" : "pickup");
        socket.emit("join_ride_room", { rideId: r._id });
      }
    }).catch(() => {});
  }, [user.id, navigate]);

  // Connect socket and register driver in pool
  useEffect(() => {
    if (!user.id) return;

    const handleSocketConnect = () => {
      socket.emit("register_user", {
        userId: user.id,
        role: "driver",
        verifiedWomanCaptain: isWomanCaptain
      });
      if (activeTripRef.current?.rideId) {
        socket.emit("join_ride_room", { rideId: activeTripRef.current.rideId });
      }
    };

    socket.on("connect", handleSocketConnect);
    socket.connect();
    if (socket.connected) {
      handleSocketConnect();
    }

    // Listen for incoming ride requests from riders
    const handleIncoming = (data) => {
      if (sheRideOnlyRef.current && !data.womenOnlyMode) {
        return;
      }
      setActiveTrip((current) => {
        if (current) return current;
        setIncomingRequest(data);
        showToast(
          data.womenOnlyMode
            ? `🌸 SheRide Request from ${data.riderName || "Rider"}!`
            : `New ride request from ${data.riderName || "Rider"}!`,
          "info"
        );
        return null;
      });
    };

    const handleAlreadyTaken = (data) => {
      showToast(data.message || "Ride already accepted by another driver.", "warning");
      setIncomingRequest(null);
    };

    const handleOtpFailed = (data) => {
      setVerifyingOtp(false);
      showToast(data.error || "Incorrect OTP. Please check with rider.", "error");
    };

    const handleRideStarted = () => {
      setVerifyingOtp(false);
      setTripStage("dropoff");
      showToast("OTP Verified! Heading to drop-off point.", "success");
    };

    const handleRideCancelled = (data) => {
      simulatorRef.current.stop();
      setIncomingRequest((prev) => (prev?.rideId === data?.rideId ? null : prev));
      setActiveTrip((prev) => {
        if (prev?.rideId === data?.rideId) {
          setRoutePath([]);
          setChatMessages([]);
          setDeliveryPinInput("");
          setDropCheckState(null);
          setEndOtpInput("");
          setTripStage("pickup");
          showToast("Ride was cancelled by rider.", "info");
          return null;
        }
        return prev;
      });
    };

    const handleEndTripRejected = (data) => {
      setDropCheckState({
        status: "rejected",
        message:
          data?.message ||
          "Rider reported they have not been dropped at destination. Continue trip!"
      });
      setEndOtpInput("");
      showToast("🚨 Rider did not confirm drop-off! Ride stays active.", "error");
    };

    const handleRideCompleted = (data) => {
      setActiveTrip((prev) => {
        if (!prev || (data?.rideId && prev.rideId !== data.rideId)) return prev;
        simulatorRef.current.stop();
        const payout = Number(data?.driverPayout || prev.fare || 54);
        setLastEarned(payout);
        setStats((st) => ({
          ...st,
          earnings: st.earnings + payout,
          completedRides: st.completedRides + 1
        }));
        setRoutePath([]);
        setChatMessages([]);
        setDeliveryPinInput("");
        setDropCheckState(null);
        setEndOtpInput("");
        setTripStage("completed");
        showToast(`✅ Rider confirmed drop-off! +₹${payout} credited.`, "success");
        return null;
      });
    };

    const handleReceiveMessage = ({ rideId: msgRideId, message }) => {
      if (!message) return;
      if (activeTripRef.current?.rideId && msgRideId && msgRideId !== activeTripRef.current.rideId) {
        return;
      }
      setChatMessages((prev) => {
        if (prev.some((m) => m.id && message.id && m.id === message.id)) return prev;
        return [...prev, message];
      });
    };

    socket.on("incoming_ride", handleIncoming);
    socket.on("ride_already_taken", handleAlreadyTaken);
    socket.on("otp_verification_failed", handleOtpFailed);
    socket.on("ride_started_update", handleRideStarted);
    socket.on("ride_cancelled_update", handleRideCancelled);
    socket.on("end_trip_rejected", handleEndTripRejected);
    socket.on("ride_completed_update", handleRideCompleted);
    socket.on("receive_ride_message", handleReceiveMessage);

    const activeSim = simulatorRef.current;

    return () => {
      socket.off("connect", handleSocketConnect);
      socket.off("incoming_ride", handleIncoming);
      socket.off("ride_already_taken", handleAlreadyTaken);
      socket.off("otp_verification_failed", handleOtpFailed);
      socket.off("ride_started_update", handleRideStarted);
      socket.off("ride_cancelled_update", handleRideCancelled);
      socket.off("end_trip_rejected", handleEndTripRejected);
      socket.off("ride_completed_update", handleRideCompleted);
      socket.off("receive_ride_message", handleReceiveMessage);
      activeSim.stop();
      socket.disconnect();
    };
  }, [user.id, isWomanCaptain, showToast]);

  // Real GPS Device Tracking (when simulatorMode is FALSE)
  useEffect(() => {
    if (simulatorMode || !isOnline || !navigator.geolocation) return;

    const watchId = navigator.geolocation.watchPosition(
      ({ coords }) => {
        const loc = { lat: coords.latitude, lng: coords.longitude };
        setDriverLocation(loc);
        if (activeTrip?.rideId) {
          socket.emit("update_driver_location", {
            rideId: activeTrip.rideId,
            driverId: user.id,
            lat: loc.lat,
            lng: loc.lng,
            heading: coords.heading || 0
          });
        }
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 8000 }
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [simulatorMode, isOnline, activeTrip?.rideId, user.id]);

  const driverLocationRef = useRef(driverLocation);
  useEffect(() => {
    driverLocationRef.current = driverLocation;
  }, [driverLocation]);

  // Calculate Route Polyline (Calculates once per stage: pickup or dropoff)
  useEffect(() => {
    if (!isLoaded || !activeTrip) return;
    let cancelled = false;

    const origin = driverLocationRef.current;
    const dest =
      tripStage === "dropoff"
        ? { lat: activeTrip.dropoffLat, lng: activeTrip.dropoffLng }
        : { lat: activeTrip.lat, lng: activeTrip.lng };

    if (!origin || !dest.lat) return;
    const nextKey = `${activeTrip.rideId}-${tripStage}`;

    fetchSmartRoute(origin, dest).then((points) => {
      if (cancelled) return;
      setRoutePath(points);
      setRouteKey(nextKey);
      if (mapRef.current && points.length > 0) {
        const isDesktop = window.innerWidth >= 960;
        fitMapToPoints(
          mapRef.current,
          points,
          isDesktop
            ? { top: 130, right: 60, bottom: 60, left: 530 }
            : { top: 120, right: 40, bottom: 320, left: 40 }
        );
      }

      if (simulatorMode && points.length > 0) {
        startSimulationAlong(points, tripStage, activeTrip);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [isLoaded, activeTrip, tripStage, simulatorMode, startSimulationAlong]);

  const handleToggleOnline = () => {
    setIsOnline((prev) => {
      const next = !prev;
      if (!next) {
        setIncomingRequest(null);
      }
      return next;
    });
  };

  const handleAcceptRide = () => {
    if (!incomingRequest) return;
    const rideToAccept = incomingRequest;
    setIncomingRequest(null);

    socket.emit("accept_ride", {
      rideId: rideToAccept.rideId,
      driverId: user.id,
      driverName: user.name || "Raju Auto"
    });

    setActiveTrip(rideToAccept);
    setChatMessages([]);
    setDeliveryPinInput("");
    setDropCheckState(null);
    setEndOtpInput("");
    setTripStage("pickup");
    setEnteredOtp(["", "", "", ""]);
    showToast(
      rideToAccept.serviceMode === "parcel"
        ? "📦 Parcel accepted! Navigating to sender pickup."
        : "Ride accepted! Navigating to rider pickup.",
      "success"
    );
  };

  const handleDeclineRide = () => {
    setIncomingRequest(null);
  };

  // OTP Input handlers (supports single-digit typing and 4-digit paste)
  const handleOtpChange = (index, rawValue) => {
    const digits = String(rawValue || "").replace(/\D/g, "");
    if (digits.length > 1) {
      const next = ["", "", "", ""];
      digits.slice(0, 4).split("").forEach((ch, i) => {
        next[i] = ch;
      });
      setEnteredOtp(next);
      const focusIdx = Math.min(digits.length - 1, 3);
      otpInputRefs[focusIdx].current?.focus();
      return;
    }
    const updated = [...enteredOtp];
    updated[index] = digits;
    setEnteredOtp(updated);

    if (digits && index < 3) {
      otpInputRefs[index + 1].current?.focus();
    }
  };

  const handleOtpKeyDown = (index, e) => {
    if (e.key === "Backspace" && !enteredOtp[index] && index > 0) {
      otpInputRefs[index - 1].current?.focus();
    }
  };

  const handleVerifyOtp = () => {
    const fullOtp = enteredOtp.join("");
    if (fullOtp.length !== 4) {
      showToast("Please enter all 4 digits of the rider's OTP.", "warning");
      return;
    }

    setVerifyingOtp(true);
    socket.emit("verify_otp", {
      rideId: activeTrip.rideId,
      otp: fullOtp
    });
  };

  const handleSendChatMessage = (text) => {
    if (!activeTrip?.rideId) return;
    socket.emit("send_ride_message", {
      rideId: activeTrip.rideId,
      senderRole: "driver",
      senderName: user.name || "Captain",
      text
    });
  };

  const handleEndTrip = async () => {
    if (endingTrip) return;
    const rideId = activeTrip?.rideId;
    const fareEarned = activeTrip?.fare || 54;

    setEndingTrip(true);
    try {
      if (rideId && activeTrip?.serviceMode === "parcel" && activeTrip?.parcelDetails?.deliveryPin) {
        if (!deliveryPinInput.trim()) {
          showToast("Enter the 4-digit Receiver Delivery PIN to confirm handover.", "warning");
          return;
        }
        setVerifyingPin(true);
        try {
          await api.post(`/ride/${rideId}/verify-delivery-pin`, {
            deliveryPin: deliveryPinInput.trim()
          });
        } catch (err) {
          showToast(err.response?.data?.error || "Invalid Receiver Delivery PIN.", "error");
          return;
        } finally {
          setVerifyingPin(false);
        }
        simulatorRef.current.stop();
        setLastEarned(fareEarned);
        setStats((prev) => ({
          ...prev,
          earnings: prev.earnings + fareEarned,
          completedRides: prev.completedRides + 1
        }));
        setActiveTrip(null);
        setRoutePath([]);
        setChatMessages([]);
        setDeliveryPinInput("");
        setTripStage("completed");
        showToast(`Parcel delivered! +₹${fareEarned} credited.`, "success");
        return;
      }

      if (rideId) {
        try {
          const res = await api.post(`/ride/${rideId}/request-completion`, {
            lat: driverLocationRef.current?.lat,
            lng: driverLocationRef.current?.lng
          });
          setDropCheckState({
            status: "pending_rider",
            isEarlyDrop: Boolean(res.data?.isEarlyDrop),
            distanceRemainingKm: res.data?.distanceRemainingKm || 0,
            message: res.data?.message
          });
          showToast(res.data?.message || "Asked rider to confirm drop-off!", "info");
        } catch (err) {
          showToast(err.response?.data?.error || "Could not request drop-off confirmation.", "error");
        }
      }
    } finally {
      setEndingTrip(false);
    }
  };

  const handleVerifyEndOtp = async () => {
    const rideId = activeTrip?.rideId;
    const fareEarned = activeTrip?.fare || 54;
    if (!rideId || !endOtpInput.trim() || verifyingEndOtp) {
      showToast("Enter the 4-digit Drop-Off OTP from the rider.", "warning");
      return;
    }

    setVerifyingEndOtp(true);
    try {
      await api.post(`/ride/${rideId}/verify-end-otp`, { endOtp: endOtpInput.trim() });
      simulatorRef.current.stop();
      setLastEarned(fareEarned);
      setStats((prev) => ({
        ...prev,
        earnings: prev.earnings + fareEarned,
        completedRides: prev.completedRides + 1
      }));
      setActiveTrip(null);
      setRoutePath([]);
      setChatMessages([]);
      setDropCheckState(null);
      setEndOtpInput("");
      setTripStage("completed");
      showToast(`Drop-Off OTP verified! +₹${fareEarned} credited.`, "success");
    } catch (err) {
      showToast(err.response?.data?.error || "Invalid Drop-Off OTP!", "error");
    } finally {
      setVerifyingEndOtp(false);
    }
  };

  const handleLogout = () => {
    simulatorRef.current.stop();
    localStorage.clear();
    navigate("/login");
  };

  return (
    <div className="driver-page">
      {/* TOPBAR */}
      <div className="driver-topbar">
        <div className="driver-logo">
          Ride<span>Connect</span> <span className="driver-pill">Driver</span>
          {isWomanCaptain && (
            <span className="woman-captain-top-pill">🌸 Woman Captain</span>
          )}
        </div>

        <div className="topbar-controls">
          {/* SIMULATOR TOGGLE BUTTON */}
          <button
            type="button"
            className={`sim-toggle-btn ${simulatorMode ? "sim-active" : ""}`}
            onClick={() => {
              setSimulatorMode((prev) => !prev);
              showToast(
                !simulatorMode
                  ? "Presentation Simulator Activated 🚗"
                  : "Switched to Live Device GPS",
                "info"
              );
            }}
          >
            {simulatorMode ? "🚗 Sim GPS: ON" : "📍 Real GPS: ON"}
          </button>

          {/* ONLINE TOGGLE */}
          <div className={`online-toggle ${isOnline ? "is-online" : ""}`}>
            <span>{isOnline ? "Online" : "Offline"}</span>
            <div
              className={`toggle-switch ${isOnline ? "on" : ""}`}
              onClick={handleToggleOnline}
              role="button"
            >
              <div className="toggle-knob"></div>
            </div>
          </div>

          <button
            type="button"
            className="profile-top-pill"
            onClick={() => setShowProfileDrawer(true)}
            aria-label="Open Profile"
          >
            <span className="profile-pill-avatar">
              {user.name?.charAt(0)?.toUpperCase() || "D"}
            </span>
            <span className="profile-pill-name">{user.name?.split(" ")[0] || "Profile"}</span>
            <span className="profile-pill-caret">▾</span>
          </button>
        </div>
      </div>

      {/* DRIVER STATS STRIP */}
      <div className="driver-stats-strip">
        <div className="stat-item">
          <small>Today's Earnings</small>
          <strong>₹{stats.earnings}</strong>
        </div>
        <div className="stat-divider"></div>
        <div className="stat-item">
          <small>Completed Trips</small>
          <strong>{stats.completedRides}</strong>
        </div>
        <div className="stat-divider"></div>
        <div className="stat-item">
          <small>Driver Rating</small>
          <strong>★ {stats.rating}</strong>
        </div>
      </div>

      {/* MAP */}
      <div className="map-shell">
        {isLoaded ? (
          <GoogleMap
            mapContainerClassName="map-container"
            center={driverLocation}
            zoom={14}
            options={MAP_OPTIONS}
            onLoad={(map) => {
              mapRef.current = map;
            }}
          >
            <Marker
              position={driverLocation}
              label="🛺"
            />
            {activeTrip && (
              <Marker
                position={
                  tripStage === "dropoff"
                    ? { lat: activeTrip.dropoffLat, lng: activeTrip.dropoffLng }
                    : { lat: activeTrip.lat, lng: activeTrip.lng }
                }
                icon={{
                  path: window.google.maps.SymbolPath.CIRCLE,
                  scale: 9,
                  fillColor: "#138808",
                  fillOpacity: 1,
                  strokeColor: "#FFFFFF",
                  strokeWeight: 2.5
                }}
                label={tripStage === "dropoff" ? "D" : "P"}
              />
            )}
            {routePath.length > 0 && (
              <>
                <Polyline
                  key={`d-halo-${routeKey}`}
                  path={routePath}
                  options={{ strokeColor: "#0A194E", strokeOpacity: 0.22, strokeWeight: 12 }}
                />
                <Polyline
                  key={`d-line-${routeKey}`}
                  path={routePath}
                  options={{ strokeColor: "#0A194E", strokeOpacity: 0.96, strokeWeight: 4 }}
                />
              </>
            )}
          </GoogleMap>
        ) : (
          <div className="map-loading">Loading navigation map...</div>
        )}
      </div>

      {/* BOTTOM SHEET CONTROLS */}
      <div
        className={`bottom-sheet ${sheetCollapsed ? "collapsed" : ""}`}
        onTouchStart={(e) => handleDragStart(e.touches[0].clientY)}
        onTouchEnd={(e) => handleDragEnd(e.changedTouches[0].clientY)}
      >
        <div
          className="sheet-drag-bar"
          onPointerDown={(e) => handleDragStart(e.clientY)}
          onPointerUp={(e) => handleDragEnd(e.clientY)}
        >
          <div className="sheet-handle" aria-hidden="true"></div>
          <button
            type="button"
            className="sheet-toggle-btn"
            onClick={(e) => {
              e.stopPropagation();
              setSheetCollapsed((prev) => !prev);
            }}
          >
            {sheetCollapsed ? "⌃ Expand" : "⌄ Hide"}
          </button>
        </div>

        {sheetCollapsed ? (
          <div className="sheet-collapsed-bar" onClick={() => setSheetCollapsed(false)}>
            <div className="scb-info">
              <strong>
                {activeTrip
                  ? `Active Trip: ${activeTrip.riderName}`
                  : incomingRequest
                  ? `⚡ New Request: ₹${incomingRequest.fare}`
                  : isOnline
                  ? "📡 Online · Waiting for rides"
                  : "💤 You're offline"}
              </strong>
              <span>Tap or swipe up to expand</span>
            </div>
            <span className="scb-expand-pill">Show ⌃</span>
          </div>
        ) : (
          <>
        {/* STATE 1: OFFLINE */}
        {!isOnline && !activeTrip && (
          <div className="offline-state">
            <span className="offline-icon">💤</span>
            <h3>You're currently offline</h3>
            <p>Toggle switch above to go online and receive nearby ride requests.</p>
          </div>
        )}

        {/* STATE 2: ONLINE WAITING */}
        {isOnline && !incomingRequest && !activeTrip && (
          <div className="online-waiting">
            <div className="waiting-pulse">
              <span className="radar-wave"></span>
              <span className="radar-wave"></span>
              <span className="icon">{sheRideOnly ? "🌸" : "📡"}</span>
            </div>
            <h3>{sheRideOnly ? "Listening for SheRide Women Riders..." : "Waiting for ride requests..."}</h3>
            <p>
              {isWomanCaptain
                ? "Verified Woman Captain active. You receive priority SheRide alerts."
                : "Active in city dispatch zone. You will be alerted instantly."}
            </p>
            {isWomanCaptain && (
              <div className="driver-sheride-toggle-row">
                <button
                  type="button"
                  className={`driver-sheride-chip ${!sheRideOnly ? "active" : ""}`}
                  onClick={() => setSheRideOnly(false)}
                >
                  All City Rides
                </button>
                <button
                  type="button"
                  className={`driver-sheride-chip pink ${sheRideOnly ? "active" : ""}`}
                  onClick={() => setSheRideOnly(true)}
                >
                  🌸 SheRide Women Only
                </button>
              </div>
            )}
          </div>
        )}

        {/* STATE 3: INCOMING REQUEST ALERT */}
        {incomingRequest && !activeTrip && (
          <div className={`incoming-request-card ${incomingRequest.womenOnlyMode ? "incoming-sheride" : ""}`}>
            <div className="incoming-header">
              <div className="incoming-badges-row">
                <span className="incoming-badge">
                  {incomingRequest.serviceMode === "parcel" ? "📦 PARCEL DELIVERY" : "⚡ NEW RIDE REQUEST"}
                </span>
                {incomingRequest.womenOnlyMode && (
                  <span className="incoming-sheride-tag">🌸 SheRide</span>
                )}
                {incomingRequest.serviceMode === "parcel" && incomingRequest.parcelDetails?.category && (
                  <span className="incoming-parcel-tag">{incomingRequest.parcelDetails.category}</span>
                )}
              </div>
              <span className="incoming-fare">₹{incomingRequest.fare}</span>
            </div>

            <div className="incoming-body">
              <div className="rider-row">
                <span className="rider-avatar">{incomingRequest.serviceMode === "parcel" ? "📦" : "👤"}</span>
                <div>
                  <strong>
                    {incomingRequest.serviceMode === "parcel"
                      ? `Sender: ${incomingRequest.riderName} → ${incomingRequest.parcelDetails?.recipientName || "Receiver"}`
                      : incomingRequest.riderName}
                  </strong>
                  <div className="req-meta-row">
                    <small>Vehicle: {incomingRequest.vehicleType || "Auto"}</small>
                    <span className="pay-mode-tag">
                      {incomingRequest.paymentMethod === "wallet" ? "👛 RideConnect Wallet" : incomingRequest.paymentMethod === "cash" ? "💵 Cash" : "📱 UPI"}
                    </span>
                  </div>
                </div>
              </div>

              <div className="incoming-route">
                <div className="route-point">
                  <span className="dot dot-pickup"></span>
                  <span>{incomingRequest.pickupAddress || "City Center Hub"}</span>
                </div>
                <div className="route-point">
                  <span className="dot dot-drop"></span>
                  <span>{incomingRequest.dropoffAddress || "Central Railway Station"}</span>
                </div>
              </div>
            </div>

            <div className="incoming-actions">
              <button className="decline-btn" onClick={handleDeclineRide}>
                Decline
              </button>
              <button className="accept-btn" onClick={handleAcceptRide}>
                Accept Ride (₹{incomingRequest.fare})
              </button>
            </div>
          </div>
        )}

        {/* STATE 4: ACTIVE TRIP STAGES */}
        {activeTrip && (
          <div className="active-trip-box">
            {/* Stage 4A: Heading to Pickup */}
            {tripStage === "pickup" && (
              <>
                <div className="trip-stage-pill stage-pickup">
                  <span className="dot dot-pickup"></span>
                  {activeTrip.serviceMode === "parcel" ? "Heading to Parcel Sender" : "Heading to Pickup Point"}
                </div>
                <h3>
                  {activeTrip.serviceMode === "parcel"
                    ? `📦 Parcel from ${activeTrip.riderName}`
                    : activeTrip.riderName}
                </h3>
                <p className="route-detail">📍 {activeTrip.pickupAddress}</p>
                <button
                  className="arrived-btn"
                  onClick={() => setTripStage("arrived_pickup")}
                >
                  {activeTrip.serviceMode === "parcel"
                    ? "Arrived at Sender Pickup →"
                    : "I Have Arrived at Pickup Point →"}
                </button>
              </>
            )}

            {/* Stage 4B: Arrived at Pickup -> Enter Rider's 4-Digit Security OTP */}
            {tripStage === "arrived_pickup" && (
              <div className="otp-verification-screen">
                <div className="trip-stage-pill stage-otp">
                  {activeTrip.serviceMode === "parcel" ? "📦 Sender Pickup OTP" : "🔒 Rider OTP Verification"}
                </div>
                <h3>
                  {activeTrip.serviceMode === "parcel"
                    ? "Enter Sender's 4-Digit Pickup OTP"
                    : "Enter Rider's 4-Digit Security OTP"}
                </h3>
                <p className="otp-help-text">
                  Ask {activeTrip.riderName} for the 4-digit code displayed on their screen.
                </p>

                <div className="otp-inputs-row">
                  {[0, 1, 2, 3].map((idx) => (
                    <input
                      key={idx}
                      ref={otpInputRefs[idx]}
                      type="number"
                      maxLength={1}
                      className="otp-box-input"
                      value={enteredOtp[idx]}
                      onChange={(e) => handleOtpChange(idx, e.target.value)}
                      onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                    />
                  ))}
                </div>

                <button
                  className="verify-otp-btn"
                  onClick={handleVerifyOtp}
                  disabled={verifyingOtp}
                >
                  {verifyingOtp
                    ? "Verifying..."
                    : activeTrip.serviceMode === "parcel"
                    ? "Confirm Parcel Pickup 📦"
                    : "Verify & Start Trip 🚀"}
                </button>
              </div>
            )}

            {/* Stage 4C: Trip In Progress -> Heading to Dropoff */}
            {tripStage === "dropoff" && (
              <>
                <div className="trip-stage-pill stage-dropoff">
                  <span className="dot dot-drop"></span>
                  {activeTrip.serviceMode === "parcel"
                    ? "Parcel En Route · Heading to Receiver"
                    : "Trip in Progress · Heading to Drop-off"}
                </div>
                <h3>
                  {activeTrip.serviceMode === "parcel"
                    ? `Deliver to: ${activeTrip.parcelDetails?.recipientName || "Recipient"} (${activeTrip.parcelDetails?.category || "Package"})`
                    : activeTrip.riderName}
                </h3>
                <p className="route-detail">🏁 {activeTrip.dropoffAddress}</p>
                <div className="fare-remind">
                  Fare to Collect: <strong>₹{activeTrip.fare}</strong>
                  <span className="driver-pay-badge">
                    {activeTrip.paymentMethod === "wallet" ? "👛 Prepaid via RideConnect Wallet" : activeTrip.paymentMethod === "cash" ? "💵 Collect Cash" : "📱 Rider paying via UPI"}
                  </span>
                </div>

                {activeTrip.serviceMode === "parcel" && activeTrip.parcelDetails?.deliveryPin && (
                  <div className="driver-delivery-pin-box">
                    <label>Enter Receiver 4-Digit Delivery PIN</label>
                    <input
                      type="number"
                      maxLength={4}
                      placeholder="4-digit PIN from receiver"
                      value={deliveryPinInput}
                      onChange={(e) => setDeliveryPinInput(e.target.value.slice(0, 4))}
                    />
                  </div>
                )}

                {activeTrip.serviceMode !== "parcel" && dropCheckState?.status === "rejected" && (
                  <div className="driver-drop-rejected-banner">
                    <strong>🚨 Rider reported NOT at destination</strong>
                    <small>{dropCheckState.message}</small>
                  </div>
                )}

                {activeTrip.serviceMode !== "parcel" && dropCheckState?.status === "pending_rider" ? (
                  <div className="driver-end-otp-box">
                    <strong>
                      {dropCheckState.isEarlyDrop
                        ? `⚠️ Early Drop-Off (${dropCheckState.distanceRemainingKm} km before destination)`
                        : "⏳ Waiting for Rider Drop-Off Confirmation"}
                    </strong>
                    <small>
                      Rider can confirm directly on their screen, or share their 4-digit Drop-Off OTP:
                    </small>
                    <div className="end-otp-input-row">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={4}
                        placeholder="4-digit Drop OTP"
                        value={endOtpInput}
                        onChange={(e) => setEndOtpInput(e.target.value.replace(/\D/g, "").slice(0, 4))}
                      />
                      <button
                        type="button"
                        className="verify-end-otp-btn"
                        onClick={handleVerifyEndOtp}
                        disabled={verifyingEndOtp}
                      >
                        {verifyingEndOtp ? "Checking..." : "Verify & End"}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button className="end-trip-btn" onClick={handleEndTrip} disabled={verifyingPin || endingTrip}>
                    {verifyingPin
                      ? "Verifying PIN..."
                      : endingTrip
                      ? "Requesting Confirmation..."
                      : activeTrip.serviceMode === "parcel"
                      ? "Verify PIN & Complete Delivery 📦"
                      : "Request Drop-Off Confirmation →"}
                  </button>
                )}
              </>
            )}

            {/* Privacy-First Chat (hidden once ride has started) */}
            {tripStage !== "dropoff" && (
              <RideChatBox
                messages={chatMessages}
                currentRole="driver"
                peerName={activeTrip.riderName?.split(" ")[0] || "Rider"}
                onSendMessage={handleSendChatMessage}
              />
            )}
          </div>
        )}

        {/* STATE 5: LAST COMPLETED CELEBRATION */}
        {tripStage === "completed" && !activeTrip && lastEarned && (
          <div className="trip-completed-banner">
            <span className="party-emoji">🎉</span>
            <h4>Trip Completed Successfully!</h4>
            <p>+ ₹{lastEarned} has been credited to your daily wallet.</p>
            <button
              className="ready-next-btn"
              onClick={() => setTripStage("pickup")}
            >
              Ready for Next Ride
            </button>
          </div>
        )}
          </>
        )}
      </div>

      {/* PROFILE DRAWER */}
      {showProfileDrawer && (
        <ProfileDrawer
          user={{ ...user, rating: stats.rating, completedRides: stats.completedRides, isOnline }}
          walletBalance={stats.earnings}
          onUserUpdated={(updatedUser) => {
            setUser(updatedUser);
            const womanCap = Boolean(updatedUser.verifiedWomanCaptain || updatedUser.gender === "female");
            socket.emit("driver_sheride_status", { verifiedWomanCaptain: womanCap });
            if (!womanCap) setSheRideOnly(false);
          }}
          onLogout={handleLogout}
          onClose={() => setShowProfileDrawer(false)}
        />
      )}
    </div>
  );
}
