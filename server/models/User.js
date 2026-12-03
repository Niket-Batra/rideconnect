const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    password: { type: String, required: true },
    phone: { type: String, default: "+91 98765 43210" },
    role: { type: String, enum: ["rider", "driver"], required: true },
    gender: {
      type: String,
      enum: ["female", "male", "other", "prefer_not_to_say"],
      default: "prefer_not_to_say"
    },
    womenOnlyPreferred: { type: Boolean, default: false },
    verifiedWomanCaptain: { type: Boolean, default: false },

    // Rider Wallet (Default preloaded ₹250)
    walletBalance: { type: Number, default: 250 },

    // Membership Pass & Frequent Traveler Loyalty Fields
    membership: {
      plan: { type: String, enum: ["none", "weekly", "monthly"], default: "none" },
      expiresAt: { type: Date, default: null },
      freeRidesRemaining: { type: Number, default: 0 }
    },
    rideStreak: { type: Number, default: 0 },
    totalSavings: { type: Number, default: 0 },

    // Driver-specific fields
    vehicleType: { type: String, enum: ["Bike", "Auto", "Cab"], default: "Auto" },
    vehicleNumber: { type: String, default: "PB 11 AT 4521" },
    rating: { type: Number, default: 4.8 },
    totalRatings: { type: Number, default: 12 },
    earnings: { type: Number, default: 420 },
    completedRides: { type: Number, default: 8 },
    isOnline: { type: Boolean, default: false },
    currentLocation: {
      lat: { type: Number, default: 30.3500 },
      lng: { type: Number, default: 76.3600 },
      heading: { type: Number, default: 0 }
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model("User", userSchema);
