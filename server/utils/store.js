// utils/store.js
// Resilient Data Access Layer with Payment, Wallet, Pass & Loyalty support:
// Automatically uses MongoDB Atlas when connected.
// Seamlessly falls back to an in-memory transactional store if MongoDB connection drops or is blocked.

const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("../models/User");
const Ride = require("../models/Ride");
const { PASS_PLANS } = require("./pricing");

// In-Memory Seed Storage for fallback
const memoryUsers = new Map();
const memoryRides = new Map();

// Pre-seed a default demo driver and rider for instant test readiness
(async () => {
  const defaultPassword = await bcrypt.hash("password123", 10);
  const demoDriverId = new mongoose.Types.ObjectId().toString();
  const demoWomanDriverId = new mongoose.Types.ObjectId().toString();
  const demoRiderId = new mongoose.Types.ObjectId().toString();
  const demoWomanRiderId = new mongoose.Types.ObjectId().toString();

  memoryUsers.set(demoDriverId, {
    _id: demoDriverId,
    name: "Raju Auto",
    email: "raju@driver.com",
    password: defaultPassword,
    phone: "+91 98765 43210",
    role: "driver",
    gender: "male",
    verifiedWomanCaptain: false,
    walletBalance: 120,
    membership: { plan: "none", expiresAt: null, freeRidesRemaining: 0 },
    rideStreak: 0,
    totalSavings: 0,
    vehicleType: "Auto",
    vehicleNumber: "PB 11 AT 4521",
    rating: 4.8,
    totalRatings: 34,
    earnings: 420,
    completedRides: 8,
    isOnline: true,
    currentLocation: { lat: 30.3500, lng: 76.3600, heading: 45 }
  });

  memoryUsers.set(demoWomanDriverId, {
    _id: demoWomanDriverId,
    name: "Priya Captain",
    email: "priya@driver.com",
    password: defaultPassword,
    phone: "+91 98765 88990",
    role: "driver",
    gender: "female",
    verifiedWomanCaptain: true,
    walletBalance: 180,
    membership: { plan: "none", expiresAt: null, freeRidesRemaining: 0 },
    rideStreak: 0,
    totalSavings: 0,
    vehicleType: "Auto",
    vehicleNumber: "PB 11 SR 2026",
    rating: 4.9,
    totalRatings: 42,
    earnings: 580,
    completedRides: 14,
    isOnline: true,
    currentLocation: { lat: 30.3540, lng: 76.3680, heading: 110 }
  });

  memoryUsers.set(demoRiderId, {
    _id: demoRiderId,
    name: "Aman Sharma",
    email: "aman@rideconnect.in",
    password: defaultPassword,
    phone: "+91 98123 45678",
    role: "rider",
    gender: "male",
    womenOnlyPreferred: false,
    walletBalance: 250, // Preloaded with ₹250 RideConnect Wallet balance
    membership: { plan: "none", expiresAt: null, freeRidesRemaining: 0 },
    rideStreak: 4, // 4/5 rides toward ₹25 streak cashback!
    totalSavings: 185,
    rating: 4.9,
    completedRides: 15 // Gold Daily Rider (10% automatic loyalty discount)
  });

  memoryUsers.set(demoWomanRiderId, {
    _id: demoWomanRiderId,
    name: "Ananya Verma",
    email: "ananya@rideconnect.in",
    password: defaultPassword,
    phone: "+91 98111 22334",
    role: "rider",
    gender: "female",
    womenOnlyPreferred: true,
    walletBalance: 250,
    membership: { plan: "none", expiresAt: null, freeRidesRemaining: 0 },
    rideStreak: 2,
    totalSavings: 110,
    rating: 5.0,
    completedRides: 9
  });

  // Seed 2 realistic past rides for My Rides history view
  const pastRide1 = new mongoose.Types.ObjectId().toString();
  const pastRide2 = new mongoose.Types.ObjectId().toString();
  memoryRides.set(pastRide1, {
    _id: pastRide1,
    riderId: demoRiderId,
    driverId: demoDriverId,
    pickupLocation: { lat: 30.3564, lng: 76.3647 },
    dropoffLocation: { lat: 30.3255, lng: 76.3811 },
    pickupAddress: "City Center Hub",
    dropoffAddress: "Central Railway Station",
    vehicleType: "Auto",
    distanceKm: 3.4,
    fare: 49,
    originalFare: 57,
    discountAmount: 8,
    paymentMethod: "upi",
    paymentStatus: "completed",
    otp: "4821",
    shareId: "rc-hist01",
    status: "completed",
    rating: 5,
    createdAt: new Date(Date.now() - 86400000 * 1),
    updatedAt: new Date(Date.now() - 86400000 * 1)
  });
  memoryRides.set(pastRide2, {
    _id: pastRide2,
    riderId: demoRiderId,
    driverId: demoDriverId,
    pickupLocation: { lat: 30.3398, lng: 76.3869 },
    dropoffLocation: { lat: 30.3620, lng: 76.3750 },
    pickupAddress: "City Center Mall",
    dropoffAddress: "Metro Tech Park",
    vehicleType: "Bike",
    distanceKm: 2.8,
    fare: 32,
    originalFare: 37,
    discountAmount: 5,
    paymentMethod: "wallet",
    paymentStatus: "completed",
    otp: "7394",
    shareId: "rc-hist02",
    status: "completed",
    rating: 5,
    createdAt: new Date(Date.now() - 86400000 * 3),
    updatedAt: new Date(Date.now() - 86400000 * 3)
  });
})();

function isMongoConnected() {
  return mongoose.connection.readyState === 1;
}

// ----------------- USER OPERATIONS -----------------

async function findUserByEmail(email) {
  if (isMongoConnected()) {
    try {
      return await User.findOne({ email: email.toLowerCase() });
    } catch (e) {
      console.warn("MongoDB query failed, checking memory store:", e.message);
    }
  }
  for (const user of memoryUsers.values()) {
    if (user.email.toLowerCase() === email.toLowerCase()) {
      return user;
    }
  }
  return null;
}

async function findUserById(id) {
  const idStr = id ? id.toString() : "";
  if (isMongoConnected()) {
    try {
      return await User.findById(idStr);
    } catch (e) {
      console.warn("MongoDB query failed, checking memory store:", e.message);
    }
  }
  return memoryUsers.get(idStr) || null;
}

async function createUser(userData) {
  if (isMongoConnected()) {
    try {
      const user = new User({ ...userData, email: userData.email.toLowerCase() });
      return await user.save();
    } catch (e) {
      console.warn("MongoDB create failed, falling back to memory:", e.message);
    }
  }
  const id = new mongoose.Types.ObjectId().toString();
  const newUser = {
    _id: id,
    rating: userData.role === "driver" ? 4.8 : 5.0,
    totalRatings: userData.role === "driver" ? 1 : 0,
    earnings: 0,
    completedRides: 0,
    walletBalance: userData.role === "rider" ? 250 : 0,
    membership: { plan: "none", expiresAt: null, freeRidesRemaining: 0 },
    rideStreak: 0,
    totalSavings: 0,
    isOnline: false,
    currentLocation: { lat: 30.3500, lng: 76.3600, heading: 0 },
    ...userData,
    email: userData.email.toLowerCase(),
    createdAt: new Date(),
    updatedAt: new Date()
  };
  memoryUsers.set(id, newUser);
  return newUser;
}

async function updateUser(id, updateData) {
  const idStr = id ? id.toString() : "";
  if (isMongoConnected()) {
    try {
      return await User.findByIdAndUpdate(idStr, updateData, { new: true });
    } catch (e) {
      console.warn("MongoDB update failed, falling back to memory:", e.message);
    }
  }
  const existing = memoryUsers.get(idStr);
  if (!existing) return null;
  const updated = { ...existing, ...updateData, updatedAt: new Date() };
  memoryUsers.set(idStr, updated);
  return updated;
}

// Activate Membership Pass (Weekly / Monthly)
async function activateMembershipPass(userId, planId, paymentMethod = "wallet") {
  const plan = PASS_PLANS[planId];
  if (!plan) {
    throw new Error("Invalid membership plan selected.");
  }

  const user = await findUserById(userId);
  if (!user) {
    throw new Error("User not found.");
  }

  let newWalletBalance = user.walletBalance ?? 250;
  if (paymentMethod === "wallet") {
    if (newWalletBalance < plan.price) {
      throw new Error(`Insufficient RideConnect Wallet balance (₹${newWalletBalance}) for ₹${plan.price} pass.`);
    }
    newWalletBalance -= plan.price;
  }

  const expiresAt = new Date(Date.now() + plan.durationDays * 24 * 60 * 60 * 1000);
  const membership = {
    plan: plan.id,
    expiresAt,
    freeRidesRemaining: plan.freeRides || 0
  };

  const updatedUser = await updateUser(userId, {
    walletBalance: newWalletBalance,
    membership
  });

  return { user: updatedUser, plan };
}

// ----------------- RIDE OPERATIONS -----------------

async function createRide(rideData) {
  const defaultRide = {
    paymentMethod: "upi",
    paymentStatus: "pending",
    transactionId: null,
    status: "requested",
    createdAt: new Date(),
    updatedAt: new Date(),
    ...rideData
  };

  if (isMongoConnected()) {
    try {
      const ride = new Ride(defaultRide);
      return await ride.save();
    } catch (e) {
      console.warn("MongoDB save ride failed, falling back to memory:", e.message);
    }
  }
  const id = new mongoose.Types.ObjectId().toString();
  const newRide = {
    _id: id,
    ...defaultRide
  };
  memoryRides.set(id, newRide);
  return newRide;
}

async function findRideById(id) {
  const idStr = id ? id.toString() : "";
  if (isMongoConnected()) {
    try {
      return await Ride.findById(idStr)
        .populate("riderId", "name email phone gender womenOnlyPreferred walletBalance membership completedRides rideStreak totalSavings")
        .populate("driverId", "name email phone gender verifiedWomanCaptain vehicleType vehicleNumber rating");
    } catch (e) {
      console.warn("MongoDB findRideById failed, falling back to memory:", e.message);
    }
  }
  const ride = memoryRides.get(idStr);
  if (!ride) return null;
  return populateMemoryRide(ride);
}

async function findRideByShareId(shareId) {
  if (isMongoConnected()) {
    try {
      return await Ride.findOne({ shareId })
        .populate("riderId", "name phone")
        .populate("driverId", "name phone gender verifiedWomanCaptain vehicleType vehicleNumber rating");
    } catch (e) {
      console.warn("MongoDB findRideByShareId failed, falling back to memory:", e.message);
    }
  }
  for (const ride of memoryRides.values()) {
    if (ride.shareId === shareId) {
      return populateMemoryRide(ride);
    }
  }
  return null;
}

async function findActiveRideForUser(userId) {
  const idStr = userId ? userId.toString() : "";
  const activeStatuses = ["requested", "accepted", "in_progress"];

  if (isMongoConnected()) {
    try {
      return await Ride.findOne({
        $or: [{ riderId: idStr }, { driverId: idStr }],
        status: { $in: activeStatuses }
      })
        .sort({ createdAt: -1 })
        .populate("riderId", "name email phone gender womenOnlyPreferred walletBalance membership completedRides rideStreak totalSavings")
        .populate("driverId", "name email phone gender verifiedWomanCaptain vehicleType vehicleNumber rating");
    } catch (e) {
      console.warn("MongoDB findActiveRide failed, falling back to memory:", e.message);
    }
  }

  for (const ride of memoryRides.values()) {
    const rId = ride.riderId ? ride.riderId.toString() : "";
    const dId = ride.driverId ? ride.driverId.toString() : "";
    if ((rId === idStr || dId === idStr) && activeStatuses.includes(ride.status)) {
      return populateMemoryRide(ride);
    }
  }
  return null;
}

async function updateRide(id, updateData) {
  const idStr = id ? id.toString() : "";
  if (isMongoConnected()) {
    try {
      return await Ride.findByIdAndUpdate(idStr, updateData, { new: true })
        .populate("riderId", "name email phone gender womenOnlyPreferred walletBalance membership completedRides rideStreak totalSavings")
        .populate("driverId", "name email phone gender verifiedWomanCaptain vehicleType vehicleNumber rating");
    } catch (e) {
      console.warn("MongoDB updateRide failed, falling back to memory:", e.message);
    }
  }
  const existing = memoryRides.get(idStr);
  if (!existing) return null;
  const updated = { ...existing, ...updateData, updatedAt: new Date() };
  memoryRides.set(idStr, updated);
  return populateMemoryRide(updated);
}

async function atomicallyAcceptRide(rideId, driverId, extraUpdates = {}) {
  const rideIdStr = rideId ? rideId.toString() : "";
  const driverIdStr = driverId ? driverId.toString() : "";

  if (isMongoConnected()) {
    try {
      return await Ride.findOneAndUpdate(
        { _id: rideIdStr, status: "requested" },
        { status: "accepted", driverId: driverIdStr, ...extraUpdates },
        { new: true }
      )
        .populate("riderId", "name email phone gender womenOnlyPreferred walletBalance membership completedRides rideStreak totalSavings")
        .populate("driverId", "name email phone gender verifiedWomanCaptain vehicleType vehicleNumber rating");
    } catch (e) {
      console.warn("MongoDB atomicallyAcceptRide failed, falling back to memory:", e.message);
    }
  }

  const existing = memoryRides.get(rideIdStr);
  if (!existing || existing.status !== "requested") {
    return null; // Already taken or not found!
  }
  const updated = {
    ...existing,
    status: "accepted",
    driverId: driverIdStr,
    ...extraUpdates,
    updatedAt: new Date()
  };
  memoryRides.set(rideIdStr, updated);
  return populateMemoryRide(updated);
}

// Process Payment (Deducts wallet if wallet, generates transactionId)
async function processRidePayment(rideId, paymentMethod = "upi") {
  const ride = await findRideById(rideId);
  if (!ride) return null;

  const txId = `TXN-${Math.random().toString(36).substring(2, 8).toUpperCase()}-PAT`;
  const riderId = ride.riderId?._id || ride.riderId;

  // If paying via wallet, debit rider wallet
  if (paymentMethod === "wallet" && riderId) {
    const rider = await findUserById(riderId);
    if (rider) {
      const currentBalance = rider.walletBalance || 0;
      const newBalance = Math.max(currentBalance - ride.fare, 0);
      await updateUser(riderId, { walletBalance: newBalance });
    }
  }

  const updatedRide = await updateRide(rideId, {
    paymentMethod,
    paymentStatus: "completed",
    transactionId: txId
  });

  return { ride: updatedRide, transactionId: txId };
}

function populateMemoryRide(ride) {
  const riderIdStr = ride.riderId ? (ride.riderId._id || ride.riderId).toString() : null;
  const driverIdStr = ride.driverId ? (ride.driverId._id || ride.driverId).toString() : null;

  const rider = riderIdStr ? memoryUsers.get(riderIdStr) : null;
  const driver = driverIdStr ? memoryUsers.get(driverIdStr) : null;

  return {
    ...ride,
    riderId: rider
      ? {
          _id: rider._id,
          name: rider.name,
          email: rider.email,
          phone: rider.phone,
          walletBalance: rider.walletBalance ?? 250,
          membership: rider.membership || { plan: "none", expiresAt: null, freeRidesRemaining: 0 },
          completedRides: rider.completedRides || 0,
          rideStreak: rider.rideStreak || 0,
          totalSavings: rider.totalSavings || 0
        }
      : ride.riderId,
    driverId: driver
      ? {
          _id: driver._id,
          name: driver.name,
          email: driver.email,
          phone: driver.phone,
          gender: driver.gender || "prefer_not_to_say",
          verifiedWomanCaptain: Boolean(driver.verifiedWomanCaptain || driver.gender === "female"),
          vehicleType: driver.vehicleType,
          vehicleNumber: driver.vehicleNumber,
          rating: driver.rating
        }
      : ride.driverId
  };
}

async function findRideHistoryForUser(userId) {
  const idStr = userId ? userId.toString() : "";
  if (isMongoConnected()) {
    try {
      return await Ride.find({
        $or: [{ riderId: idStr }, { driverId: idStr }],
        status: { $in: ["completed", "cancelled"] }
      })
        .sort({ createdAt: -1 })
        .limit(15)
        .populate("riderId", "name email phone")
        .populate("driverId", "name email phone vehicleType vehicleNumber rating");
    } catch (e) {
      console.warn("MongoDB findRideHistory failed, falling back to memory:", e.message);
    }
  }

  const list = [];
  for (const ride of memoryRides.values()) {
    const rId = ride.riderId ? ride.riderId.toString() : "";
    const dId = ride.driverId ? ride.driverId.toString() : "";
    if ((rId === idStr || dId === idStr) && ["completed", "cancelled"].includes(ride.status)) {
      list.push(populateMemoryRide(ride));
    }
  }
  return list.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 15);
}

async function appendRideMessage(id, messageObj) {
  const idStr = id ? id.toString() : "";
  if (isMongoConnected()) {
    try {
      return await Ride.findByIdAndUpdate(
        idStr,
        { $push: { messages: { $each: [messageObj], $slice: -50 } } },
        { new: true }
      );
    } catch (e) {
      console.warn("MongoDB appendRideMessage failed, falling back to memory:", e.message);
    }
  }
  const existing = memoryRides.get(idStr);
  if (!existing) return null;
  const nextMsgs = [...(existing.messages || []), messageObj].slice(-50);
  const updated = { ...existing, messages: nextMsgs, updatedAt: new Date() };
  memoryRides.set(idStr, updated);
  return populateMemoryRide(updated);
}

module.exports = {
  isMongoConnected,
  findUserByEmail,
  findUserById,
  createUser,
  updateUser,
  activateMembershipPass,
  createRide,
  findRideById,
  findRideByShareId,
  findActiveRideForUser,
  findRideHistoryForUser,
  updateRide,
  appendRideMessage,
  atomicallyAcceptRide,
  processRidePayment
};
