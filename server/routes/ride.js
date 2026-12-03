// routes/ride.js
const express = require("express");
const router = express.Router();
const {
  calculateDistance,
  calculateAllFares,
  getLoyaltyTier,
  getActivePass,
  validatePromoCode,
  PASS_PLANS,
  PROMO_CODES
} = require("../utils/pricing");
const auth = require("../middleware/authMiddleware");
const store = require("../utils/store");
const { settleAndCompleteRide } = require("../utils/completeRide");

// 1. Calculate Fare API (Protected, applies Membership Pass + Loyalty + Promo discounts)
router.post("/calculate-fare", auth, async (req, res) => {
  try {
    const { pickup, dropoff, promoCode, serviceMode } = req.body;
    const cleanMode = serviceMode === "parcel" ? "parcel" : "ride";

    if (!pickup || !dropoff || pickup.lat == null || dropoff.lat == null) {
      return res.status(400).json({ error: "Valid pickup and dropoff coordinates are required" });
    }

    const user = await store.findUserById(req.user.id);
    const distance = calculateDistance(pickup.lat, pickup.lng, dropoff.lat, dropoff.lng);

    // First compute base Auto fare to check promo minimum threshold if needed
    const baseFares = calculateAllFares(distance, { user, serviceMode: cleanMode });
    let promoResult = null;
    let appliedPromo = null;

    if (promoCode && promoCode.trim()) {
      const check = validatePromoCode(promoCode, baseFares.options.Auto.originalFare);
      if (check.valid) {
        appliedPromo = check.promo.code;
        promoResult = { valid: true, promo: check.promo };
      } else {
        promoResult = { valid: false, error: check.error };
      }
    }

    const fares = appliedPromo
      ? calculateAllFares(distance, { user, promoCode: appliedPromo, serviceMode: cleanMode })
      : baseFares;

    res.status(200).json({
      message: "Fare calculated successfully",
      serviceMode: cleanMode,
      distance_km: distance,
      options: fares.options,
      promoStatus: promoResult,
      loyalty: getLoyaltyTier(user?.completedRides || 0),
      activePass: getActivePass(user),
      estimated_fare: `₹${fares.options.Auto.totalFare}`
    });
  } catch (error) {
    console.error("Fare calculation error:", error);
    res.status(500).json({ error: "Failed to calculate fare" });
  }
});

// 2. Get Membership Plans, Promo Codes & Rider Loyalty Status
router.get("/offers", auth, async (req, res) => {
  try {
    const user = await store.findUserById(req.user.id);
    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    res.status(200).json({
      plans: Object.values(PASS_PLANS),
      promos: Object.values(PROMO_CODES),
      riderStatus: {
        gender: user.gender || "prefer_not_to_say",
        womenOnlyPreferred: Boolean(user.womenOnlyPreferred),
        walletBalance: user.walletBalance ?? 250,
        membership: user.membership || { plan: "none", expiresAt: null, freeRidesRemaining: 0 },
        activePass: getActivePass(user),
        completedRides: user.completedRides || 0,
        rideStreak: user.rideStreak || 0,
        totalSavings: user.totalSavings || 0,
        loyalty: getLoyaltyTier(user.completedRides || 0)
      }
    });
  } catch (error) {
    console.error("Offers fetch error:", error);
    res.status(500).json({ error: "Failed to fetch membership offers" });
  }
});

// 3. Subscribe / Activate Commuter Membership Pass
router.post("/pass/subscribe", auth, async (req, res) => {
  try {
    const { planId, paymentMethod } = req.body;
    const chosenMethod = paymentMethod === "upi" ? "upi" : "wallet";

    const { user, plan } = await store.activateMembershipPass(req.user.id, planId, chosenMethod);

    res.status(200).json({
      message: `${plan.name} activated! Enjoy ${plan.discountPercent}% OFF on every ride.`,
      plan,
      riderStatus: {
        walletBalance: user.walletBalance,
        membership: user.membership,
        activePass: getActivePass(user),
        completedRides: user.completedRides || 0,
        rideStreak: user.rideStreak || 0,
        totalSavings: user.totalSavings || 0,
        loyalty: getLoyaltyTier(user.completedRides || 0)
      }
    });
  } catch (error) {
    console.error("Pass subscription error:", error.message);
    res.status(400).json({ error: error.message || "Could not activate pass" });
  }
});

// 4. Top-Up RideConnect Wallet
router.post("/wallet/topup", auth, async (req, res) => {
  try {
    const amount = Number(req.body.amount || 200);
    if (!amount || amount <= 0 || amount > 5000) {
      return res.status(400).json({ error: "Please enter a valid top-up amount (₹1 - ₹5000)." });
    }

    const user = await store.findUserById(req.user.id);
    if (!user) {
      return res.status(404).json({ error: "User not found." });
    }

    const updatedBalance = (user.walletBalance ?? 0) + amount;
    await store.updateUser(req.user.id, { walletBalance: updatedBalance });

    res.status(200).json({
      message: `₹${amount} added to RideConnect Wallet!`,
      walletBalance: updatedBalance
    });
  } catch (error) {
    res.status(500).json({ error: "Failed to top up wallet." });
  }
});

// 5. Fetch Active Ongoing Ride for the authenticated user (Rider or Driver)
router.get("/active", auth, async (req, res) => {
  try {
    const activeRide = await store.findActiveRideForUser(req.user.id);
    if (!activeRide) {
      return res.status(200).json({ activeRide: null });
    }

    res.status(200).json({ activeRide });
  } catch (error) {
    console.error("Fetch active ride error:", error);
    res.status(500).json({ error: "Failed to fetch active ride" });
  }
});

// 5b. Fetch Past Ride History for My Rides section
router.get("/history", auth, async (req, res) => {
  try {
    const rides = await store.findRideHistoryForUser(req.user.id);
    res.status(200).json({ rides });
  } catch (error) {
    console.error("Fetch ride history error:", error);
    res.status(500).json({ error: "Failed to fetch ride history" });
  }
});

// 6. Process Ride Payment (UPI / Wallet / Cash)
router.post("/:id/pay", auth, async (req, res) => {
  try {
    const { id } = req.params;
    const { paymentMethod } = req.body;

    const validMethods = ["cash", "upi", "wallet"];
    const chosenMethod = validMethods.includes(paymentMethod) ? paymentMethod : "upi";

    const result = await store.processRidePayment(id, chosenMethod);
    if (!result) {
      return res.status(404).json({ error: "Ride not found" });
    }

    const user = await store.findUserById(req.user.id);

    res.status(200).json({
      message: "Payment confirmed successfully!",
      paymentMethod: chosenMethod,
      paymentStatus: "completed",
      transactionId: result.transactionId,
      walletBalance: user ? user.walletBalance : undefined,
      ride: result.ride
    });
  } catch (error) {
    console.error("Payment error:", error);
    res.status(500).json({ error: "Payment processing failed" });
  }
});

// 7. PUBLIC Live Share Tracking Endpoint (No Login Required)
router.get("/track/:shareId", async (req, res) => {
  try {
    const { shareId } = req.params;
    const ride = await store.findRideByShareId(shareId);

    if (!ride) {
      return res.status(404).json({ error: "Live tracking link not found or expired." });
    }

    const publicTrackingData = {
      rideId: ride._id ? ride._id.toString() : ride.id,
      shareId: ride.shareId,
      status: ride.status,
      pickupLocation: ride.pickupLocation,
      dropoffLocation: ride.dropoffLocation,
      pickupAddress: ride.pickupAddress || "Pickup Point",
      dropoffAddress: ride.dropoffAddress || "Drop-off Point",
      vehicleType: ride.vehicleType || "Auto",
      distanceKm: ride.distanceKm || 0,
      fare: ride.fare,
      originalFare: ride.originalFare || ride.fare,
      discountAmount: ride.discountAmount || 0,
      paymentMethod: ride.paymentMethod || "upi",
      paymentStatus: ride.paymentStatus || "pending",
      currentDriverLocation: ride.currentDriverLocation || null,
      driver: ride.driverId
        ? {
            name: ride.driverId.name || "Driver",
            phone: ride.driverId.phone || "+91 98765 43210",
            vehicleType: ride.driverId.vehicleType || ride.vehicleType || "Auto",
            vehicleNumber: ride.driverId.vehicleNumber || "PB 11 AT 4521",
            rating: ride.driverId.rating || 4.8,
            verifiedWomanCaptain: Boolean(ride.driverId.verifiedWomanCaptain || ride.matchedWomanCaptain)
          }
        : null,
      womenOnlyMode: Boolean(ride.womenOnlyMode),
      matchedWomanCaptain: Boolean(ride.matchedWomanCaptain),
      serviceMode: ride.serviceMode || "ride",
      parcelDetails: ride.serviceMode === "parcel"
        ? {
            category: ride.parcelDetails?.category || "Documents",
            recipientName: ride.parcelDetails?.recipientName || "Recipient"
          }
        : null,
      rider: {
        name: ride.riderId ? ride.riderId.name : "Rider"
      },
      startTime: ride.startTime,
      endTime: ride.endTime
    };

    res.status(200).json({ tracking: publicTrackingData });
  } catch (error) {
    console.error("Public track error:", error);
    res.status(500).json({ error: "Failed to retrieve live tracking info" });
  }
});

// 8. Verify 4-Digit Security OTP to Start Trip (Driver Protected)
router.post("/:id/verify-otp", auth, async (req, res) => {
  try {
    const { id } = req.params;
    const { otp } = req.body;

    if (!otp) {
      return res.status(400).json({ error: "4-Digit OTP is required to start the ride." });
    }

    const ride = await store.findRideById(id);
    if (!ride) {
      return res.status(404).json({ error: "Ride not found." });
    }

    if (ride.status !== "accepted") {
      return res.status(400).json({ error: `Ride cannot be started from status: ${ride.status}` });
    }

    if (String(ride.otp).trim() !== String(otp).trim()) {
      return res.status(400).json({ error: "Invalid OTP! Ask the rider for the 4-digit code." });
    }

    const updatedRide = await store.updateRide(id, {
      status: "in_progress",
      startTime: new Date()
    });

    res.status(200).json({
      message: "OTP verified successfully! Trip has started.",
      ride: updatedRide
    });
  } catch (error) {
    console.error("OTP verification error:", error);
    res.status(500).json({ error: "OTP verification failed." });
  }
});

// 9. Submit Post-Ride Rating & Review (Rider Protected)
router.post("/:id/rate", auth, async (req, res) => {
  try {
    const { id } = req.params;
    const { rating, review, feedbackTags } = req.body;

    const parsedRating = Number(rating);
    if (!parsedRating || parsedRating < 1 || parsedRating > 5) {
      return res.status(400).json({ error: "Rating must be between 1 and 5 stars." });
    }

    const ride = await store.findRideById(id);
    if (!ride) {
      return res.status(404).json({ error: "Ride not found." });
    }

    const updatedRide = await store.updateRide(id, {
      rating: parsedRating,
      review: review ? review.trim() : "",
      feedbackTags: Array.isArray(feedbackTags) ? feedbackTags : []
    });

    const driverId = ride.driverId?._id || ride.driverId;
    if (driverId) {
      const driver = await store.findUserById(driverId);
      if (driver) {
        const currentTotal = driver.totalRatings || 0;
        const currentAvg = driver.rating || 4.8;
        const newTotal = currentTotal + 1;
        const newAvg = Number(((currentAvg * currentTotal + parsedRating) / newTotal).toFixed(1));

        await store.updateUser(driverId, {
          rating: newAvg,
          totalRatings: newTotal
        });
      }
    }

    res.status(200).json({
      message: "Thank you for rating your ride!",
      ride: updatedRide
    });
  } catch (error) {
    console.error("Rate ride error:", error);
    res.status(500).json({ error: "Failed to submit rating." });
  }
});

// 10. Driver Stats API
router.get("/driver/stats", auth, async (req, res) => {
  try {
    const driver = await store.findUserById(req.user.id);
    if (!driver || driver.role !== "driver") {
      return res.status(403).json({ error: "Only drivers can access stats." });
    }

    res.status(200).json({
      stats: {
        earnings: driver.earnings || 420,
        completedRides: driver.completedRides || 8,
        rating: driver.rating || 4.8,
        totalRatings: driver.totalRatings || 12,
        isOnline: Boolean(driver.isOnline)
      }
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 11. Verify Receiver 4-Digit Delivery PIN & Complete Parcel Trip
router.post("/:id/verify-delivery-pin", auth, async (req, res) => {
  try {
    const { id } = req.params;
    const { deliveryPin } = req.body;
    const ride = await store.findRideById(id);
    if (!ride) {
      return res.status(404).json({ error: "Ride not found." });
    }

    const expectedPin = ride.parcelDetails?.deliveryPin;
    if (expectedPin && String(expectedPin).trim() !== String(deliveryPin || "").trim()) {
      return res.status(400).json({ error: "Invalid Receiver Delivery PIN! Confirm with recipient." });
    }

    const io = req.app.get("io");
    const clearSheRideTimer = req.app.get("clearSheRideTimer");
    const result = await settleAndCompleteRide(id, req.user.id, io, clearSheRideTimer);

    res.status(200).json({
      message: "Delivery PIN verified & Parcel handed over safely!",
      ride: result.ride,
      receipt: result.payload
    });
  } catch (error) {
    console.error("Verify delivery PIN error:", error);
    res.status(500).json({ error: "Failed to verify delivery PIN." });
  }
});

// 12. Complete Ride REST Endpoint (Idempotent backup alongside socket end_trip)
router.post("/:id/complete", auth, async (req, res) => {
  try {
    const io = req.app.get("io");
    const clearSheRideTimer = req.app.get("clearSheRideTimer");
    const result = await settleAndCompleteRide(req.params.id, req.user.id, io, clearSheRideTimer);
    if (!result) {
      return res.status(404).json({ error: "Ride not found." });
    }
    res.status(200).json({
      message: "Trip completed successfully!",
      ride: result.ride,
      receipt: result.payload
    });
  } catch (error) {
    console.error("Complete ride error:", error);
    res.status(500).json({ error: "Failed to complete ride." });
  }
});

// 12. Cancel Ride Endpoint (Allows rider/driver to exit stuck or unwanted ride)
router.post("/:id/cancel", auth, async (req, res) => {
  try {
    const { id } = req.params;
    const ride = await store.findRideById(id);
    if (!ride) {
      return res.status(404).json({ error: "Ride not found." });
    }

    const clearSheRideTimer = req.app.get("clearSheRideTimer");
    if (clearSheRideTimer) clearSheRideTimer(id);

    if (["completed", "cancelled"].includes(ride.status)) {
      return res.status(200).json({ message: `Ride already ${ride.status}.`, ride });
    }

    if (ride.status === "in_progress") {
      return res.status(400).json({
        error: "Ride is already in progress and cannot be cancelled. Use Emergency SOS if you need help."
      });
    }

    const updatedRide = await store.updateRide(id, {
      status: "cancelled",
      endTime: new Date()
    });

    const io = req.app.get("io");
    if (io) {
      const riderIdStr = ride.riderId?._id ? ride.riderId._id.toString() : ride.riderId?.toString();
      const driverIdStr = ride.driverId?._id ? ride.driverId._id.toString() : ride.driverId?.toString();
      const targets = io.to(`ride_${id}`);
      if (riderIdStr) targets.to(`user_${riderIdStr}`);
      if (driverIdStr) targets.to(`user_${driverIdStr}`);
      targets.emit("ride_cancelled_update", { rideId: id, status: "cancelled" });
    }

    res.status(200).json({ message: "Ride cancelled.", ride: updatedRide });
  } catch (error) {
    console.error("Cancel ride error:", error);
    res.status(500).json({ error: "Failed to cancel ride." });
  }
});

// 13. Fetch single ride status (Sync fallback for RiderDashboard)
router.get("/:id", auth, async (req, res) => {
  try {
    const ride = await store.findRideById(req.params.id);
    if (!ride) {
      return res.status(404).json({ error: "Ride not found." });
    }
    res.status(200).json({ ride });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router;
