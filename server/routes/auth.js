const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const store = require("../utils/store");
const { getLoyaltyTier } = require("../utils/pricing");
const authMiddleware = require("../middleware/authMiddleware");

const router = express.Router();

function formatUserPayload(user) {
  let gender = user.gender || "prefer_not_to_say";
  if (gender === "prefer_not_to_say" && user.email === "aman@rideconnect.in") {
    gender = "male";
  }
  const verifiedWomanCaptain = Boolean(
    user.verifiedWomanCaptain || (user.role === "driver" && gender === "female")
  );
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    phone: user.phone || "+91 98765 43210",
    role: user.role,
    gender,
    womenOnlyPreferred: Boolean(user.womenOnlyPreferred),
    verifiedWomanCaptain,
    walletBalance: user.walletBalance ?? 250,
    membership: user.membership || { plan: "none", expiresAt: null, freeRidesRemaining: 0 },
    rideStreak: user.rideStreak || 0,
    totalSavings: user.totalSavings || 0,
    loyalty: getLoyaltyTier(user.completedRides || 0),
    vehicleType: user.vehicleType,
    vehicleNumber: user.vehicleNumber,
    rating: user.rating || 4.8,
    earnings: user.earnings || 0,
    completedRides: user.completedRides || 0,
    isOnline: user.isOnline
  };
}

// 1. SIGNUP API
router.post("/signup", async (req, res) => {
  try {
    const {
      name,
      email,
      password,
      phone,
      role,
      gender,
      womenOnlyPreferred,
      vehicleType,
      vehicleNumber
    } = req.body;

    if (!name || !email || !password || !role) {
      return res.status(400).json({ error: "Name, email, password, and role are required." });
    }

    const existingUser = await store.findUserByEmail(email);
    if (existingUser) {
      return res.status(400).json({ error: "User with this email already exists." });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const validGenders = ["female", "male", "other", "prefer_not_to_say"];
    const cleanGender = validGenders.includes(gender) ? gender : "prefer_not_to_say";

    const userPayload = {
      name: name.trim(),
      email: email.trim().toLowerCase(),
      password: hashedPassword,
      phone: phone ? phone.trim() : "+91 98765 43210",
      role,
      gender: cleanGender,
      womenOnlyPreferred: Boolean(womenOnlyPreferred),
      verifiedWomanCaptain: role === "driver" && cleanGender === "female",
      walletBalance: role === "rider" ? 250 : 0,
      membership: { plan: "none", expiresAt: null, freeRidesRemaining: 0 },
      rideStreak: 0,
      totalSavings: 0,
      vehicleType: role === "driver" ? vehicleType || "Auto" : undefined,
      vehicleNumber: role === "driver" ? vehicleNumber || "PB 11 AT 4521" : undefined,
      rating: role === "driver" ? 4.8 : 5.0,
      totalRatings: role === "driver" ? 12 : 0,
      earnings: 0,
      completedRides: 0,
      isOnline: role === "driver" ? true : false
    };

    const newUser = await store.createUser(userPayload);

    const token = jwt.sign(
      { id: newUser._id.toString(), role: newUser.role, name: newUser.name },
      process.env.JWT_SECRET || "rideconnect_super_secret_key_2026",
      { expiresIn: "7d" }
    );

    res.status(201).json({
      message: "Account created successfully!",
      token,
      user: formatUserPayload(newUser)
    });
  } catch (error) {
    console.error("Signup error:", error);
    res.status(500).json({ error: error.message || "Failed to create account" });
  }
});

// 2. LOGIN API
router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ error: "Email and password are required." });
    }

    const user = await store.findUserByEmail(email);
    if (!user) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ error: "Invalid email or password." });
    }

    const token = jwt.sign(
      { id: user._id.toString(), role: user.role, name: user.name },
      process.env.JWT_SECRET || "rideconnect_super_secret_key_2026",
      { expiresIn: "7d" }
    );

    res.status(200).json({
      message: "Login successful!",
      token,
      user: formatUserPayload(user)
    });
  } catch (error) {
    console.error("Login error:", error);
    res.status(500).json({ error: error.message || "Failed to log in" });
  }
});

// 3. GET /me (Verify session & refresh user profile)
router.get("/me", authMiddleware, async (req, res) => {
  try {
    const user = await store.findUserById(req.user.id);
    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    res.status(200).json({
      user: formatUserPayload(user)
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 4. PATCH /preferences (Update Gender / SheRide women-preferred settings)
router.patch("/preferences", authMiddleware, async (req, res) => {
  try {
    const user = await store.findUserById(req.user.id);
    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }

    const updates = {};
    const validGenders = ["female", "male", "other", "prefer_not_to_say"];
    if (req.body.gender && validGenders.includes(req.body.gender)) {
      updates.gender = req.body.gender;
      if (user.role === "driver") {
        updates.verifiedWomanCaptain = req.body.gender === "female";
      }
      if (req.body.gender !== "female" && req.body.gender !== "other") {
        updates.womenOnlyPreferred = false;
      }
    }
    if (typeof req.body.womenOnlyPreferred === "boolean") {
      const effectiveGender = updates.gender || user.gender || "prefer_not_to_say";
      updates.womenOnlyPreferred =
        effectiveGender === "female" || effectiveGender === "other"
          ? req.body.womenOnlyPreferred
          : false;
    }

    const updatedUser = await store.updateUser(req.user.id, updates);
    res.status(200).json({
      message: "Safety & ride preferences updated!",
      user: formatUserPayload(updatedUser)
    });
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to update preferences" });
  }
});

module.exports = router;
