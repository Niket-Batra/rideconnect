import { useState } from "react";
import { Autocomplete } from "@react-google-maps/api";
import "./RiderHome.css";

const QUICK_DESTINATIONS = [
  {
    id: "station",
    icon: "🚉",
    name: "Railway Station",
    coords: { lat: 30.3255, lng: 76.3811 }
  },
  {
    id: "mall",
    icon: "🛍️",
    name: "City Center Mall",
    coords: { lat: 30.3398, lng: 76.3869 }
  },
  {
    id: "techpark",
    icon: "🏢",
    name: "Metro Tech Park",
    coords: { lat: 30.3620, lng: 76.3750 }
  }
];

const SERVICES = [
  {
    id: "Bike",
    icon: "🏍️",
    title: "Bike",
    priceHint: "From ₹25",
    desc: "Fastest through traffic"
  },
  {
    id: "Auto",
    icon: "🛺",
    title: "Auto",
    priceHint: "From ₹30",
    desc: "Everyday doorstep rides"
  },
  {
    id: "Cab",
    icon: "🚕",
    title: "Cab",
    priceHint: "From ₹60",
    desc: "Spacious AC comfort"
  }
];

const PARCEL_CATEGORIES = [
  {
    id: "Documents",
    icon: "📄",
    title: "Documents",
    priceHint: "From ₹22",
    desc: "IDs, files & envelopes",
    vehicleType: "Bike"
  },
  {
    id: "Keys",
    icon: "🔑",
    title: "Keys",
    priceHint: "From ₹22",
    desc: "Home, office & bike keys",
    vehicleType: "Bike"
  },
  {
    id: "Food / Tiffin",
    icon: "🍱",
    title: "Food / Tiffin",
    priceHint: "From ₹25",
    desc: "Home meals & parcels",
    vehicleType: "Bike"
  },
  {
    id: "Box / Package",
    icon: "📦",
    title: "Box / Package",
    priceHint: "From ₹32",
    desc: "Gifts, bags up to 10 kg",
    vehicleType: "Auto"
  }
];

export default function RiderHome({
  user,
  isLoaded,
  offersData,
  walletBalance,
  appliedPromo,
  onStartBooking,
  onOpenPassModal
}) {
  const [homeMode, setHomeMode] = useState("ride"); // "ride" | "parcel"
  const [searchText, setSearchText] = useState("");
  const [homeAutocomplete, setHomeAutocomplete] = useState(null);

  const riderStatus = offersData?.riderStatus || {
    walletBalance,
    membership: { plan: "none", freeRidesRemaining: 0 },
    activePass: null,
    rideStreak: user.rideStreak || 0,
    totalSavings: user.totalSavings || 0,
    loyalty: user.loyalty || { tier: "Explorer", badge: "🌱 Explorer", discountPercent: 0 }
  };

  const promos = (offersData?.promos || []).slice(0, 2);
  const streakProgress = (riderStatus.rideStreak || 0) % 5;

  const handleHomePlaceChanged = () => {
    if (!homeAutocomplete) return;
    const place = homeAutocomplete.getPlace();
    if (!place.geometry?.location) return;
    onStartBooking({
      serviceMode: homeMode,
      vehicleType: homeMode === "parcel" ? "Bike" : undefined,
      dropoff: {
        lat: place.geometry.location.lat(),
        lng: place.geometry.location.lng()
      },
      destination: place.formatted_address || place.name
    });
  };

  return (
    <div className="rider-home-container">
      <div className="rider-home-inner">
        {/* 1. CLEAN SEARCH HERO */}
        <section className="home-hero-card">
          <div className="hero-header-bar">
            <div className="hero-greeting-pill">
              <span>{riderStatus.loyalty?.badge || "🌱 Explorer"}</span>
              {riderStatus.loyalty?.discountPercent > 0 && (
                <span className="hero-discount-chip">-{riderStatus.loyalty.discountPercent}% OFF</span>
              )}
            </div>
            <span className="hero-wallet-pill">
              👛 Wallet <strong>₹{walletBalance}</strong>
            </span>
          </div>

          <div className="home-mode-tabs" role="tablist" aria-label="Service Mode">
            <button
              type="button"
              role="tab"
              aria-selected={homeMode === "ride"}
              className={`home-mode-tab ${homeMode === "ride" ? "active" : ""}`}
              onClick={() => setHomeMode("ride")}
            >
              🚗 Passenger Ride
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={homeMode === "parcel"}
              className={`home-mode-tab ${homeMode === "parcel" ? "active parcel" : ""}`}
              onClick={() => setHomeMode("parcel")}
            >
              📦 Send Parcel
            </button>
          </div>

          <h1>
            {homeMode === "parcel"
              ? `Send parcels safely across the city, ${user.name?.split(" ")[0] || "Rider"}`
              : `Where are you headed, ${user.name?.split(" ")[0] || "Rider"}?`}
          </h1>

          <div className="hero-search-row">
            <div className="hero-search-box">
              <span className="search-pin">🔍</span>
              {isLoaded ? (
                <Autocomplete
                  onLoad={(auto) => setHomeAutocomplete(auto)}
                  onPlaceChanged={handleHomePlaceChanged}
                  options={{ componentRestrictions: { country: "in" } }}
                >
                  <input
                    type="text"
                    placeholder={
                      homeMode === "parcel"
                        ? "Where should we deliver the parcel?"
                        : "Enter drop location..."
                    }
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                  />
                </Autocomplete>
              ) : (
                <input
                  type="text"
                  placeholder={
                    homeMode === "parcel"
                      ? "Where should we deliver the parcel?"
                      : "Enter drop location..."
                  }
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                />
              )}
            </div>
            <button
              type="button"
              className="hero-map-cta"
              onClick={() =>
                onStartBooking({
                  serviceMode: homeMode,
                  vehicleType: homeMode === "parcel" ? "Bike" : undefined
                })
              }
            >
              {homeMode === "parcel" ? "Send Parcel →" : "Book Ride →"}
            </button>
          </div>

          <div className="quick-dest-chips">
            {QUICK_DESTINATIONS.map((dest) => (
              <button
                key={dest.id}
                type="button"
                className="quick-dest-chip"
                onClick={() =>
                  onStartBooking({
                    serviceMode: homeMode,
                    vehicleType: homeMode === "parcel" ? "Bike" : undefined,
                    dropoff: dest.coords,
                    destination: dest.name
                  })
                }
              >
                <span>{dest.icon}</span>
                <span>{dest.name}</span>
              </button>
            ))}
          </div>
        </section>

        {/* 2. MINIMAL VEHICLE SERVICES OR PARCEL CATEGORIES ROW */}
        <section className="home-section">
          <div className="section-title-row">
            <h2>{homeMode === "parcel" ? "Express Parcel Categories" : "Explore Rides"}</h2>
            <button
              type="button"
              className="text-link-btn"
              onClick={() =>
                onStartBooking({
                  serviceMode: homeMode,
                  vehicleType: homeMode === "parcel" ? "Bike" : undefined
                })
              }
            >
              Open Map →
            </button>
          </div>

          {homeMode === "ride" ? (
            <div className="services-grid">
              {SERVICES.map((svc) => (
                <button
                  key={svc.id}
                  type="button"
                  className="service-card"
                  onClick={() => onStartBooking({ serviceMode: "ride", vehicleType: svc.id })}
                >
                  <div className="svc-icon-wrap">{svc.icon}</div>
                  <div className="svc-info">
                    <div className="svc-name-line">
                      <h3>{svc.title}</h3>
                      <span className="svc-price">{svc.priceHint}</span>
                    </div>
                    <p>{svc.desc}</p>
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <div className="services-grid parcel-grid">
              {PARCEL_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  className="service-card parcel-card"
                  onClick={() =>
                    onStartBooking({
                      serviceMode: "parcel",
                      parcelCategory: cat.id,
                      vehicleType: cat.vehicleType
                    })
                  }
                >
                  <div className="svc-icon-wrap">{cat.icon}</div>
                  <div className="svc-info">
                    <div className="svc-name-line">
                      <h3>{cat.title}</h3>
                      <span className="svc-price">{cat.priceHint}</span>
                    </div>
                    <p>{cat.desc}</p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* 3. CLEAN 2-CARD DEALS & REWARDS HIGHLIGHTS */}
        <section className="home-section">
          <div className="section-title-row">
            <h2>Passes & Deals</h2>
            <button type="button" className="text-link-btn" onClick={onOpenPassModal}>
              All Offers →
            </button>
          </div>

          <div className="deals-highlight-grid">
            {/* RidePass & Streak Card */}
            <div className="deal-pass-spotlight">
              <div className="dps-top">
                <span className="dps-badge">
                  {riderStatus.activePass ? riderStatus.activePass.badge : "👑 RidePass Pro"}
                </span>
                <span className="dps-streak">🔥 {streakProgress}/5 Streak</span>
              </div>
              <h3>
                {riderStatus.activePass
                  ? `${riderStatus.activePass.name} Active`
                  : "Save up to 30% on daily rides"}
              </h3>
              <p>
                {riderStatus.activePass
                  ? `Enjoying ${riderStatus.activePass.discountPercent}% OFF every ride · Saved ₹${riderStatus.totalSavings} total`
                  : "Weekly Pass at ₹49 · Monthly Pro with 2 free rides at ₹149"}
              </p>
              <button type="button" className="dps-cta" onClick={onOpenPassModal}>
                {riderStatus.activePass ? "Manage Pass & Rewards →" : "Explore Passes →"}
              </button>
            </div>

            {/* Clean Promo Codes Card */}
            <div className="deal-coupons-card">
              <div className="dcc-head">
                <strong>🏷️ Student & Daily Coupons</strong>
                <span>Tap to apply</span>
              </div>
              <div className="dcc-list">
                {promos.map((promo) => {
                  const isApplied = appliedPromo === promo.code;
                  return (
                    <div key={promo.code} className="dcc-row">
                      <div>
                        <span className="dcc-code">{promo.code}</span>
                        <small>{promo.label}</small>
                      </div>
                      <button
                        type="button"
                        className={`dcc-btn ${isApplied ? "applied" : ""}`}
                        onClick={() => onStartBooking({ promoCode: promo.code })}
                      >
                        {isApplied ? "Applied ✓" : "Apply"}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Minimal Safety Strip */}
        <footer className="home-safety-strip">
          <span>🔒 4-Digit Start OTP</span>
          <span>·</span>
          <span>📡 Live Family Share</span>
          <span>·</span>
          <span>🛡️ 24x7 SOS Support</span>
        </footer>
      </div>
    </div>
  );
}
