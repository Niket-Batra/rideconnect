const mongoose = require("mongoose");

const rideSchema = new mongoose.Schema(
  {
    riderId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    driverId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },

    pickupLocation: {
      lat: { type: Number, required: true },
      lng: { type: Number, required: true }
    },
    dropoffLocation: {
      lat: { type: Number, required: true },
      lng: { type: Number, required: true }
    },

    pickupAddress: { type: String, default: "Pickup Point" },
    dropoffAddress: { type: String, default: "Drop-off Point" },
    vehicleType: { type: String, default: "Auto" },
    serviceMode: { type: String, enum: ["ride", "parcel"], default: "ride" },
    parcelDetails: {
      category: { type: String, default: "Documents" },
      recipientName: { type: String, default: "" },
      recipientPhone: { type: String, default: "" },
      instructions: { type: String, default: "" },
      deliveryPin: { type: String, default: "" }
    },
    messages: [
      {
        id: { type: String },
        senderRole: { type: String, enum: ["rider", "driver"] },
        senderName: { type: String },
        text: { type: String },
        timestamp: { type: Date, default: Date.now }
      }
    ],
    distanceKm: { type: Number, default: 0 },

    fare: { type: Number, required: true },
    originalFare: { type: Number, default: 0 },
    discountAmount: { type: Number, default: 0 },
    appliedPromoCode: { type: String, default: null },
    appliedPerks: [{ type: String }],
    usedFreeRidePass: { type: Boolean, default: false },
    fareBreakdown: {
      baseFare: { type: Number, default: 20 },
      distanceFare: { type: Number, default: 0 },
      tax: { type: Number, default: 0 },
      originalTotal: { type: Number, default: 0 },
      passDiscount: { type: Number, default: 0 },
      loyaltyDiscount: { type: Number, default: 0 },
      promoDiscount: { type: Number, default: 0 },
      discount: { type: Number, default: 0 },
      total: { type: Number, default: 0 }
    },

    // Payment Processing
    paymentMethod: {
      type: String,
      enum: ["cash", "upi", "wallet"],
      default: "upi"
    },
    paymentStatus: {
      type: String,
      enum: ["pending", "completed"],
      default: "pending"
    },
    transactionId: { type: String, default: null },

    // SheRide / Women-Preferred Ride Mode
    womenOnlyMode: { type: Boolean, default: false },
    allowFallbackIfNone: { type: Boolean, default: true },
    matchedWomanCaptain: { type: Boolean, default: false },

    // 4-Digit Security OTP to prevent unauthorized ride start
    otp: { type: String, required: true },

    // Drop-off / Early-End Rider Confirmation Gate
    endOtp: { type: String, default: "" },
    endCompletionStatus: {
      type: String,
      enum: ["none", "pending_rider", "rejected", "approved"],
      default: "none"
    },
    endRequestedDistanceKm: { type: Number, default: 0 },
    endIsEarlyDrop: { type: Boolean, default: false },

    // Unique URL token for public live trip tracking without requiring login
    shareId: { type: String, required: true, unique: true, index: true },

    status: {
      type: String,
      enum: ["requested", "accepted", "in_progress", "completed", "cancelled"],
      default: "requested"
    },

    currentDriverLocation: {
      lat: { type: Number, default: null },
      lng: { type: Number, default: null },
      heading: { type: Number, default: 0 }
    },

    rating: { type: Number, min: 1, max: 5, default: null },
    review: { type: String, default: "" },
    feedbackTags: [{ type: String }],

    startTime: { type: Date, default: null },
    endTime: { type: Date, default: null }
  },
  { timestamps: true }
);

module.exports = mongoose.model("Ride", rideSchema);
