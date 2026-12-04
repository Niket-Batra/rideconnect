import { useState, useEffect, useCallback, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { GoogleMap, Marker, Autocomplete, Polyline, useJsApiLoader } from "@react-google-maps/api";
import api from "../api/axios";
import socket from "../api/socket";
import { useToast } from "../components/useToast";
import { playRideJingle, prepareRideJingle } from "../utils/rideJingle";
import { fetchSmartRoute, fitMapToPoints } from "../utils/mapRouting";
import { maskPhone } from "../utils/formatPrivacy";
import ReceiptModal from "../components/ReceiptModal";
import PassModal from "../components/PassModal";
import RiderHome from "../components/RiderHome";
import ProfileDrawer from "../components/ProfileDrawer";
import RideChatBox from "../components/RideChatBox";
import "./RiderDashboard.css";

const LIBRARIES = ["places"];

// Default fallback coordinates
const DEFAULT_PICKUP = { lat: 30.3564, lng: 76.3647 }; // City Center Hub
const DEFAULT_DROPOFF = { lat: 30.3255, lng: 76.3811 }; // Central Railway Station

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

export default function RiderDashboard() {
  const navigate = useNavigate();
  const showToast = useToast();

  const [user, setUser] = useState(() => JSON.parse(localStorage.getItem("user") || "{}"));

  const [pickup, setPickup] = useState(DEFAULT_PICKUP);
  const [pickupLabel, setPickupLabel] = useState("City Center Hub");
  const [dropoff, setDropoff] = useState(DEFAULT_DROPOFF);
  const [destination, setDestination] = useState("Central Railway Station");

  const [autocomplete, setAutocomplete] = useState(null);
  const [pickupAutocomplete, setPickupAutocomplete] = useState(null);

  const [fareData, setFareData] = useState(null);
  const [calculating, setCalculating] = useState(false);
  const [selectedVehicle, setSelectedVehicle] = useState("Auto");
  const [paymentMethod, setPaymentMethod] = useState("upi"); // "upi" | "wallet" | "cash"
  const [walletBalance, setWalletBalance] = useState(user.walletBalance ?? 250);
  const canUseSheRide = user.gender === "female" || user.gender === "other";
  const [womenOnlyMode, setWomenOnlyMode] = useState(() =>
    Boolean((user.gender === "female" || user.gender === "other") && user.womenOnlyPreferred)
  );
  const [allowFallbackIfNone, setAllowFallbackIfNone] = useState(true);
  const [sheRideNotice, setSheRideNotice] = useState("");
  const [sheRideStrictWaiting, setSheRideStrictWaiting] = useState(false);
  const [serviceMode, setServiceMode] = useState("ride"); // "ride" | "parcel"
  const [parcelDetails, setParcelDetails] = useState({
    category: "Documents",
    recipientName: "",
    recipientPhone: "",
    instructions: "",
    deliveryPin: ""
  });
  const [chatMessages, setChatMessages] = useState([]);
  const [endConfirmation, setEndConfirmation] = useState(null);
  const [respondingCompletion, setRespondingCompletion] = useState(false);

  const serviceModeRef = useRef("ride");
  useEffect(() => {
    serviceModeRef.current = serviceMode;
  }, [serviceMode]);

  // Screen mode: "home" (Interactive Home Hub) | "map" (Live Map Booking & Ride Tracker)
  const [viewMode, setViewMode] = useState("home");

  // Ride lifecycle: idle | requested | accepted | in_progress | completed
  const [rideStatus, setRideStatus] = useState("idle");
  const [activeRideId, setActiveRideId] = useState(null);
  const [rideOtp, setRideOtp] = useState(null);
  const [shareId, setShareId] = useState(null);
  const [driverInfo, setDriverInfo] = useState(null);
  const [driverLocation, setDriverLocation] = useState(null);
  const [routePath, setRoutePath] = useState([]);
  const [routeKey, setRouteKey] = useState("init");
  const mapRef = useRef(null);
  const driverLocRef = useRef(null);
  useEffect(() => {
    driverLocRef.current = driverLocation;
  }, [driverLocation]);

  // Modals & Offers / Membership Pass
  const [showReceipt, setShowReceipt] = useState(false);
  const [completedRideData, setCompletedRideData] = useState(null);
  const [showSosModal, setShowSosModal] = useState(false);
  const [showPassModal, setShowPassModal] = useState(false);
  const [showProfileDrawer, setShowProfileDrawer] = useState(false);
  const [sheetCollapsed, setSheetCollapsed] = useState(false);
  const dragStartYRef = useRef(null);
  const [offersData, setOffersData] = useState(null);
  const [promoInput, setPromoInput] = useState("");
  const [appliedPromo, setAppliedPromo] = useState("");

  // Keep latest coordinates and metadata in refs to prevent unnecessary re-renders / re-triggers
  const coordsRef = useRef({ pickup: DEFAULT_PICKUP, dropoff: DEFAULT_DROPOFF });
  useEffect(() => {
    coordsRef.current = { pickup, dropoff };
  }, [pickup, dropoff]);

  const promoRef = useRef("");
  useEffect(() => {
    promoRef.current = appliedPromo;
  }, [appliedPromo]);

  const rideMetaRef = useRef({
    activeRideId: null,
    pickupLabel: "City Center Hub",
    destination: "Central Railway Station",
    driverName: "Driver",
    paymentMethod: "upi"
  });

  useEffect(() => {
    rideMetaRef.current = {
      activeRideId,
      pickupLabel,
      destination,
      driverName: driverInfo?.driverName || "Driver",
      paymentMethod
    };
  }, [activeRideId, pickupLabel, destination, driverInfo, paymentMethod]);

  const { isLoaded } = useJsApiLoader({
    googleMapsApiKey: import.meta.env.VITE_GOOGLE_MAPS_API_KEY,
    libraries: LIBRARIES
  });

  // Calculate fare cleanly without triggering effect loops
  const calculateFares = useCallback(async (p, d, promoOverride, modeOverride) => {
    const pickupPoint = p || coordsRef.current.pickup;
    const dropoffPoint = d || coordsRef.current.dropoff;
    const promoToUse = promoOverride !== undefined ? promoOverride : promoRef.current;
    const modeToUse = modeOverride || serviceModeRef.current || "ride";
    if (!pickupPoint || !dropoffPoint) return;

    setCalculating(true);
    try {
      const res = await api.post("/ride/calculate-fare", {
        pickup: pickupPoint,
        dropoff: dropoffPoint,
        promoCode: promoToUse || undefined,
        serviceMode: modeToUse
      });
      setFareData(res.data);
      if (promoOverride && res.data.promoStatus && !res.data.promoStatus.valid) {
        showToast(res.data.promoStatus.error, "warning");
        setAppliedPromo("");
      } else if (promoOverride && res.data.promoStatus?.valid) {
        showToast(`Promo ${res.data.promoStatus.promo.code} applied!`, "success");
      }
    } catch {
      // Fallback local computation if network API error
      const latDiff = Math.abs(pickupPoint.lat - dropoffPoint.lat) * 111;
      const lngDiff = Math.abs(pickupPoint.lng - dropoffPoint.lng) * 111;
      const approxDist = Number(Math.max(Math.sqrt(latDiff * latDiff + lngDiff * lngDiff), 1).toFixed(1));

      setFareData({
        distance_km: approxDist,
        options: {
          Bike: { vehicleType: "Bike", icon: "🏍️", totalFare: Math.round(15 + approxDist * 7 * 1.05), etaMins: Math.max(Math.round(approxDist * 1.8), 3) },
          Auto: { vehicleType: "Auto", icon: "🛺", totalFare: Math.round(20 + approxDist * 10 * 1.05), etaMins: Math.max(Math.round(approxDist * 2), 4) },
          Cab: { vehicleType: "Cab", icon: "🚕", totalFare: Math.round(45 + approxDist * 16 * 1.05), etaMins: Math.max(Math.round(approxDist * 1.8), 5) }
        }
      });
    } finally {
      setCalculating(false);
    }
  }, [showToast]);

  const refreshOffers = useCallback(async () => {
    try {
      const res = await api.get("/ride/offers");
      setOffersData(res.data);
      if (res.data?.riderStatus?.walletBalance !== undefined) {
        setWalletBalance(res.data.riderStatus.walletBalance);
      }
    } catch {
      // Ignore if offline
    }
  }, []);

  // 1. Initial connection & check for active ongoing ride (Runs strictly once on mount)
  useEffect(() => {
    if (!user.id) {
      navigate("/login");
      return;
    }

    const handleSocketConnect = () => {
      socket.emit("register_user", { userId: user.id, role: "rider" });
      if (rideMetaRef.current.activeRideId) {
        socket.emit("join_ride_room", { rideId: rideMetaRef.current.activeRideId });
      }
    };

    socket.on("connect", handleSocketConnect);
    socket.connect();
    if (socket.connected) {
      handleSocketConnect();
    }

    api.get("/auth/me").then((res) => {
      if (res.data?.user) {
        const freshUser = res.data.user;
        localStorage.setItem("user", JSON.stringify(freshUser));
        setUser(freshUser);
        const eligible = freshUser.gender === "female" || freshUser.gender === "other";
        if (!eligible) {
          setWomenOnlyMode(false);
        }
      }
    }).catch(() => {});

    api.get("/ride/offers").then((res) => {
      setOffersData(res.data);
      if (res.data?.riderStatus?.walletBalance !== undefined) {
        setWalletBalance(res.data.riderStatus.walletBalance);
      }
    }).catch(() => {});

    // Recover ongoing active ride if page reloaded
    api.get("/ride/active").then((res) => {
      const r = res.data?.activeRide;
      if (r) {
        setViewMode("map");
        setActiveRideId(r._id);
        setRideStatus(r.status);
        setRideOtp(r.otp);
        setShareId(r.shareId);
        setPickup(r.pickupLocation);
        setDropoff(r.dropoffLocation);
        setPickupLabel(r.pickupAddress);
        setDestination(r.dropoffAddress);
        if (r.womenOnlyMode !== undefined) {
          setWomenOnlyMode(Boolean(r.womenOnlyMode));
        }
        if (r.allowFallbackIfNone !== undefined) {
          setAllowFallbackIfNone(r.allowFallbackIfNone !== false);
        }
        if (r.serviceMode) {
          setServiceMode(r.serviceMode);
        }
        if (r.parcelDetails) {
          setParcelDetails((prev) => ({ ...prev, ...r.parcelDetails }));
        }
        if (Array.isArray(r.messages)) {
          setChatMessages(r.messages);
        }
        if (r.endCompletionStatus === "pending_rider") {
          setEndConfirmation({
            status: "pending_rider",
            endOtp: r.endOtp,
            isEarlyDrop: Boolean(r.endIsEarlyDrop),
            distanceRemainingKm: r.endRequestedDistanceKm || 0,
            dropoffAddress: r.dropoffAddress
          });
        } else if (r.endCompletionStatus === "rejected") {
          setEndConfirmation({ status: "rejected", dropoffAddress: r.dropoffAddress });
        } else {
          setEndConfirmation(null);
        }
        if (r.driverId) {
          setDriverInfo({
            driverName: r.driverId.name,
            driverPhone: r.driverId.phone,
            vehicle: r.driverId.vehicleType || r.vehicleType,
            vehicleNumber: r.driverId.vehicleNumber,
            rating: r.driverId.rating,
            verifiedWomanCaptain: Boolean(r.driverId.verifiedWomanCaptain || r.matchedWomanCaptain)
          });
        }
        socket.emit("join_ride_room", { rideId: r._id });
      } else {
        calculateFares(DEFAULT_PICKUP, DEFAULT_DROPOFF);
      }
    }).catch(() => {
      calculateFares(DEFAULT_PICKUP, DEFAULT_DROPOFF);
    });

    // Socket Event Listeners
    socket.on("ride_created", (data) => {
      setActiveRideId(data.rideId);
      setRideOtp(data.otp);
      setShareId(data.shareId);
      if (data.serviceMode) setServiceMode(data.serviceMode);
      if (data.parcelDetails) setParcelDetails((prev) => ({ ...prev, ...data.parcelDetails }));
      setChatMessages([]);
      setRideStatus("requested");
      showToast(
        data.serviceMode === "parcel"
          ? "📦 Parcel delivery requested! Finding nearby captain..."
          : data.womenOnlyMode
          ? "🌸 SheRide request sent! Searching verified women captains..."
          : "Searching for nearby drivers...",
        "info"
      );
    });

    socket.on("sheride_status_update", (data) => {
      setSheRideNotice(data.message || "");
      setSheRideStrictWaiting(data.status === "waiting_strict");
    });

    socket.on("sheride_fallback_notice", (data) => {
      setSheRideNotice(data.message || "");
      setSheRideStrictWaiting(false);
      showToast(data.message || "Expanded search to verified RideConnect captains.", "info");
    });

    socket.on("ride_accepted_update", (data) => {
      setRideStatus("accepted");
      setSheRideNotice("");
      setSheRideStrictWaiting(false);
      setDriverInfo(data);
      if (data.shareId) setShareId(data.shareId);
      playRideJingle();
      showToast(
        data.verifiedWomanCaptain
          ? `🌸 Verified Woman Captain ${data.driverName} is on the way!`
          : `Driver ${data.driverName} is on the way!`,
        "success"
      );
    });

    socket.on("driver_location_update", (data) => {
      setDriverLocation({ lat: data.lat, lng: data.lng, heading: data.heading });
    });

    socket.on("ride_started_update", () => {
      setRideStatus("in_progress");
      showToast("Security OTP verified! Your trip has started.", "success");
    });

    socket.on("ride_completed_update", (data) => {
      setRideStatus("completed");
      setEndConfirmation(null);
      const meta = rideMetaRef.current;
      if (data.updatedRiderStats) {
        setWalletBalance(data.updatedRiderStats.walletBalance);
        setOffersData((prev) =>
          prev ? { ...prev, riderStatus: { ...prev.riderStatus, ...data.updatedRiderStats } } : prev
        );
      } else if (data.paymentMethod === "wallet") {
        setWalletBalance((prev) => Math.max(prev - data.fare, 0));
      }
      setCompletedRideData({
        rideId: data.rideId || meta.activeRideId,
        fare: data.fare,
        originalFare: data.originalFare,
        discountAmount: data.discountAmount,
        streakBonusAwarded: data.streakBonusAwarded,
        fareBreakdown: data.fareBreakdown,
        paymentMethod: data.paymentMethod || meta.paymentMethod,
        transactionId: data.transactionId,
        pickupAddress: data.pickupAddress || meta.pickupLabel,
        dropoffAddress: data.dropoffAddress || meta.destination,
        distanceKm: data.distanceKm,
        serviceMode: data.serviceMode || serviceModeRef.current,
        parcelDetails: data.parcelDetails || null,
        driverName: data.driverName || meta.driverName
      });
      setShowReceipt(true);
      refreshOffers();
    });

    socket.on("ride_cancelled_update", () => {
      setRideStatus("idle");
      setActiveRideId(null);
      setRideOtp(null);
      setShareId(null);
      setDriverInfo(null);
      setDriverLocation(null);
      setChatMessages([]);
      setEndConfirmation(null);
      setSheRideNotice("");
      setSheRideStrictWaiting(false);
      showToast("Ride cancelled.", "info");
    });

    socket.on("end_trip_confirmation_required", (data) => {
      setEndConfirmation({
        status: "pending_rider",
        endOtp: data.endOtp,
        isEarlyDrop: Boolean(data.isEarlyDrop),
        distanceRemainingKm: data.distanceRemainingKm || 0,
        dropoffAddress: data.dropoffAddress
      });
      setSheetCollapsed(false);
      showToast(
        data.isEarlyDrop
          ? "⚠️ Driver requested to end ride before destination — please confirm!"
          : "🏁 Have you reached your destination? Please confirm.",
        "warning"
      );
    });

    socket.on("end_trip_rejected", (data) => {
      setEndConfirmation({
        status: "rejected",
        dropoffAddress: rideMetaRef.current.destination
      });
      showToast(
        data.message || "🛡️ Ride stays active & live tracking continues.",
        "info"
      );
    });

    socket.on("receive_ride_message", ({ rideId: msgRideId, message }) => {
      if (!message) return;
      if (rideMetaRef.current.activeRideId && msgRideId && msgRideId !== rideMetaRef.current.activeRideId) {
        return;
      }
      setChatMessages((prev) => {
        if (prev.some((m) => m.id && message.id && m.id === message.id)) return prev;
        return [...prev, message];
      });
    });

    return () => {
      socket.off("connect", handleSocketConnect);
      socket.off("ride_created");
      socket.off("sheride_status_update");
      socket.off("sheride_fallback_notice");
      socket.off("ride_accepted_update");
      socket.off("driver_location_update");
      socket.off("ride_started_update");
      socket.off("ride_completed_update");
      socket.off("ride_cancelled_update");
      socket.off("end_trip_confirmation_required");
      socket.off("end_trip_rejected");
      socket.off("receive_ride_message");
      socket.disconnect();
    };
  }, [user.id, navigate, showToast, calculateFares, refreshOffers]);

  // Fallback status sync every 4s while ride is active in case socket missed an event
  useEffect(() => {
    if (!activeRideId || !["requested", "accepted", "in_progress"].includes(rideStatus)) {
      return;
    }

    const syncRide = async () => {
      try {
        const res = await api.get(`/ride/${activeRideId}`);
        const r = res.data?.ride;
        if (!r) return;

        if (r.status === "completed") {
          setRideStatus("completed");
          setCompletedRideData({
            rideId: r._id,
            fare: r.fare,
            originalFare: r.originalFare || r.fare,
            discountAmount: r.discountAmount || 0,
            fareBreakdown: r.fareBreakdown,
            paymentMethod: r.paymentMethod || "upi",
            transactionId: r.transactionId,
            pickupAddress: r.pickupAddress,
            dropoffAddress: r.dropoffAddress,
            distanceKm: r.distanceKm,
            driverName: r.driverId?.name || "Driver"
          });
          setShowReceipt(true);
          refreshOffers();
        } else if (r.status === "cancelled") {
          setRideStatus("idle");
          setActiveRideId(null);
          setRideOtp(null);
          setDriverInfo(null);
          setDriverLocation(null);
        } else if (r.status !== rideStatus) {
          setRideStatus(r.status);
          if (r.driverId && typeof r.driverId === "object") {
            setDriverInfo({
              driverName: r.driverId.name,
              driverPhone: r.driverId.phone,
              vehicle: r.driverId.vehicleType || r.vehicleType,
              vehicleNumber: r.driverId.vehicleNumber,
              rating: r.driverId.rating,
              verifiedWomanCaptain: Boolean(r.driverId.verifiedWomanCaptain || r.matchedWomanCaptain)
            });
          }
        }
        if (r.status === "in_progress") {
          if (r.endCompletionStatus === "pending_rider") {
            setEndConfirmation({
              status: "pending_rider",
              endOtp: r.endOtp,
              isEarlyDrop: Boolean(r.endIsEarlyDrop),
              distanceRemainingKm: r.endRequestedDistanceKm || 0,
              dropoffAddress: r.dropoffAddress
            });
          } else if (r.endCompletionStatus === "rejected") {
            setEndConfirmation({ status: "rejected", dropoffAddress: r.dropoffAddress });
          }
        }
      } catch {
        // Ignore transient network errors
      }
    };

    const intervalId = setInterval(syncRide, 4000);
    return () => clearInterval(intervalId);
  }, [activeRideId, rideStatus, refreshOffers]);

  // Try fetching live user GPS strictly once on mount
  useEffect(() => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const livePickup = { lat: coords.latitude, lng: coords.longitude };
        setPickup(livePickup);
        setPickupLabel("Your Current Location");
        calculateFares(livePickup, DEFAULT_DROPOFF);
      },
      () => {},
      { enableHighAccuracy: true, timeout: 6000 }
    );
  }, [calculateFares]);

  // Update Route Polyline cleanly only when route endpoints, ride stage, or map view changes
  useEffect(() => {
    if (!isLoaded || viewMode !== "map" || !dropoff) return;
    let cancelled = false;

    const origin = (rideStatus === "accepted" && driverLocRef.current) ? driverLocRef.current : pickup;
    const dest = (rideStatus === "accepted") ? pickup : dropoff;
    const nextKey = `${origin.lat.toFixed(5)},${origin.lng.toFixed(5)}-${dest.lat.toFixed(5)},${dest.lng.toFixed(5)}-${rideStatus}`;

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
            ? { top: 90, right: 60, bottom: 60, left: 550 }
            : { top: 80, right: 40, bottom: 380, left: 40 }
        );
      }
    });

    return () => {
      cancelled = true;
    };
  }, [isLoaded, viewMode, pickup, dropoff, rideStatus]);

  const onPickupPlaceChanged = () => {
    if (!pickupAutocomplete) return;
    const place = pickupAutocomplete.getPlace();
    if (!place.geometry?.location) return;
    const newPickup = {
      lat: place.geometry.location.lat(),
      lng: place.geometry.location.lng()
    };
    setPickup(newPickup);
    setPickupLabel(place.formatted_address || place.name);
    calculateFares(newPickup, dropoff);
  };

  const onDropoffPlaceChanged = () => {
    if (!autocomplete) return;
    const place = autocomplete.getPlace();
    if (!place.geometry?.location) return;
    const newDropoff = {
      lat: place.geometry.location.lat(),
      lng: place.geometry.location.lng()
    };
    setDropoff(newDropoff);
    setDestination(place.formatted_address || place.name);
    calculateFares(pickup, newDropoff);
  };

  const handleBookRide = () => {
    if (!pickupLabel.trim() || !destination.trim()) {
      showToast("Please enter both pickup and drop-off locations.", "warning");
      return;
    }

    const chosenOption = fareData?.options?.[selectedVehicle] || { totalFare: 54 };

    if (paymentMethod === "wallet" && walletBalance < chosenOption.totalFare) {
      showToast(`Insufficient RideConnect Wallet balance (₹${walletBalance}). Please choose UPI or Cash.`, "warning");
      return;
    }

    prepareRideJingle();

    socket.emit("request_ride", {
      riderId: user.id,
      riderName: user.name || "Rider",
      lat: pickup.lat,
      lng: pickup.lng,
      dropoffLat: dropoff.lat,
      dropoffLng: dropoff.lng,
      pickupAddress: pickupLabel,
      dropoffAddress: destination,
      vehicleType: selectedVehicle,
      paymentMethod,
      serviceMode,
      parcelDetails: serviceMode === "parcel" ? parcelDetails : undefined,
      womenOnlyMode: serviceMode === "ride" && canUseSheRide ? womenOnlyMode : false,
      allowFallbackIfNone,
      promoCode: appliedPromo || undefined,
      estimatedFare: chosenOption.totalFare,
      distanceKm: fareData?.distance_km || 3.4
    });

    setChatMessages([]);
    setSheRideNotice("");
    setSheRideStrictWaiting(false);
    setRideStatus("requested");
    const isSheRideActive = serviceMode === "ride" && canUseSheRide && womenOnlyMode;
    showToast(
      serviceMode === "parcel"
        ? "📦 Parcel delivery requested! Finding your nearest captain..."
        : isSheRideActive
        ? "🌸 SheRide requested! Alerting verified women captains..."
        : "Ride requested! Finding your nearest driver...",
      "info"
    );
  };

  const handleApplyPromoCode = (codeToApply) => {
    const clean = (codeToApply || "").trim().toUpperCase();
    setAppliedPromo(clean);
    setPromoInput(clean);
    calculateFares(pickup, dropoff, clean);
  };

  const handleShareTrip = async () => {
    if (!shareId) {
      showToast("Live tracking link generating...", "info");
      return;
    }
    const shareUrl = `${window.location.origin}/track/${shareId}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast(`Live tracking URL copied: ${shareUrl}`, "success");
    } catch {
      window.open(shareUrl, "_blank", "noopener,noreferrer");
    }
  };

  const handleOpenLiveShare = () => {
    if (!shareId) {
      showToast("Live tracking link generating...", "info");
      return;
    }
    const shareUrl = `${window.location.origin}/track/${shareId}`;
    window.open(shareUrl, "_blank", "noopener,noreferrer");
  };

  const handleLogout = () => {
    localStorage.clear();
    navigate("/login");
  };

  const handleStartBooking = ({
    dropoff: nextDropoff,
    destination: nextDest,
    vehicleType,
    promoCode,
    serviceMode: nextMode,
    parcelCategory
  } = {}) => {
    const targetDropoff = nextDropoff || dropoff;
    if (nextDropoff) setDropoff(nextDropoff);
    if (nextDest) setDestination(nextDest);
    if (vehicleType) setSelectedVehicle(vehicleType);
    const resolvedMode = nextMode || "ride";
    setServiceMode(resolvedMode);
    if (parcelCategory) {
      setParcelDetails((prev) => ({ ...prev, category: parcelCategory }));
    }
    if (promoCode) {
      setAppliedPromo(promoCode);
      setPromoInput(promoCode);
    }
    setViewMode("map");
    calculateFares(pickup, targetDropoff, promoCode !== undefined ? promoCode : undefined, resolvedMode);
  };

  const handleSendChatMessage = (text) => {
    if (!activeRideId) return;
    socket.emit("send_ride_message", {
      rideId: activeRideId,
      senderRole: "rider",
      senderName: user.name || "Rider",
      text
    });
  };

  const handleSwitchServiceMode = (nextMode) => {
    setServiceMode(nextMode);
    if (nextMode === "parcel" && selectedVehicle === "Cab") {
      setSelectedVehicle("Bike");
    }
    calculateFares(pickup, dropoff, undefined, nextMode);
  };

  const handleCancelRide = async () => {
    if (!activeRideId) {
      setRideStatus("idle");
      return;
    }
    try {
      await api.post(`/ride/${activeRideId}/cancel`);
      setRideStatus("idle");
      setActiveRideId(null);
      setRideOtp(null);
      setShareId(null);
      setDriverInfo(null);
      setDriverLocation(null);
      setSheRideNotice("");
      setSheRideStrictWaiting(false);
      showToast("Ride cancelled.", "info");
    } catch {
      showToast("Could not cancel ride. Please try again.", "error");
    }
  };

  const handleRespondCompletion = async (action) => {
    if (!activeRideId || respondingCompletion) return;
    setRespondingCompletion(true);
    try {
      const res = await api.post(`/ride/${activeRideId}/respond-completion`, { action });
      if (action === "approve") {
        setEndConfirmation(null);
        const receipt = res.data?.receipt;
        if (receipt) {
          setRideStatus("completed");
          setCompletedRideData({
            rideId: receipt.rideId || activeRideId,
            fare: receipt.fare,
            originalFare: receipt.originalFare,
            discountAmount: receipt.discountAmount,
            streakBonusAwarded: receipt.streakBonusAwarded,
            fareBreakdown: receipt.fareBreakdown,
            paymentMethod: receipt.paymentMethod || paymentMethod,
            transactionId: receipt.transactionId,
            pickupAddress: receipt.pickupAddress || pickupLabel,
            dropoffAddress: receipt.dropoffAddress || destination,
            distanceKm: receipt.distanceKm,
            serviceMode: receipt.serviceMode || serviceMode,
            parcelDetails: receipt.parcelDetails || null,
            driverName: receipt.driverName || driverInfo?.driverName
          });
          setShowReceipt(true);
          refreshOffers();
        }
      } else {
        setEndConfirmation({ status: "rejected", dropoffAddress: destination });
        showToast("🛡️ Ride stays active & live tracking URL keeps running!", "info");
      }
    } catch {
      showToast("Could not update drop-off status. Try again.", "error");
    } finally {
      setRespondingCompletion(false);
    }
  };

  const handleCloseReceipt = () => {
    setShowReceipt(false);
    setRideStatus("idle");
    setActiveRideId(null);
    setRideOtp(null);
    setDriverInfo(null);
    setDriverLocation(null);
    setSheetCollapsed(false);
    setViewMode("home");
  };

  const handleDragStart = (clientY) => {
    dragStartYRef.current = clientY;
  };

  const handleDragEnd = (clientY) => {
    if (dragStartYRef.current == null) return;
    const deltaY = clientY - dragStartYRef.current;
    dragStartYRef.current = null;
    if (deltaY > 36) {
      setSheetCollapsed(true);
    } else if (deltaY < -36) {
      setSheetCollapsed(false);
    }
  };

  const toggleSheetCollapsed = () => {
    setSheetCollapsed((prev) => !prev);
  };

  const selectedTier = fareData?.options?.[selectedVehicle];

  return (
    <div className={`rider-page ${viewMode === "home" ? "rider-page-home" : "rider-page-map"}`}>
      {/* TOPBAR */}
      <div className="rider-topbar">
        <div className="topbar-left-group">
          <button type="button" className="rider-logo" onClick={() => setViewMode("home")}>
            Ride<span>Connect</span>
          </button>

          <nav className="topbar-nav-pills" aria-label="View navigation">
            <button
              type="button"
              className={`nav-pill-btn ${viewMode === "home" ? "active" : ""}`}
              onClick={() => setViewMode("home")}
            >
              🏠 Home
            </button>
            <button
              type="button"
              className={`nav-pill-btn ${viewMode === "map" ? "active" : ""}`}
              onClick={() => setViewMode("map")}
            >
              🗺️ {rideStatus === "idle" ? "Book on Map" : "Live Ride"}
            </button>
          </nav>
        </div>

        <div className="topbar-user-cluster">
          <button className="sos-top-btn" onClick={() => setShowSosModal(true)}>
            🚨 SOS
          </button>
          <button
            type="button"
            className="profile-top-pill"
            onClick={() => setShowProfileDrawer(true)}
            aria-label="Open Profile"
          >
            <span className="profile-pill-avatar">
              {user.name?.charAt(0)?.toUpperCase() || "R"}
            </span>
            <span className="profile-pill-name">{user.name?.split(" ")[0] || "Profile"}</span>
            <span className="profile-pill-caret">▾</span>
          </button>
        </div>
      </div>

      {/* VIEW 1: INTERACTIVE HOME HUB */}
      {viewMode === "home" && (
        <RiderHome
          user={user}
          isLoaded={isLoaded}
          offersData={offersData}
          walletBalance={walletBalance}
          appliedPromo={appliedPromo}
          onStartBooking={handleStartBooking}
          onOpenPassModal={() => setShowPassModal(true)}
          onStatusUpdated={(updatedStatus) => {
            setOffersData((prev) => ({ ...(prev || {}), riderStatus: updatedStatus }));
            if (updatedStatus?.walletBalance !== undefined) {
              setWalletBalance(updatedStatus.walletBalance);
            }
            calculateFares(pickup, dropoff);
          }}
        />
      )}

      {/* VIEW 2: LIVE MAP BOOKING & TRACKING */}
      {viewMode === "map" && (
        <>
          <div className="map-shell">
            {isLoaded ? (
              <GoogleMap
                mapContainerClassName="map-container"
                center={driverLocation || pickup}
                zoom={14}
                options={MAP_OPTIONS}
                onLoad={(map) => {
                  mapRef.current = map;
                  if (routePath.length > 0) {
                    const isDesktop = window.innerWidth >= 960;
                    fitMapToPoints(
                      map,
                      routePath,
                      isDesktop
                        ? { top: 90, right: 60, bottom: 60, left: 550 }
                        : { top: 80, right: 40, bottom: 380, left: 40 }
                    );
                  }
                }}
              >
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
                    label="🛺"
                  />
                )}
                {routePath.length > 0 && (
                  <>
                    <Polyline
                      key={`halo-${routeKey}`}
                      path={routePath}
                      options={{ strokeColor: "#0A194E", strokeOpacity: 0.22, strokeWeight: 12 }}
                    />
                    <Polyline
                      key={`line-${routeKey}`}
                      path={routePath}
                      options={{ strokeColor: "#0A194E", strokeOpacity: 0.96, strokeWeight: 4 }}
                    />
                  </>
                )}
              </GoogleMap>
            ) : (
              <div className="map-loading">Loading live map...</div>
            )}
          </div>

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
                  toggleSheetCollapsed();
                }}
              >
                {sheetCollapsed ? "⌃ Expand" : "⌄ Hide"}
              </button>
            </div>

            {sheetCollapsed ? (
              <div className="sheet-collapsed-bar" onClick={() => setSheetCollapsed(false)}>
                <div className="scb-info">
                  {rideStatus === "idle" && (
                    <>
                      <strong>📍 {destination || "Select destination"}</strong>
                      <span>
                        {selectedTier ? `₹${selectedTier.totalFare} · ${selectedVehicle}` : "Tap to book"}
                      </span>
                    </>
                  )}
                  {rideStatus === "requested" && (
                    <>
                      <strong>🔍 Searching for drivers...</strong>
                      <span>Tap to view details</span>
                    </>
                  )}
                  {(rideStatus === "accepted" || rideStatus === "in_progress") && (
                    <>
                      <strong>
                        {rideStatus === "accepted"
                          ? `🔒 OTP: ${rideOtp || "4821"} · ${driverInfo?.driverName || "Driver"}`
                          : `${serviceMode === "parcel" ? "📦 En Route" : "🛺 In Progress"} · ${driverInfo?.driverName || "Driver"}`}
                      </strong>
                      <span>{rideStatus === "accepted" ? "Driver arriving" : "Trip in progress"}</span>
                    </>
                  )}
                </div>
                <span className="scb-expand-pill">Show Card ⌃</span>
              </div>
            ) : (
              <>
        {/* STATE 1: IDLE / BOOKING FORM */}
        {rideStatus === "idle" && (
          <>
            <div className="sheet-heading-row">
              <div className="sheet-heading-cluster">
                <h3 className="sheet-heading">
                  {serviceMode === "parcel" ? "📦 Send Express Parcel" : "Confirm Route & Fare"}
                </h3>
                <div className="sheet-mode-mini" role="tablist" aria-label="Trip Mode">
                  <button
                    type="button"
                    className={serviceMode === "ride" ? "active" : ""}
                    onClick={() => handleSwitchServiceMode("ride")}
                  >
                    🚗 Ride
                  </button>
                  <button
                    type="button"
                    className={serviceMode === "parcel" ? "active parcel" : ""}
                    onClick={() => handleSwitchServiceMode("parcel")}
                  >
                    📦 Parcel
                  </button>
                </div>
                <button
                  type="button"
                  className="perks-pill-btn"
                  onClick={() => setShowPassModal(true)}
                >
                  <span>{offersData?.riderStatus?.loyalty?.badge || "🌱 Explorer"}</span>
                  <span className="streak-mini">· 🔥 {(offersData?.riderStatus?.rideStreak || 0) % 5}/5</span>
                </button>
              </div>
              <button type="button" className="back-home-pill" onClick={() => setViewMode("home")}>
                ← Home
              </button>
            </div>

            <div className="destination-inputs">
              <div className="destination-field">
                <span className="dot dot-pickup"></span>
                {isLoaded && (
                  <Autocomplete
                    onLoad={(auto) => setPickupAutocomplete(auto)}
                    onPlaceChanged={onPickupPlaceChanged}
                    options={{ componentRestrictions: { country: "in" } }}
                  >
                    <input
                      value={pickupLabel}
                      onChange={(e) => setPickupLabel(e.target.value)}
                      placeholder="Set pickup location"
                    />
                  </Autocomplete>
                )}
              </div>

              <div className="destination-field">
                <span className="dot dot-drop"></span>
                {isLoaded && (
                  <Autocomplete
                    onLoad={(auto) => setAutocomplete(auto)}
                    onPlaceChanged={onDropoffPlaceChanged}
                    options={{ componentRestrictions: { country: "in" } }}
                  >
                    <input
                      value={destination}
                      onChange={(e) => setDestination(e.target.value)}
                      placeholder="Enter destination"
                    />
                  </Autocomplete>
                )}
              </div>
            </div>

            {/* FULL-WIDTH PROMO CODE PLATE */}
            <div className="promo-full-plate">
              <span className="promo-plate-icon">🏷️</span>
              <input
                type="text"
                className="promo-plate-input"
                placeholder="Enter promo code (e.g. RIDE20, SAVE25, DAILY15)"
                value={promoInput}
                onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
              />
              {calculating && <span className="mini-spin" title="Calculating..."></span>}
              {appliedPromo ? (
                <button
                  type="button"
                  className="promo-plate-clear"
                  onClick={() => handleApplyPromoCode("")}
                >
                  {appliedPromo} ✕
                </button>
              ) : (
                <button
                  type="button"
                  className="promo-plate-apply"
                  onClick={() => handleApplyPromoCode(promoInput || "RIDE20")}
                >
                  {promoInput ? "Apply" : "Use RIDE20"}
                </button>
              )}
            </div>

            {/* VEHICLE SELECTOR TIERS */}
            {fareData?.options && (
              <div className="vehicle-grid">
                {Object.entries(fareData.options).map(([tierKey, tier]) => {
                  const hasDiscount = tier.discountAmount > 0;
                  return (
                    <button
                      type="button"
                      key={tierKey}
                      className={`vehicle-card ${selectedVehicle === tierKey ? "selected" : ""}`}
                      onClick={() => setSelectedVehicle(tierKey)}
                    >
                      {hasDiscount && (
                        <span className="vehicle-save-badge">
                          {tier.usedFreeRidePass ? "FREE" : `-₹${tier.discountAmount}`}
                        </span>
                      )}
                      <span className="vehicle-icon">{tier.icon || "🛺"}</span>
                      <span className="vehicle-name">{tierKey}</span>
                      <span className="vehicle-eta">{tier.etaMins || 4} min</span>
                      <span className="vehicle-price-row">
                        {hasDiscount && (
                          <del className="vehicle-old-price">₹{tier.originalFare}</del>
                        )}
                        <span className="vehicle-price">
                          {tier.totalFare === 0 ? "FREE" : `₹${tier.totalFare}`}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* PAYMENT METHOD SELECTOR */}
            {selectedTier && (
              <div className="payment-select-section">
                <div className="payment-options-grid">
                  <button
                    type="button"
                    className={`payment-option-chip ${paymentMethod === "upi" ? "active" : ""}`}
                    onClick={() => setPaymentMethod("upi")}
                  >
                    <span className="pay-icon">📱</span>
                    <span>UPI / QR</span>
                  </button>
                  <button
                    type="button"
                    className={`payment-option-chip ${paymentMethod === "wallet" ? "active" : ""}`}
                    onClick={() => setPaymentMethod("wallet")}
                  >
                    <span className="pay-icon">👛</span>
                    <span>Wallet (₹{walletBalance})</span>
                  </button>
                  <button
                    type="button"
                    className={`payment-option-chip ${paymentMethod === "cash" ? "active" : ""}`}
                    onClick={() => setPaymentMethod("cash")}
                  >
                    <span className="pay-icon">💵</span>
                    <span>Cash</span>
                  </button>
                </div>

                {/* SHERIDE (WOMEN RIDERS ONLY) OR EXPRESS PARCEL PLATE */}
                {serviceMode === "parcel" ? (
                  <div className="parcel-details-plate">
                    <div className="parcel-cat-pills">
                      {["Documents", "Keys", "Food / Tiffin", "Box / Package"].map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          className={`parcel-cat-chip ${parcelDetails.category === cat ? "active" : ""}`}
                          onClick={() => setParcelDetails((prev) => ({ ...prev, category: cat }))}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                    <div className="parcel-recipient-row">
                      <input
                        type="text"
                        placeholder="Recipient name"
                        value={parcelDetails.recipientName}
                        onChange={(e) =>
                          setParcelDetails((prev) => ({ ...prev, recipientName: e.target.value }))
                        }
                      />
                      <input
                        type="tel"
                        placeholder="Recipient phone (optional)"
                        value={parcelDetails.recipientPhone}
                        onChange={(e) =>
                          setParcelDetails((prev) => ({ ...prev, recipientPhone: e.target.value }))
                        }
                      />
                    </div>
                  </div>
                ) : canUseSheRide ? (
                  <div className={`sheride-toggle-plate ${womenOnlyMode ? "active" : ""}`}>
                    <button
                      type="button"
                      className="sheride-main-toggle"
                      onClick={() => setWomenOnlyMode((prev) => !prev)}
                    >
                      <span className="sheride-label">
                        <span>🌸</span>
                        <span>
                          <strong>SheRide Mode</strong>
                          <small>Prefer verified women captains</small>
                        </span>
                      </span>
                      <span className={`sheride-switch ${womenOnlyMode ? "on" : ""}`}>
                        <span className="sheride-knob"></span>
                      </span>
                    </button>

                    {womenOnlyMode && (
                      <label className="sheride-fallback-row">
                        <input
                          type="checkbox"
                          checked={allowFallbackIfNone}
                          onChange={(e) => setAllowFallbackIfNone(e.target.checked)}
                        />
                        <span>Fallback to verified captains if none nearby</span>
                      </label>
                    )}
                  </div>
                ) : null}
              </div>
            )}

            {selectedTier && (
              <div className="fare-bar">
                <div className="fare-meta">
                  <div className="fare-price-cluster">
                    <strong>{selectedTier.totalFare === 0 ? "FREE" : `₹${selectedTier.totalFare}`}</strong>
                    {selectedTier.discountAmount > 0 && (
                      <>
                        <del className="fare-old">₹{selectedTier.originalFare}</del>
                        <span className="fare-saved-pill">Save ₹{selectedTier.discountAmount}</span>
                      </>
                    )}
                  </div>
                  <span>({fareData.distance_km} km · {selectedTier.etaMins} mins away)</span>
                </div>
                <button className="book-btn" onClick={handleBookRide}>
                  {serviceMode === "parcel" ? `Send Parcel via ${selectedVehicle}` : `Request ${selectedVehicle}`} <span>→</span>
                </button>
              </div>
            )}
          </>
        )}

        {/* STATE 2: SEARCHING FOR DRIVER */}
        {rideStatus === "requested" && (
          <div className="searching-container">
            <div className={`searching-radar ${womenOnlyMode ? "sheride-radar" : ""}`}>
              <div className="radar-circle"></div>
              <div className="radar-circle"></div>
              <span className="radar-icon">{womenOnlyMode ? "🌸" : "🛺"}</span>
            </div>
            <h3>
              {womenOnlyMode ? "Matching SheRide Woman Captain..." : "Connecting to nearest drivers..."}
            </h3>
            <p>
              {sheRideNotice ||
                (womenOnlyMode
                  ? "Priority alerting verified women captains in your pickup zone."
                  : "Drivers in your dispatch zone have been alerted.")}
            </p>
            {sheRideStrictWaiting && activeRideId && (
              <button
                type="button"
                className="sheride-expand-btn"
                onClick={() => {
                  setAllowFallbackIfNone(true);
                  socket.emit("expand_sheride_fallback", { rideId: activeRideId });
                }}
              >
                Expand to All Verified Captains →
              </button>
            )}
            <div className="share-trip-box">
              <button className="share-link-btn-alt" onClick={handleShareTrip}>
                📋 Copy Live Link
              </button>
              <button type="button" className="open-track-btn-alt" onClick={handleOpenLiveShare}>
                ↗ Open Tracker
              </button>
              <button type="button" className="cancel-ride-link-btn" onClick={handleCancelRide}>
                ✕ Cancel Ride
              </button>
            </div>
          </div>
        )}

        {/* STATE 3: ACCEPTED / DRIVER ON WAY / IN PROGRESS */}
        {(rideStatus === "accepted" || rideStatus === "in_progress") && driverInfo && (
          <div className="active-ride-panel">
            {/* 4-Digit Security OTP Banner (only shown before trip starts) */}
            {rideStatus === "accepted" && (
              <div className="otp-security-card">
                <div className="otp-label">
                  <span>
                    {serviceMode === "parcel" ? "📦 SENDER PICKUP OTP" : "🔒 START-TRIP SECURITY CODE"}
                  </span>
                  <small>
                    {serviceMode === "parcel"
                      ? "Give this PIN to captain at parcel handover"
                      : "Give this 4-digit code to your driver"}
                  </small>
                </div>
                <div className="otp-digits-box">
                  {String(rideOtp || "4821").split("").map((digit, idx) => (
                    <span key={idx} className="otp-digit">{digit}</span>
                  ))}
                </div>
              </div>
            )}

            {/* Parcel Receiver Drop-Off Delivery PIN */}
            {serviceMode === "parcel" && parcelDetails?.deliveryPin && (
              <div className="parcel-pin-banner">
                <div>
                  <strong>🏁 Receiver Drop-off PIN</strong>
                  <small>
                    Share with {parcelDetails.recipientName || "recipient"} ({parcelDetails.category})
                  </small>
                </div>
                <span className="parcel-pin-code">{parcelDetails.deliveryPin}</span>
              </div>
            )}

            {/* Status Pill */}
            <div className="ride-status-pill">
              <span className="live-indicator"></span>
              {serviceMode === "parcel"
                ? rideStatus === "accepted"
                  ? "Captain Arriving for Parcel Pickup"
                  : "Parcel En Route to Receiver"
                : rideStatus === "accepted"
                ? "Driver Arriving at Pickup"
                : "Trip in Progress to Destination"}
            </div>

            {/* Driver Profile Card */}
            <div className={`driver-profile-card ${driverInfo.verifiedWomanCaptain ? "woman-captain-card" : ""}`}>
              <div className={`driver-avatar-circle ${driverInfo.verifiedWomanCaptain ? "woman-avatar" : ""}`}>
                {driverInfo.driverName?.charAt(0) || "D"}
              </div>
              <div className="driver-info-meta">
                <div className="driver-name-row">
                  <h4>{driverInfo.driverName}</h4>
                  <span className="driver-star-badge">★ {driverInfo.rating || 4.8}</span>
                  {driverInfo.verifiedWomanCaptain && (
                    <span className="woman-captain-badge">🌸 Verified Woman Captain</span>
                  )}
                </div>
                <p className="vehicle-desc">
                  {driverInfo.vehicle || "Auto"} · {driverInfo.vehicleNumber || "PB 11 AT 4521"}
                </p>
                <div className="active-pay-badge">
                  <span>Payment: </span>
                  <strong>{paymentMethod === "upi" ? "📱 UPI / QR" : paymentMethod === "wallet" ? "👛 RideConnect Wallet" : "💵 Cash"}</strong>
                </div>
                <p className="driver-phone">🔒 {maskPhone(driverInfo.driverPhone)} · Protected</p>
              </div>
              <div className="eta-badge">
                <span className="eta-number">{driverInfo.etaMins || 4}</span>
                <span className="eta-text">min</span>
              </div>
            </div>

            {/* Privacy-First Live Chat */}
            <RideChatBox
              messages={chatMessages}
              currentRole="rider"
              peerName={driverInfo.driverName?.split(" ")[0] || "Captain"}
              onSendMessage={handleSendChatMessage}
            />

            {/* Permanent Drop-Off / Early-End Confirmation Card during active trip */}
            {rideStatus === "in_progress" && serviceMode !== "parcel" && (
              <div
                className={`dropoff-guard-card ${
                  endConfirmation?.status === "pending_rider" && endConfirmation.isEarlyDrop
                    ? "is-early"
                    : endConfirmation?.status === "rejected"
                    ? "is-rejected"
                    : ""
                }`}
              >
                <div className="dgc-top">
                  <div>
                    <strong>
                      {endConfirmation?.status === "pending_rider" && endConfirmation.isEarlyDrop
                        ? "⚠️ Why are you leaving before destination?"
                        : "🏁 Have you reached your desired location?"}
                    </strong>
                    <small>
                      {endConfirmation?.status === "pending_rider" && endConfirmation.isEarlyDrop
                        ? `Captain tried to end ~${endConfirmation.distanceRemainingKm} km before ${endConfirmation.dropoffAddress || destination}.`
                        : endConfirmation?.status === "rejected"
                        ? "🛡️ Ride & live tracking URL stay ACTIVE. Continue to your destination."
                        : `Destination: ${destination}`}
                    </small>
                  </div>
                  {endConfirmation?.status === "pending_rider" && endConfirmation.endOtp && (
                    <div className="dgc-otp-pill">
                      <span>DROP OTP</span>
                      <strong>{endConfirmation.endOtp}</strong>
                    </div>
                  )}
                </div>

                <div className="dgc-actions">
                  <button
                    type="button"
                    className="dgc-btn-approve"
                    disabled={respondingCompletion}
                    onClick={() => handleRespondCompletion("approve")}
                  >
                    {endConfirmation?.status === "pending_rider" && endConfirmation.isEarlyDrop
                      ? "✓ I want to leave here only"
                      : "✓ Yes, reached destination"}
                  </button>
                  <button
                    type="button"
                    className="dgc-btn-reject"
                    disabled={respondingCompletion}
                    onClick={() => handleRespondCompletion("reject")}
                  >
                    {endConfirmation?.status === "pending_rider" && endConfirmation.isEarlyDrop
                      ? "🚨 Driver did not drop me at destination"
                      : "🛡️ No, not dropped at destination"}
                  </button>
                </div>
              </div>
            )}

            {/* Live Share & Safety Actions */}
            <div className="live-action-buttons">
              <button className="live-share-btn" onClick={handleShareTrip}>
                📋 Copy Live Link
              </button>
              <button type="button" className="open-track-pill-btn" onClick={handleOpenLiveShare} title="Open Live Tracker in New Tab">
                ↗ Open
              </button>
              <button className="sos-action-btn" onClick={() => setShowSosModal(true)}>
                🚨 SOS
              </button>
            </div>
            {rideStatus === "accepted" && (
              <button type="button" className="cancel-active-ride-btn" onClick={handleCancelRide}>
                ✕ Cancel Ride
              </button>
            )}
          </div>
        )}
              </>
            )}
          </div>
        </>
      )}

      {/* DIGITAL INVOICE & RATING MODAL */}
      {showReceipt && (
        <ReceiptModal
          rideData={completedRideData}
          onClose={handleCloseReceipt}
        />
      )}

      {/* RIDEPASS, LOYALTY & PROMO OFFERS MODAL */}
      {showPassModal && (
        <PassModal
          offersData={offersData}
          appliedPromo={appliedPromo}
          onApplyPromo={(code) => handleApplyPromoCode(code)}
          onStatusUpdated={(updatedStatus) => {
            setOffersData((prev) => ({ ...(prev || {}), riderStatus: updatedStatus }));
            if (updatedStatus?.walletBalance !== undefined) {
              setWalletBalance(updatedStatus.walletBalance);
            }
            calculateFares(pickup, dropoff);
          }}
          onClose={() => setShowPassModal(false)}
        />
      )}

      {/* PROFILE DRAWER */}
      {showProfileDrawer && (
        <ProfileDrawer
          user={user}
          offersData={offersData}
          walletBalance={walletBalance}
          onOpenPassModal={() => setShowPassModal(true)}
          onOpenSosModal={() => setShowSosModal(true)}
          onWalletUpdated={(newBal) => {
            setWalletBalance(newBal);
            setOffersData((prev) =>
              prev ? { ...prev, riderStatus: { ...prev.riderStatus, walletBalance: newBal } } : prev
            );
          }}
          onUserUpdated={(updatedUser) => {
            setUser(updatedUser);
            const eligible = updatedUser.gender === "female" || updatedUser.gender === "other";
            setWomenOnlyMode(Boolean(eligible && updatedUser.womenOnlyPreferred));
          }}
          onLogout={handleLogout}
          onClose={() => setShowProfileDrawer(false)}
        />
      )}

      {/* SOS HELPLINE MODAL */}
      {showSosModal && (
        <div className="sos-overlay">
          <div className="sos-card">
            <h3>🚨 24x7 Emergency Safety Helpline</h3>
            <p>Immediate emergency response for every RideConnect trip:</p>
            <div className="sos-actions">
              <a href="tel:112" className="sos-call-btn sos-police">
                📞 Call Police (112)
              </a>
              <a href="tel:108" className="sos-call-btn sos-medical">
                🚑 Call Emergency Medical Helpline (108)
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
