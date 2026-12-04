const store = require("./store");

async function settleAndCompleteRide(rideId, driverId, io, clearSheRideTimer) {
  const ride = await store.findRideById(rideId);
  if (!ride) return null;

  if (clearSheRideTimer) {
    clearSheRideTimer(rideId);
  }

  const riderIdStr = ride.riderId?._id ? ride.riderId._id.toString() : ride.riderId?.toString();
  const effectiveDriverId = driverId || (ride.driverId?._id ? ride.driverId._id.toString() : ride.driverId?.toString());

  // Idempotent guard: if already completed, re-broadcast receipt without double-crediting
  if (ride.status === "completed") {
    const payload = buildReceiptPayload(ride, 0, null);
    emitToRideAndRider(io, rideId, riderIdStr, "ride_completed_update", payload, effectiveDriverId);
    return { ride, payload };
  }

  const txId = ride.transactionId || `TXN-${Math.random().toString(36).substring(2, 8).toUpperCase()}-PAT`;
  const paymentMethod = ride.paymentMethod || "upi";

  let streakBonusAwarded = 0;
  let updatedRiderStats = null;

  if (riderIdStr) {
    const rider = await store.findUserById(riderIdStr);
    if (rider) {
      let newBal = rider.walletBalance ?? 250;
      if (paymentMethod === "wallet") {
        newBal = Math.max(newBal - ride.fare, 0);
      }

      const newCompleted = (rider.completedRides || 0) + 1;
      const newStreak = (rider.rideStreak || 0) + 1;
      if (newStreak > 0 && newStreak % 5 === 0) {
        streakBonusAwarded = 25;
        newBal += streakBonusAwarded;
      }

      const newSavings = (rider.totalSavings || 0) + (ride.discountAmount || 0) + streakBonusAwarded;
      const membershipUpdate = {
        ...(rider.membership || { plan: "none", expiresAt: null, freeRidesRemaining: 0 })
      };
      if (ride.usedFreeRidePass && membershipUpdate.freeRidesRemaining > 0) {
        membershipUpdate.freeRidesRemaining -= 1;
      }

      const savedRider = await store.updateUser(riderIdStr, {
        walletBalance: newBal,
        completedRides: newCompleted,
        rideStreak: newStreak,
        totalSavings: newSavings,
        membership: membershipUpdate
      });

      if (savedRider) {
        updatedRiderStats = {
          walletBalance: savedRider.walletBalance,
          completedRides: savedRider.completedRides,
          rideStreak: savedRider.rideStreak,
          totalSavings: savedRider.totalSavings,
          membership: savedRider.membership
        };
      }
    }
  }

  const updatedRide =
    (await store.updateRide(rideId, {
      status: "completed",
      paymentStatus: "completed",
      transactionId: txId,
      endTime: new Date()
    })) || { ...ride, status: "completed", paymentStatus: "completed", transactionId: txId };

  const driverPayout = ride.originalFare || ride.fare || 54;
  if (effectiveDriverId) {
    const driver = await store.findUserById(effectiveDriverId);
    if (driver) {
      await store.updateUser(effectiveDriverId, {
        earnings: (driver.earnings || 420) + driverPayout,
        completedRides: (driver.completedRides || 8) + 1
      });
    }
  }

  const payload = buildReceiptPayload(updatedRide, streakBonusAwarded, updatedRiderStats);
  emitToRideAndRider(io, rideId, riderIdStr, "ride_completed_update", payload, effectiveDriverId);

  console.log(`🎉 Trip ${rideId} ended. Paid via ${paymentMethod} (${txId}).`);
  return { ride: updatedRide, payload };
}

function buildReceiptPayload(ride, streakBonusAwarded, updatedRiderStats) {
  return {
    rideId: ride._id ? ride._id.toString() : ride.rideId,
    status: "completed",
    fare: ride.fare,
    originalFare: ride.originalFare || ride.fare,
    driverPayout: ride.originalFare || ride.fare,
    discountAmount: ride.discountAmount || 0,
    appliedPerks: ride.appliedPerks || [],
    streakBonusAwarded,
    updatedRiderStats,
    fareBreakdown: ride.fareBreakdown || {
      baseFare: 20,
      distanceFare: Math.max((ride.fare || 54) - 20, 0),
      tax: Math.round((ride.fare || 54) * 0.05),
      total: ride.fare || 54
    },
    paymentMethod: ride.paymentMethod || "upi",
    paymentStatus: "completed",
    transactionId: ride.transactionId || `TXN-${Math.random().toString(36).substring(2, 8).toUpperCase()}-PAT`,
    pickupAddress: ride.pickupAddress,
    dropoffAddress: ride.dropoffAddress,
    distanceKm: ride.distanceKm,
    serviceMode: ride.serviceMode || "ride",
    parcelDetails: ride.parcelDetails || null,
    driverName: ride.driverId?.name || "Driver",
    vehicleNumber: ride.driverId?.vehicleNumber || "PB 11 AT 4521"
  };
}

function emitToRideAndRider(io, rideId, riderIdStr, event, payload, driverIdStr) {
  if (!io) return;
  const targets = io.to(`ride_${rideId}`);
  if (riderIdStr) {
    targets.to(`user_${riderIdStr}`);
  }
  if (driverIdStr) {
    targets.to(`user_${driverIdStr}`);
  }
  targets.emit(event, payload);
}

module.exports = { settleAndCompleteRide, emitToRideAndRider };
