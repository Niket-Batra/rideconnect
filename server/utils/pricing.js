// utils/pricing.js

// Haversine formula to calculate distance between two GPS coordinates in kilometers
function calculateDistance(lat1, lon1, lat2, lon2) {
  const R = 6371; // Earth radius in km
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * (Math.PI / 180)) *
      Math.cos(lat2 * (Math.PI / 180)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(2));
}

// Vehicle configuration with base fares, rates, and estimated speeds
const VEHICLE_TIERS = {
  Bike: {
    name: "Bike",
    icon: "🏍️",
    baseFare: 15,
    perKmRate: 7,
    minFare: 25,
    avgSpeedKmh: 35,
    description: "Fastest through city & peak-hour traffic"
  },
  Auto: {
    name: "Auto",
    icon: "🛺",
    baseFare: 20,
    perKmRate: 10,
    minFare: 30,
    avgSpeedKmh: 30,
    description: "Most popular for 1-3 people"
  },
  Cab: {
    name: "Cab",
    icon: "🚕",
    baseFare: 45,
    perKmRate: 16,
    minFare: 60,
    avgSpeedKmh: 35,
    description: "Air-conditioned comfort & luggage room"
  }
};

// Commuter Membership Plans
const PASS_PLANS = {
  weekly: {
    id: "weekly",
    name: "Weekly Commuter Pass",
    badge: "⚡ Weekly Pass",
    price: 49,
    durationDays: 7,
    discountPercent: 20,
    maxDiscountPerRide: 30,
    freeRides: 0,
    perks: [
      "20% OFF every ride (up to ₹30/ride)",
      "Zero surge pricing during peak commute hours",
      "Valid for Bike, Auto & Cab"
    ]
  },
  monthly: {
    id: "monthly",
    name: "Monthly RidePass Pro",
    badge: "👑 RidePass Pro",
    price: 149,
    durationDays: 30,
    discountPercent: 30,
    maxDiscountPerRide: 50,
    freeRides: 2,
    freeRideMaxFare: 45,
    perks: [
      "30% OFF every ride (up to ₹50/ride)",
      "2 FREE short city rides (up to ₹45 each)",
      "Priority driver dispatch & zero surge fee"
    ]
  }
};

// Active Promo Codes
const PROMO_CODES = {
  RIDE20: {
    code: "RIDE20",
    label: "20% OFF (up to ₹25)",
    type: "percent",
    value: 20,
    maxDiscount: 25,
    minFare: 25
  },
  SAVE25: {
    code: "SAVE25",
    label: "Flat ₹25 OFF (min ₹50)",
    type: "flat",
    value: 25,
    maxDiscount: 25,
    minFare: 50
  },
  DAILY15: {
    code: "DAILY15",
    label: "Flat ₹15 OFF for daily travelers",
    type: "flat",
    value: 15,
    maxDiscount: 15,
    minFare: 30
  }
};

function getLoyaltyTier(completedRides = 0) {
  const rides = Number(completedRides || 0);
  if (rides >= 15) {
    return {
      tier: "Gold Daily Rider",
      badge: "🥇 Gold",
      discountPercent: 10,
      completedRides: rides,
      nextTier: null,
      ridesToNext: 0
    };
  }
  if (rides >= 5) {
    return {
      tier: "Silver Commuter",
      badge: "🥈 Silver",
      discountPercent: 5,
      completedRides: rides,
      nextTier: "Gold Daily Rider",
      ridesToNext: 15 - rides
    };
  }
  return {
    tier: "Explorer",
    badge: "🌱 Explorer",
    discountPercent: 0,
    completedRides: rides,
    nextTier: "Silver Commuter",
    ridesToNext: 5 - rides
  };
}

function getActivePass(user) {
  const membership = user?.membership;
  if (!membership || membership.plan === "none") return null;
  if (membership.expiresAt && new Date(membership.expiresAt) < new Date()) {
    return null;
  }
  return PASS_PLANS[membership.plan] || null;
}

function validatePromoCode(code, fareAmount = 0) {
  if (!code || typeof code !== "string") {
    return { valid: false, error: "Please enter a promo code." };
  }
  const normalized = code.trim().toUpperCase();
  const promo = PROMO_CODES[normalized];
  if (!promo) {
    return { valid: false, error: `Invalid promo code "${normalized}". Try RIDE20, SAVE25, or DAILY15.` };
  }
  if (fareAmount > 0 && fareAmount < promo.minFare) {
    return { valid: false, error: `${normalized} requires a minimum fare of ₹${promo.minFare}.` };
  }
  return { valid: true, promo };
}

function calculateFareForTier(distanceKm, tierKey = "Auto", options = {}) {
  const tier = VEHICLE_TIERS[tierKey] || VEHICLE_TIERS.Auto;
  const dist = Math.max(distanceKm, 0.5);

  const isParcel = options.serviceMode === "parcel";
  const baseFare = isParcel ? Math.max(tier.baseFare - 2, 12) : tier.baseFare;
  const rate = isParcel ? Math.max(tier.perKmRate - 1, 6) : tier.perKmRate;
  const minFare = isParcel ? Math.max(tier.minFare - 3, 22) : tier.minFare;
  const distanceFare = Math.round(dist * rate);
  const subtotal = Math.max(baseFare + distanceFare, minFare);
  const tax = Math.round(subtotal * 0.05); // 5% GST
  const originalTotal = subtotal + tax;

  const { user, promoCode } = options;
  const appliedPerks = [];
  let passDiscount = 0;
  let loyaltyDiscount = 0;
  let promoDiscount = 0;
  let usedFreeRidePass = false;

  // 1. Check Active Membership Pass
  const activePass = getActivePass(user);
  const freeRidesLeft = Number(user?.membership?.freeRidesRemaining || 0);

  if (activePass) {
    if (freeRidesLeft > 0 && originalTotal <= (activePass.freeRideMaxFare || 45)) {
      // Free ride pass covers the entire short trip!
      passDiscount = originalTotal;
      usedFreeRidePass = true;
      appliedPerks.push(`🎁 Free Pass Ride (${freeRidesLeft} left)`);
    } else {
      passDiscount = Math.min(
        Math.round((originalTotal * activePass.discountPercent) / 100),
        activePass.maxDiscountPerRide
      );
      if (passDiscount > 0) {
        appliedPerks.push(`${activePass.badge} (-${activePass.discountPercent}%)`);
      }
    }
  }

  // 2. Check Frequent Traveler Loyalty Tier (if not already a free ride)
  const loyalty = getLoyaltyTier(user?.completedRides || 0);
  if (!usedFreeRidePass && loyalty.discountPercent > 0) {
    const remainingAfterPass = Math.max(originalTotal - passDiscount, 0);
    loyaltyDiscount = Math.round((remainingAfterPass * loyalty.discountPercent) / 100);
    if (loyaltyDiscount > 0) {
      appliedPerks.push(`${loyalty.badge} (-${loyalty.discountPercent}%)`);
    }
  }

  // 3. Check Promo Code (if not already a free ride)
  let validPromoCode = null;
  if (!usedFreeRidePass && promoCode) {
    const promoCheck = validatePromoCode(promoCode, originalTotal);
    if (promoCheck.valid) {
      const { promo } = promoCheck;
      validPromoCode = promo.code;
      const remaining = Math.max(originalTotal - passDiscount - loyaltyDiscount, 0);
      if (promo.type === "percent") {
        promoDiscount = Math.min(Math.round((remaining * promo.value) / 100), promo.maxDiscount);
      } else {
        promoDiscount = Math.min(promo.value, remaining);
      }
      if (promoDiscount > 0) {
        appliedPerks.push(`🏷️ ${promo.code} (-₹${promoDiscount})`);
      }
    }
  }

  const rawDiscount = passDiscount + loyaltyDiscount + promoDiscount;
  let totalFare = Math.max(originalTotal - rawDiscount, 0);
  // Ensure minimum ₹10 payable on non-free rides so payment/driver flow remains realistic
  if (!usedFreeRidePass && rawDiscount > 0 && totalFare < 10) {
    totalFare = 10;
  }
  const totalDiscount = Math.max(originalTotal - totalFare, 0);

  // Approximate ETA in minutes based on average speed
  const etaMins = Math.max(Math.round((dist / tier.avgSpeedKmh) * 60) + 2, 3);

  return {
    vehicleType: tier.name,
    icon: tier.icon,
    description: tier.description,
    etaMins,
    distanceKm: dist,
    originalFare: originalTotal,
    discountAmount: totalDiscount,
    totalFare,
    appliedPromoCode: validPromoCode,
    appliedPerks,
    usedFreeRidePass,
    breakdown: {
      baseFare,
      distanceFare,
      tax,
      originalTotal,
      passDiscount,
      loyaltyDiscount,
      promoDiscount,
      discount: totalDiscount,
      total: totalFare
    }
  };
}

function calculateAllFares(distanceKm, options = {}) {
  return {
    distanceKm,
    options: {
      Bike: calculateFareForTier(distanceKm, "Bike", options),
      Auto: calculateFareForTier(distanceKm, "Auto", options),
      Cab: calculateFareForTier(distanceKm, "Cab", options)
    }
  };
}

module.exports = {
  calculateDistance,
  calculateFareForTier,
  calculateAllFares,
  getLoyaltyTier,
  getActivePass,
  validatePromoCode,
  VEHICLE_TIERS,
  PASS_PLANS,
  PROMO_CODES
};
