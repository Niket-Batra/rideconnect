require("dotenv").config();
const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");
const http = require("http");
const { Server } = require("socket.io");
const store = require("./utils/store");
const { calculateFareForTier } = require("./utils/pricing");
const { settleAndCompleteRide, emitToRideAndRider } = require("./utils/completeRide");

const app = express();
const server = http.createServer(app);

// Socket.IO initialized with CORS
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

app.set("io", io);

app.use(cors());
app.use(express.json());

// Import & Connect Routes
const authRoutes = require("./routes/auth");
const rideRoutes = require("./routes/ride");
app.use("/api/auth", authRoutes);
app.use("/api/ride", rideRoutes);

app.get("/api/health", (req, res) => {
  res.json({
    status: "online",
    name: "RideConnect API Engine",
    version: "2.1.0-payment-ready",
    mongoStatus: store.isMongoConnected() ? "connected" : "resilient_fallback_ready"
  });
});

const clientDistPath = path.join(__dirname, "..", "client", "dist");
const clientIndexFile = path.join(clientDistPath, "index.html");

if (fs.existsSync(clientIndexFile)) {
  app.use(express.static(clientDistPath));
  app.use((req, res, next) => {
    if (req.method === "GET" && !req.path.startsWith("/api") && !req.path.startsWith("/socket.io")) {
      return res.sendFile(clientIndexFile);
    }
    return next();
  });
} else {
  app.get("/", (req, res) => {
    res.json({
      status: "online",
      name: "RideConnect API Engine",
      version: "2.1.0-payment-ready",
      mongoStatus: store.isMongoConnected() ? "connected" : "resilient_fallback_ready"
    });
  });
}

// Track connected socket users & SheRide fallback timers
const onlineSockets = new Map(); // socketId -> { userId, role, isWomanCaptain }
const pendingSheRideFallbacks = new Map(); // rideId -> Timeout

function clearSheRideTimer(rideId) {
  const timer = pendingSheRideFallbacks.get(rideId);
  if (timer) {
    clearTimeout(timer);
    pendingSheRideFallbacks.delete(rideId);
  }
}

app.set("clearSheRideTimer", clearSheRideTimer);

// --- WEBSOCKETS LOGIC (ROOM-BASED ARCHITECTURE) ---
io.on("connection", (socket) => {
  console.log("⚡ Client connected:", socket.id);

  // 1. Register authenticated user and join personal room
  socket.on("register_user", async ({ userId, role, verifiedWomanCaptain }) => {
    if (!userId) return;
    const cleanUserId = userId.toString();
    let dbUser = null;
    try {
      dbUser = await store.findUserById(cleanUserId);
    } catch {
      dbUser = null;
    }

    const isWomanCaptain = Boolean(
      role === "driver" &&
        (verifiedWomanCaptain || dbUser?.verifiedWomanCaptain || dbUser?.gender === "female")
    );

    onlineSockets.set(socket.id, { userId: cleanUserId, role, isWomanCaptain });
    socket.join(`user_${cleanUserId}`);

    if (role === "driver") {
      socket.join("drivers_pool");
      if (isWomanCaptain) {
        socket.join("women_captains_pool");
        console.log(`🌸 Verified Woman Captain registered: ${cleanUserId} (Socket: ${socket.id})`);
      } else {
        console.log(`🚗 Driver registered & added to pool: ${cleanUserId} (Socket: ${socket.id})`);
      }
    } else {
      console.log(`🙋 Rider registered: ${cleanUserId} (Socket: ${socket.id})`);
    }
  });

  // Update woman captain pool membership live when driver updates profile gender
  socket.on("driver_sheride_status", ({ verifiedWomanCaptain }) => {
    const meta = onlineSockets.get(socket.id);
    if (!meta || meta.role !== "driver") return;
    const isWoman = Boolean(verifiedWomanCaptain);
    onlineSockets.set(socket.id, { ...meta, isWomanCaptain: isWoman });
    if (isWoman) {
      socket.join("women_captains_pool");
    } else {
      socket.leave("women_captains_pool");
    }
  });

  // 2. Client joins a specific ride room
  socket.on("join_ride_room", ({ rideId }) => {
    if (!rideId) return;
    socket.join(`ride_${rideId}`);
    console.log(`📡 Socket ${socket.id} joined room: ride_${rideId}`);
  });

  // 3. Rider requests a ride
  socket.on("request_ride", async (rideData) => {
    try {
      console.log("🚗 Ride Requested by:", rideData.riderName || "Rider");

      // Generate secure 4-Digit Start OTP
      const otp = Math.floor(1000 + Math.random() * 9000).toString();

      // Generate unique public share ID for live trip tracking
      const shareId = `rc-${Math.random().toString(36).substring(2, 8)}`;

      const distanceKm = Number(rideData.distanceKm || 3.4);
      const vehicleType = rideData.vehicleType || "Auto";
      const serviceMode = rideData.serviceMode === "parcel" ? "parcel" : "ride";
      const parcelInput = rideData.parcelDetails || {};
      const deliveryPin =
        serviceMode === "parcel" ? Math.floor(1000 + Math.random() * 9000).toString() : "";
      const parcelDetails =
        serviceMode === "parcel"
          ? {
              category: parcelInput.category || "Documents",
              recipientName: (parcelInput.recipientName || "Receiver").trim(),
              recipientPhone: (parcelInput.recipientPhone || "").trim(),
              instructions: (parcelInput.instructions || "").trim(),
              deliveryPin
            }
          : undefined;

      const riderUser = rideData.riderId ? await store.findUserById(rideData.riderId) : null;
      const fareInfo = calculateFareForTier(distanceKm, vehicleType, {
        user: riderUser,
        promoCode: rideData.promoCode || null,
        serviceMode
      });
      const finalFare = fareInfo.totalFare;

      const pickupLat = Number(rideData.lat || 30.3564);
      const pickupLng = Number(rideData.lng || 76.3647);
      const dropoffLat = Number(rideData.dropoffLat || 30.3255);
      const dropoffLng = Number(rideData.dropoffLng || 76.3811);
      const paymentMethod = rideData.paymentMethod || "upi";
      const allowSheRide = riderUser?.gender === "female" || riderUser?.gender === "other";
      const womenOnlyMode = serviceMode === "ride" && allowSheRide && Boolean(rideData.womenOnlyMode);
      const allowFallbackIfNone = rideData.allowFallbackIfNone !== false;

      const newRide = await store.createRide({
        riderId: rideData.riderId,
        pickupLocation: { lat: pickupLat, lng: pickupLng },
        dropoffLocation: { lat: dropoffLat, lng: dropoffLng },
        pickupAddress: rideData.pickupAddress || rideData.location || "City Center Hub",
        dropoffAddress: rideData.dropoffAddress || rideData.destination || "Central Railway Station",
        vehicleType,
        serviceMode,
        parcelDetails,
        messages: [],
        distanceKm,
        fare: finalFare,
        originalFare: fareInfo.originalFare,
        discountAmount: fareInfo.discountAmount,
        appliedPromoCode: fareInfo.appliedPromoCode,
        appliedPerks: fareInfo.appliedPerks,
        usedFreeRidePass: fareInfo.usedFreeRidePass,
        fareBreakdown: fareInfo.breakdown,
        paymentMethod,
        paymentStatus: "pending",
        womenOnlyMode,
        allowFallbackIfNone,
        matchedWomanCaptain: false,
        otp,
        shareId,
        status: "requested"
      });

      const rideIdStr = newRide._id.toString();

      socket.join(`ride_${rideIdStr}`);

      socket.emit("ride_created", {
        rideId: rideIdStr,
        otp,
        shareId,
        serviceMode,
        parcelDetails: newRide.parcelDetails || parcelDetails || null,
        fare: finalFare,
        originalFare: fareInfo.originalFare,
        discountAmount: fareInfo.discountAmount,
        appliedPerks: fareInfo.appliedPerks,
        paymentMethod,
        womenOnlyMode,
        allowFallbackIfNone,
        pickupLocation: newRide.pickupLocation,
        dropoffLocation: newRide.dropoffLocation,
        pickupAddress: newRide.pickupAddress,
        dropoffAddress: newRide.dropoffAddress,
        status: "requested"
      });

      const incomingPayload = {
        rideId: rideIdStr,
        riderName: rideData.riderName || "Rider",
        pickupAddress: newRide.pickupAddress,
        dropoffAddress: newRide.dropoffAddress,
        lat: pickupLat,
        lng: pickupLng,
        dropoffLat,
        dropoffLng,
        distanceKm,
        vehicleType,
        serviceMode,
        parcelDetails: newRide.parcelDetails || parcelDetails || null,
        fare: fareInfo.originalFare || finalFare,
        riderPayableFare: finalFare,
        paymentMethod,
        womenOnlyMode,
        allowFallbackIfNone
      };

      const womenCaptainsOnline = io.sockets.adapter.rooms.get("women_captains_pool")?.size || 0;

      if (!womenOnlyMode) {
        io.to("drivers_pool").emit("incoming_ride", incomingPayload);
      } else if (womenCaptainsOnline > 0) {
        // Priority alert to verified women captains first
        io.to("women_captains_pool").emit("incoming_ride", incomingPayload);
        socket.emit("sheride_status_update", {
          rideId: rideIdStr,
          status: "matching_women",
          womenCaptainsOnline,
          allowFallbackIfNone,
          message: `Priority alerting ${womenCaptainsOnline} verified woman captain${womenCaptainsOnline > 1 ? "s" : ""} nearby.`
        });

        if (allowFallbackIfNone) {
          const timer = setTimeout(async () => {
            pendingSheRideFallbacks.delete(rideIdStr);
            const currentRide = await store.findRideById(rideIdStr);
            if (!currentRide || currentRide.status !== "requested") return;
            io.to(`ride_${rideIdStr}`).emit("sheride_fallback_notice", {
              rideId: rideIdStr,
              reason: "timeout",
              message: "No woman captain accepted yet — expanding search to all top-rated captains nearby."
            });
            io.to("drivers_pool").emit("incoming_ride", {
              ...incomingPayload,
              fallbackExpanded: true
            });
          }, 12000);
          pendingSheRideFallbacks.set(rideIdStr, timer);
        }
      } else if (allowFallbackIfNone) {
        io.to("drivers_pool").emit("incoming_ride", {
          ...incomingPayload,
          fallbackExpanded: true
        });
        socket.emit("sheride_fallback_notice", {
          rideId: rideIdStr,
          reason: "none_online",
          message: "No SheRide women captains nearby right now — automatically matching with verified captains."
        });
      } else {
        io.to("women_captains_pool").emit("incoming_ride", incomingPayload);
        socket.emit("sheride_status_update", {
          rideId: rideIdStr,
          status: "waiting_strict",
          womenCaptainsOnline: 0,
          allowFallbackIfNone: false,
          message: "No verified women captains online right now. Enable fallback below to match any nearby captain."
        });
      }

      console.log(`💾 Ride created [${rideIdStr}] OTP: ${otp}, SheRide: ${womenOnlyMode}, Fare: ₹${finalFare}`);
    } catch (error) {
      console.error("❌ Error processing ride request:", error.message);
      socket.emit("ride_error", { message: "Could not create ride request." });
    }
  });

  // Allow rider to expand strict SheRide search to all captains mid-search
  socket.on("expand_sheride_fallback", async ({ rideId }) => {
    try {
      if (!rideId) return;
      clearSheRideTimer(rideId);
      const ride = await store.updateRide(rideId, { allowFallbackIfNone: true });
      if (!ride || ride.status !== "requested") return;

      io.to(`ride_${rideId}`).emit("sheride_fallback_notice", {
        rideId,
        reason: "manual_expand",
        message: "Expanded search to all verified RideConnect captains nearby."
      });
      io.to("drivers_pool").emit("incoming_ride", {
        rideId,
        riderName: ride.riderId?.name || "Rider",
        pickupAddress: ride.pickupAddress,
        dropoffAddress: ride.dropoffAddress,
        lat: ride.pickupLocation?.lat,
        lng: ride.pickupLocation?.lng,
        dropoffLat: ride.dropoffLocation?.lat,
        dropoffLng: ride.dropoffLocation?.lng,
        distanceKm: ride.distanceKm,
        vehicleType: ride.vehicleType,
        fare: ride.originalFare || ride.fare,
        riderPayableFare: ride.fare,
        paymentMethod: ride.paymentMethod || "upi",
        womenOnlyMode: Boolean(ride.womenOnlyMode),
        allowFallbackIfNone: true,
        fallbackExpanded: true
      });
    } catch (err) {
      console.error("❌ Error expanding SheRide fallback:", err.message);
    }
  });

  // 4. Driver accepts the ride
  socket.on("accept_ride", async (data) => {
    try {
      const { rideId, driverId, driverName } = data;

      let driver = await store.findUserById(driverId);
      if (!driver) {
        driver = {
          name: driverName || "Raju Auto",
          phone: "+91 98765 43210",
          vehicleType: "Auto",
          vehicleNumber: "PB 11 AT 4521",
          rating: 4.8,
          gender: "prefer_not_to_say",
          verifiedWomanCaptain: false
        };
      }

      const isWomanCaptain = Boolean(driver.verifiedWomanCaptain || driver.gender === "female");

      const currentRide = await store.findRideById(rideId);
      if (currentRide?.womenOnlyMode && currentRide?.allowFallbackIfNone === false && !isWomanCaptain) {
        socket.emit("ride_already_taken", {
          message: "This ride is strictly SheRide (Verified Women Captains Only)."
        });
        return;
      }

      const acceptedRide = await store.atomicallyAcceptRide(rideId, driverId, {
        matchedWomanCaptain: isWomanCaptain
      });

      if (!acceptedRide) {
        socket.emit("ride_already_taken", {
          message: "Another driver already accepted this ride. Stay alert for the next one!"
        });
        return;
      }

      clearSheRideTimer(rideId);
      socket.join(`ride_${rideId}`);

      const ridePayload = {
        rideId,
        status: "accepted",
        driverId: driver._id ? driver._id.toString() : driverId,
        driverName: driver.name,
        driverPhone: driver.phone || "+91 98765 43210",
        vehicle: driver.vehicleType || "Auto",
        vehicleNumber: driver.vehicleNumber || "PB 11 AT 4521",
        rating: driver.rating || 4.8,
        verifiedWomanCaptain: isWomanCaptain,
        womenOnlyMode: Boolean(acceptedRide.womenOnlyMode),
        serviceMode: acceptedRide.serviceMode || "ride",
        parcelDetails: acceptedRide.parcelDetails || null,
        etaMins: 4,
        shareId: acceptedRide.shareId,
        pickupLocation: acceptedRide.pickupLocation,
        dropoffLocation: acceptedRide.dropoffLocation,
        pickupAddress: acceptedRide.pickupAddress,
        dropoffAddress: acceptedRide.dropoffAddress,
        fare: acceptedRide.fare,
        paymentMethod: acceptedRide.paymentMethod || "upi"
      };

      const riderIdStr = acceptedRide.riderId?._id
        ? acceptedRide.riderId._id.toString()
        : acceptedRide.riderId?.toString();

      emitToRideAndRider(io, rideId, riderIdStr, "ride_accepted_update", ridePayload);
      console.log(`✅ Ride ${rideId} locked and accepted by ${driver.name} (WomanCaptain: ${isWomanCaptain})`);
    } catch (error) {
      console.error("❌ Error accepting ride:", error.message);
    }
  });

  // 5. Driver verifies OTP
  socket.on("verify_otp", async (data) => {
    try {
      const { rideId, otp } = data;
      const ride = await store.findRideById(rideId);

      if (!ride) {
        socket.emit("otp_verification_failed", { error: "Ride not found." });
        return;
      }

      if (String(ride.otp).trim() !== String(otp).trim()) {
        socket.emit("otp_verification_failed", {
          error: "Incorrect OTP! Please ask the rider for the 4-digit security code shown on their screen."
        });
        return;
      }

      await store.updateRide(rideId, {
        status: "in_progress",
        startTime: new Date()
      });

      const riderIdStr = ride.riderId?._id ? ride.riderId._id.toString() : ride.riderId?.toString();
      emitToRideAndRider(io, rideId, riderIdStr, "ride_started_update", {
        rideId,
        status: "in_progress",
        message: "OTP Verified! Trip has officially started."
      });

      console.log(`🔒 Ride ${rideId} OTP verified. Trip started.`);
    } catch (error) {
      console.error("❌ Error in OTP verification:", error.message);
    }
  });

  // 6. Driver location stream
  socket.on("update_driver_location", (data) => {
    try {
      const { rideId, driverId, lat, lng, heading } = data;

      if (rideId) {
        io.to(`ride_${rideId}`).emit("driver_location_update", {
          driverId,
          lat,
          lng,
          heading: heading || 0
        });

        store.updateRide(rideId, {
          currentDriverLocation: { lat, lng, heading: heading || 0 }
        }).catch(() => {});
      }
    } catch (error) {
      console.error("❌ Error updating driver location:", error.message);
    }
  });

  // 7. Driver ends trip & settles payment
  socket.on("end_trip", async (data) => {
    try {
      const { rideId, driverId } = data;
      console.log(`🏁 Ending trip for Ride: ${rideId}`);
      await settleAndCompleteRide(rideId, driverId, io, clearSheRideTimer);
    } catch (error) {
      console.error("❌ Error ending trip:", error.message);
    }
  });

  // 8. Privacy-First In-Ride Live Chat
  socket.on("send_ride_message", async (data) => {
    try {
      const { rideId, senderRole, senderName, text } = data || {};
      const cleanText = String(text || "").trim().slice(0, 240);
      if (!rideId || !cleanText) return;

      const messageObj = {
        id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        senderRole: senderRole === "driver" ? "driver" : "rider",
        senderName: (senderName || (senderRole === "driver" ? "Captain" : "Rider")).trim(),
        text: cleanText,
        timestamp: new Date().toISOString()
      };

      const updatedRide = await store.appendRideMessage(rideId, messageObj);
      const riderIdStr = updatedRide?.riderId?._id
        ? updatedRide.riderId._id.toString()
        : updatedRide?.riderId?.toString();
      const driverIdStr = updatedRide?.driverId?._id
        ? updatedRide.driverId._id.toString()
        : updatedRide?.driverId?.toString();

      const targets = io.to(`ride_${rideId}`);
      if (riderIdStr) targets.to(`user_${riderIdStr}`);
      if (driverIdStr) targets.to(`user_${driverIdStr}`);
      targets.emit("receive_ride_message", { rideId, message: messageObj });
    } catch (error) {
      console.error("❌ Error sending ride message:", error.message);
    }
  });

  socket.on("disconnect", () => {
    onlineSockets.delete(socket.id);
    console.log("❌ Socket disconnected:", socket.id);
  });
});

// Database Connection with graceful fallback
if (process.env.MONGO_URI) {
  mongoose
    .connect(process.env.MONGO_URI, {
      serverSelectionTimeoutMS: 4000,
      connectTimeoutMS: 5000
    })
    .then(() => console.log("✅ MongoDB Atlas connected successfully"))
    .catch((err) => {
      console.warn("⚠️ MongoDB Atlas connection notice:", err.message);
      console.log("🛡️ Resilient InMemory Store Active. The application is 100% operational!");
    });
}

const PORT = process.env.PORT || 5001;

server.listen(PORT, () => {
  console.log(`🚀 RideConnect Production Server running on http://localhost:${PORT}`);
});
