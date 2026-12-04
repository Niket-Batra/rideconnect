import { useState } from "react";
import api from "../api/axios";
import { useToast } from "./useToast";
import "./ProfileDrawer.css";

export default function ProfileDrawer({
  user,
  offersData,
  walletBalance,
  onOpenPassModal,
  onOpenSosModal,
  onWalletUpdated,
  onUserUpdated,
  onLogout,
  onClose
}) {
  const showToast = useToast();
  const isDriver = user.role === "driver";
  const isWomanCaptain = Boolean(
    isDriver && (user.verifiedWomanCaptain || user.gender === "female")
  );
  const [subView, setSubView] = useState("main"); // "main" | "rides" | "help" | "notifications" | "settings" | "earnings" | "vehicle" | "safety"
  const [rides, setRides] = useState([]);
  const [loadingRides, setLoadingRides] = useState(false);
  const [toppingUp, setToppingUp] = useState(false);
  const [genderInput, setGenderInput] = useState(user.gender || "prefer_not_to_say");
  const [womenPreferredInput, setWomenPreferredInput] = useState(Boolean(user.womenOnlyPreferred));
  const [savingPrefs, setSavingPrefs] = useState(false);

  const riderStatus = offersData?.riderStatus || {
    walletBalance: walletBalance ?? user.walletBalance ?? 250,
    completedRides: user.completedRides || 0,
    rideStreak: user.rideStreak || 0,
    totalSavings: user.totalSavings || 0,
    loyalty: user.loyalty || { tier: "Explorer", badge: "🌱 Explorer", discountPercent: 0 },
    activePass: null
  };

  const driverEarnings = walletBalance ?? user.earnings ?? 420;
  const displayRating = Number(user.rating || (isDriver ? 4.8 : 4.9)).toFixed(2);
  const displayPhone = user.phone || "+91 98123 45678";
  const referralCode = `${(user.name || "RIDE").split(" ")[0].toUpperCase()}${isDriver ? "CAP250" : "50"}`;

  const handleOpenMyRides = async () => {
    setSubView("rides");
    setLoadingRides(true);
    try {
      const res = await api.get("/ride/history");
      setRides(res.data?.rides || []);
    } catch {
      setRides([]);
    } finally {
      setLoadingRides(false);
    }
  };

  const handleRefer = () => {
    navigator.clipboard?.writeText(referralCode);
    showToast(`Referral code ${referralCode} copied! Share to get ₹50 bonus.`, "success");
  };

  const handleTopUp = async () => {
    setToppingUp(true);
    try {
      const res = await api.post("/ride/wallet/topup", { amount: 200 });
      showToast(res.data.message, "success");
      onWalletUpdated?.(res.data.walletBalance);
    } catch {
      showToast("Wallet top-up failed.", "error");
    } finally {
      setToppingUp(false);
    }
  };

  const handleSavePreferences = async () => {
    setSavingPrefs(true);
    try {
      const res = await api.patch("/auth/preferences", {
        gender: genderInput,
        womenOnlyPreferred: womenPreferredInput
      });
      if (res.data?.user) {
        localStorage.setItem("user", JSON.stringify(res.data.user));
        onUserUpdated?.(res.data.user);
      }
      showToast("SheRide & profile preferences updated!", "success");
    } catch {
      showToast("Could not update preferences.", "error");
    } finally {
      setSavingPrefs(false);
    }
  };

  return (
    <div className="profile-overlay" role="dialog" aria-modal="true" onClick={onClose}>
      <aside className="profile-drawer" onClick={(e) => e.stopPropagation()}>
        {/* HEADER */}
        <div className="profile-header">
          {subView !== "main" ? (
            <button type="button" className="profile-back-btn" onClick={() => setSubView("main")}>
              ← Back
            </button>
          ) : (
            <h2>{isDriver ? "Captain Profile" : "Profile"}</h2>
          )}
          <button type="button" className="profile-close-btn" onClick={onClose} aria-label="Close Profile">
            ✕
          </button>
        </div>

        {/* MAIN PROFILE VIEW */}
        {subView === "main" && (
          <div className="profile-scroll-body">
            {/* Identity & Rating Summary Card */}
            <div className="profile-identity-card">
              <div className="identity-row" onClick={() => setSubView("settings")}>
                <div className="avatar-ring-wrap">
                  <svg className="avatar-progress-ring" viewBox="0 0 52 52">
                    <circle cx="26" cy="26" r="23" className="ring-bg" />
                    <circle cx="26" cy="26" r="23" className="ring-fg" />
                  </svg>
                  <div className={`avatar-inner-circle ${isWomanCaptain ? "captain-pink" : ""}`}>
                    {user.name?.charAt(0)?.toUpperCase() || "U"}
                  </div>
                </div>
                <div className="identity-info">
                  <strong>
                    {user.name || (isDriver ? "Captain" : "Rider")}
                    {isWomanCaptain && <span className="drawer-woman-pill">🌸 SheRide</span>}
                  </strong>
                  <span>
                    {isDriver
                      ? `${user.vehicleType || "Auto"} · ${user.vehicleNumber || "PB 11 AT 4521"}`
                      : displayPhone}
                  </span>
                </div>
                <span className="row-chevron">›</span>
              </div>

              <div className="identity-divider"></div>

              <button
                type="button"
                className="rating-summary-row"
                onClick={() =>
                  showToast(
                    isDriver
                      ? `Captain rating: ${displayRating} ★ · Verified Safe Partner`
                      : `Your RideConnect rating is ${displayRating} ★`,
                    "info"
                  )
                }
              >
                <span className="star-badge-icon">★</span>
                <span className="rating-text">
                  {displayRating} {isDriver ? "Captain Rating" : "My Rating"}
                </span>
                <span className="row-chevron">›</span>
              </button>
            </div>

            {/* DRIVER SNAPSHOT STRIP */}
            {isDriver && (
              <div className="driver-profile-stats">
                <div className="dps-cell">
                  <small>Earnings</small>
                  <strong>₹{driverEarnings}</strong>
                </div>
                <div className="dps-div"></div>
                <div className="dps-cell">
                  <small>Trips</small>
                  <strong>{user.completedRides || 0}</strong>
                </div>
                <div className="dps-div"></div>
                <div className="dps-cell">
                  <small>Duty</small>
                  <strong className={user.isOnline ? "duty-on" : "duty-off"}>
                    {user.isOnline ? "● Online" : "○ Offline"}
                  </strong>
                </div>
              </div>
            )}

            {/* ROLE-AWARE LIST MENU */}
            {isDriver ? (
              <div className="profile-menu-card">
                <button type="button" className="profile-menu-row" onClick={() => setSubView("earnings")}>
                  <span className="menu-icon">💰</span>
                  <div className="menu-text">
                    <strong>Earnings & Bank Payouts</strong>
                    <small className="green-sub">₹{driverEarnings} available · 0% pass fee cut</small>
                  </div>
                  <span className="row-chevron">›</span>
                </button>

                <button type="button" className="profile-menu-row" onClick={() => setSubView("vehicle")}>
                  <span className="menu-icon">🚘</span>
                  <div className="menu-text">
                    <strong>Vehicle & KYC Documents</strong>
                    <small>{user.vehicleType || "Auto"} · {user.vehicleNumber || "PB 11 AT 4521"} · Verified</small>
                  </div>
                  <span className="row-chevron">›</span>
                </button>

                <button type="button" className="profile-menu-row" onClick={handleOpenMyRides}>
                  <span className="menu-icon">🕒</span>
                  <div className="menu-text">
                    <strong>Completed Trips & Parcels</strong>
                    <small>{user.completedRides || 0} completed trips</small>
                  </div>
                  <span className="row-chevron">›</span>
                </button>

                <button type="button" className="profile-menu-row" onClick={() => setSubView("safety")}>
                  <span className="menu-icon">🛡️</span>
                  <div className="menu-text">
                    <strong>Captain Safety & SOS</strong>
                    <small>Start OTP, Drop-Off Check & 112/108</small>
                  </div>
                  <span className="row-chevron">›</span>
                </button>

                <button
                  type="button"
                  className="profile-menu-row"
                  onClick={() => {
                    navigator.clipboard?.writeText(referralCode);
                    showToast(`Captain code ${referralCode} copied! Refer a driver to earn ₹250.`, "success");
                  }}
                >
                  <span className="menu-icon">🎁</span>
                  <div className="menu-text">
                    <strong>Refer a Captain</strong>
                    <small className="green-sub">Earn ₹250 bonus · Code: {referralCode}</small>
                  </div>
                  <span className="row-chevron">›</span>
                </button>

                <button type="button" className="profile-menu-row" onClick={() => setSubView("help")}>
                  <span className="menu-icon">❓</span>
                  <div className="menu-text">
                    <strong>Captain Help & Support</strong>
                  </div>
                  <span className="row-chevron">›</span>
                </button>

                <button type="button" className="profile-menu-row" onClick={() => setSubView("notifications")}>
                  <span className="menu-icon">🔔</span>
                  <div className="menu-text">
                    <strong>Captain Alerts</strong>
                  </div>
                  <span className="row-chevron">›</span>
                </button>

                <button type="button" className="profile-menu-row" onClick={() => setSubView("settings")}>
                  <span className="menu-icon">⚙️</span>
                  <div className="menu-text">
                    <strong>Captain Settings</strong>
                    <small>{isWomanCaptain ? "Verified Woman Captain active" : "Profile & SheRide status"}</small>
                  </div>
                  <span className="row-chevron">›</span>
                </button>
              </div>
            ) : (
              <div className="profile-menu-card">
                <button type="button" className="profile-menu-row" onClick={() => setSubView("help")}>
                  <span className="menu-icon">❓</span>
                  <div className="menu-text">
                    <strong>Help</strong>
                  </div>
                  <span className="row-chevron">›</span>
                </button>

                <button type="button" className="profile-menu-row" onClick={handleTopUp} disabled={toppingUp}>
                  <span className="menu-icon">💳</span>
                  <div className="menu-text">
                    <strong>Payment & Wallet</strong>
                    <small>₹{walletBalance ?? riderStatus.walletBalance} available · Tap to +₹200</small>
                  </div>
                  <span className="row-chevron">›</span>
                </button>

                <button type="button" className="profile-menu-row" onClick={handleOpenMyRides}>
                  <span className="menu-icon">🕒</span>
                  <div className="menu-text">
                    <strong>My Rides</strong>
                    <small>{riderStatus.completedRides} completed trips</small>
                  </div>
                  <span className="row-chevron">›</span>
                </button>

                <button
                  type="button"
                  className="profile-menu-row"
                  onClick={() => {
                    onClose();
                    onOpenSosModal?.();
                  }}
                >
                  <span className="menu-icon">🛡️</span>
                  <div className="menu-text">
                    <strong>Safety</strong>
                    <small>4-Digit OTP, SOS & Live Share</small>
                  </div>
                  <span className="row-chevron">›</span>
                </button>

                <button type="button" className="profile-menu-row" onClick={handleRefer}>
                  <span className="menu-icon">🎁</span>
                  <div className="menu-text">
                    <strong>Refer and Earn</strong>
                    <small className="green-sub">Get ₹50 · Code: {referralCode}</small>
                  </div>
                  <span className="row-chevron">›</span>
                </button>

                <button
                  type="button"
                  className="profile-menu-row"
                  onClick={() => {
                    if (onOpenPassModal) {
                      onClose();
                      onOpenPassModal();
                    } else {
                      showToast(`${riderStatus.loyalty?.badge} · ₹${riderStatus.totalSavings} saved!`, "info");
                    }
                  }}
                >
                  <span className="menu-icon">🏅</span>
                  <div className="menu-text">
                    <strong>My Rewards</strong>
                    <small>{riderStatus.loyalty?.tier} · Saved ₹{riderStatus.totalSavings}</small>
                  </div>
                  <span className="row-chevron">›</span>
                </button>

                <button
                  type="button"
                  className="profile-menu-row"
                  onClick={() => {
                    onClose();
                    onOpenPassModal?.();
                  }}
                >
                  <span className="menu-icon">🎫</span>
                  <div className="menu-text">
                    <strong>RidePass</strong>
                    <small>
                      {riderStatus.activePass ? riderStatus.activePass.name : "Save up to 30% on daily rides"}
                    </small>
                  </div>
                  <span className="row-chevron">›</span>
                </button>

                <button
                  type="button"
                  className="profile-menu-row"
                  onClick={() => {
                    if (onOpenPassModal) {
                      onClose();
                      onOpenPassModal();
                    } else {
                      showToast(`Wallet Balance: ₹${walletBalance ?? riderStatus.walletBalance}`, "info");
                    }
                  }}
                >
                  <span className="menu-icon">🪙</span>
                  <div className="menu-text">
                    <strong>RideCoins</strong>
                    <small>₹{walletBalance ?? riderStatus.walletBalance} wallet credits</small>
                  </div>
                  <span className="row-chevron">›</span>
                </button>

                <button type="button" className="profile-menu-row" onClick={() => setSubView("notifications")}>
                  <span className="menu-icon">🔔</span>
                  <div className="menu-text">
                    <strong>Notifications</strong>
                  </div>
                  <span className="row-chevron">›</span>
                </button>

                <button type="button" className="profile-menu-row" onClick={() => setSubView("settings")}>
                  <span className="menu-icon">⚙️</span>
                  <div className="menu-text">
                    <strong>Settings</strong>
                  </div>
                  <span className="row-chevron">›</span>
                </button>
              </div>
            )}

            {/* Bottom Partner Banner (from reference screenshot 2) */}
            {user.role !== "driver" ? (
              <div
                className="partner-promo-banner"
                onClick={() => {
                  onClose();
                  onLogout();
                }}
              >
                <div className="ppb-copy">
                  <strong>Earn money with RideConnect</strong>
                  <span>Become a Driver Partner →</span>
                </div>
                <div className="ppb-art">🛺</div>
              </div>
            ) : (
              <div className="partner-promo-banner">
                <div className="ppb-copy">
                  <strong>
                    {user.verifiedWomanCaptain || user.gender === "female"
                      ? "🌸 Verified Woman Captain"
                      : "Verified Driver Partner"}
                  </strong>
                  <span>{user.vehicleType || "Auto"} · {user.vehicleNumber || "PB 11 AT 4521"}</span>
                </div>
                <div className="ppb-art">
                  {user.verifiedWomanCaptain || user.gender === "female" ? "🌸" : "🛡️"}
                </div>
              </div>
            )}

            {/* Log out button moved cleanly inside Profile */}
            <button type="button" className="profile-logout-btn" onClick={onLogout}>
              🚪 Log out
            </button>
          </div>
        )}

        {/* SUBVIEW: DRIVER EARNINGS & BANK PAYOUT */}
        {subView === "earnings" && (
          <div className="profile-subview">
            <h3>💰 Earnings & Bank Payouts</h3>
            <div className="driver-payout-hero">
              <small>Available Payout Balance</small>
              <strong>₹{driverEarnings}</strong>
              <span>Instant IMPS transfer · Zero commission cut on RidePass trips</span>
            </div>
            <div className="info-panel-card">
              <strong>Linked Settlement Account</strong>
              <p>ICICI Bank ·••• 4521 · Instant UPI Settlement Active</p>
            </div>
            <div className="info-panel-card">
              <strong>Trip Volume</strong>
              <p>{user.completedRides || 0} completed trips · Rating ★ {displayRating}</p>
            </div>
            <button
              type="button"
              className="save-pref-btn"
              onClick={() =>
                showToast(`Instant payout request of ₹${driverEarnings} sent to bank ••4521!`, "success")
              }
            >
              Withdraw ₹{driverEarnings} to Bank →
            </button>
          </div>
        )}

        {/* SUBVIEW: DRIVER VEHICLE & KYC DOCUMENTS */}
        {subView === "vehicle" && (
          <div className="profile-subview">
            <h3>🚘 Vehicle & KYC Documents</h3>
            <div className="info-panel-card">
              <strong>Vehicle Model & Plate</strong>
              <p>{user.vehicleType || "Auto"} · {user.vehicleNumber || "PB 11 AT 4521"}</p>
            </div>
            <div className="info-panel-card">
              <strong>Driving License & KYC</strong>
              <p style={{ color: "#138808", fontWeight: 700 }}>✓ Aadhaar & Commercial DL Verified</p>
            </div>
            <div className="info-panel-card">
              <strong>RC & Motor Insurance</strong>
              <p style={{ color: "#138808", fontWeight: 700 }}>✓ Active & Valid for City Dispatch</p>
            </div>
            <div className="info-panel-card">
              <strong>SheRide Verification Status</strong>
              <p>
                {isWomanCaptain
                  ? "🌸 Verified Woman Captain — eligible for priority SheRide alerts."
                  : "Standard Verified Captain Pool"}
              </p>
            </div>
          </div>
        )}

        {/* SUBVIEW: DRIVER SAFETY */}
        {subView === "safety" && (
          <div className="profile-subview">
            <h3>🛡️ Captain Safety & Protocols</h3>
            <div className="info-panel-card">
              <strong>Two-Way Zero-Trust OTP</strong>
              <p>Verify the Rider&apos;s 4-digit Start OTP at pickup and obtain Drop-Off confirmation or OTP before ending.</p>
            </div>
            <div className="info-panel-card">
              <strong>Privacy Protection</strong>
              <p>Rider numbers stay masked; coordinate safely using pre-trip quick chat.</p>
            </div>
            <div className="driver-sos-row">
              <a href="tel:112" className="driver-sos-btn police">📞 Call Police (112)</a>
              <a href="tel:108" className="driver-sos-btn med">🚑 Medical (108)</a>
            </div>
          </div>
        )}

        {/* SUBVIEW: MY RIDES / TRIPS HISTORY */}
        {subView === "rides" && (
          <div className="profile-subview">
            <h3>{isDriver ? "🕒 Completed Trips & Payouts" : "🕒 My Past Rides"}</h3>
            {loadingRides ? (
              <p className="subview-muted">Loading trip history...</p>
            ) : rides.length === 0 ? (
              <p className="subview-muted">
                {isDriver ? "No completed trips recorded yet. Accept a ride to earn!" : "No completed rides yet. Book your first ride!"}
              </p>
            ) : (
              <div className="history-list">
                {rides.map((r) => (
                  <div key={r._id} className="history-card">
                    <div className="hc-top">
                      <span className="hc-veh">
                        {r.serviceMode === "parcel" ? "📦 Parcel · " : ""}
                        {r.vehicleType === "Bike" ? "🏍️" : r.vehicleType === "Cab" ? "🚕" : "🛺"} {r.vehicleType}
                      </span>
                      <strong className="hc-fare">
                        {isDriver ? `+₹${r.originalFare || r.fare}` : `₹${r.fare}`}
                      </strong>
                    </div>
                    <div className="hc-route">
                      <div><span className="dot-g">●</span> {r.pickupAddress}</div>
                      <div><span className="dot-s">●</span> {r.dropoffAddress}</div>
                    </div>
                    <div className="hc-meta">
                      <span>{new Date(r.createdAt).toLocaleDateString()}</span>
                      {!isDriver && r.discountAmount > 0 && (
                        <span className="hc-saved">Saved ₹{r.discountAmount}</span>
                      )}
                      {isDriver && <span className="hc-saved">Paid ({r.paymentMethod || "UPI"})</span>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* SUBVIEW: HELP */}
        {subView === "help" && (
          <div className="profile-subview">
            <h3>{isDriver ? "❓ Captain Help & Support" : "❓ Help & Support"}</h3>
            {isDriver ? (
              <>
                <div className="info-panel-card">
                  <strong>How do Start & Drop-Off OTPs work?</strong>
                  <p>Enter the 4-digit Start OTP from the rider before moving. At drop-off, request confirmation or enter their Drop-Off OTP.</p>
                </div>
                <div className="info-panel-card">
                  <strong>Do RidePass discounts reduce my earnings?</strong>
                  <p>Never. RideConnect subsidizes commuter passes and promo coupons so you receive 100% of the base trip fare.</p>
                </div>
                <div className="info-panel-card">
                  <strong>24x7 Captain Helpline</strong>
                  <p>Email: captains@rideconnect.in · Toll-Free: 1800-120-RIDE</p>
                </div>
              </>
            ) : (
              <>
                <div className="info-panel-card">
                  <strong>How does 4-Digit OTP work?</strong>
                  <p>Before your driver can begin the ride, share the 4-digit PIN visible on your active ride card.</p>
                </div>
                <div className="info-panel-card">
                  <strong>How do I get Streak Cashback?</strong>
                  <p>Every 5th completed ride automatically credits ₹25 to your RideConnect Wallet.</p>
                </div>
                <div className="info-panel-card">
                  <strong>24x7 Support Desk</strong>
                  <p>Email: support@rideconnect.in · Helpline: 1800-120-RIDE</p>
                </div>
              </>
            )}
          </div>
        )}

        {/* SUBVIEW: NOTIFICATIONS */}
        {subView === "notifications" && (
          <div className="profile-subview">
            <h3>{isDriver ? "🔔 Captain Alerts" : "🔔 Notifications"}</h3>
            {isDriver ? (
              <>
                <div className="info-panel-card">
                  <strong>💰 Zero-Commission Subsidy Active</strong>
                  <p>You keep full original fares on all RidePass & promo-discounted rides.</p>
                </div>
                <div className="info-panel-card">
                  <strong>{isWomanCaptain ? "🌸 SheRide Priority Enabled" : "📡 City Dispatch Active"}</strong>
                  <p>
                    {isWomanCaptain
                      ? "You are connected to the Verified Women Captain priority pool."
                      : "Keep Simulator or Real GPS active to receive instant nearby ride & parcel pings."}
                  </p>
                </div>
              </>
            ) : (
              <>
                <div className="info-panel-card">
                  <strong>🔥 Streak Alert</strong>
                  <p>You are at {(riderStatus.rideStreak || 0) % 5}/5 rides toward your next ₹25 cashback bonus!</p>
                </div>
                <div className="info-panel-card">
                  <strong>🏷️ Promo Available</strong>
                  <p>Use code <strong>RIDE20</strong> for 20% OFF on your next city ride.</p>
                </div>
              </>
            )}
          </div>
        )}

        {/* SUBVIEW: SETTINGS */}
        {subView === "settings" && (
          <div className="profile-subview">
            <h3>⚙️ Account & SheRide Preferences</h3>
            <div className="info-panel-card">
              <strong>Name</strong>
              <p>{user.name}</p>
            </div>
            <div className="info-panel-card">
              <strong>Email</strong>
              <p>{user.email}</p>
            </div>
            <div className="info-panel-card">
              <strong>Phone</strong>
              <p>{displayPhone}</p>
            </div>
            <div className="info-panel-card">
              <strong>Role</strong>
              <p style={{ textTransform: "capitalize" }}>{user.role || "Rider"}</p>
            </div>

            <div className="info-panel-card sheride-pref-card">
              <strong>{user.role === "driver" ? "🌸 Gender & Captain Verification" : "⚙️ Gender & Safety Preferences"}</strong>
              <select
                className="pref-select"
                value={genderInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setGenderInput(val);
                  if (val !== "female" && val !== "other") {
                    setWomenPreferredInput(false);
                  }
                }}
              >
                <option value="prefer_not_to_say">Prefer not to say</option>
                <option value="female">👩 Woman / Female</option>
                <option value="male">👨 Man / Male</option>
                <option value="other">Non-binary / Other</option>
              </select>

              {user.role !== "driver" ? (
                genderInput === "female" || genderInput === "other" ? (
                  <label className="pref-checkbox-row">
                    <input
                      type="checkbox"
                      checked={womenPreferredInput}
                      onChange={(e) => setWomenPreferredInput(e.target.checked)}
                    />
                    <span>Default to SheRide (Prefer Verified Women Captains)</span>
                  </label>
                ) : (
                  <p className="pref-captain-note">
                    SheRide Women-Captain matching is available for women riders.
                  </p>
                )
              ) : (
                <p className="pref-captain-note">
                  {genderInput === "female"
                    ? "🌸 Verified Woman Captain badge active for SheRide trips."
                    : "Set gender to Female to enable Verified Woman Captain status."}
                </p>
              )}

              <button
                type="button"
                className="save-pref-btn"
                onClick={handleSavePreferences}
                disabled={savingPrefs}
              >
                {savingPrefs ? "Saving..." : "Save Safety Preferences"}
              </button>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
