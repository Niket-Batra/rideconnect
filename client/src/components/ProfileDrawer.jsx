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
  const [subView, setSubView] = useState("main"); // "main" | "rides" | "help" | "notifications" | "settings"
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

  const displayRating = Number(user.rating || 4.9).toFixed(2);
  const displayPhone = user.phone || "+91 98123 45678";
  const referralCode = `${(user.name || "RIDE").split(" ")[0].toUpperCase()}50`;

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
            <h2>Profile</h2>
          )}
          <button type="button" className="profile-close-btn" onClick={onClose} aria-label="Close Profile">
            ✕
          </button>
        </div>

        {/* MAIN PROFILE VIEW (MATCHING REFERENCE SCREENSHOT LAYOUT) */}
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
                  <div className="avatar-inner-circle">
                    {user.name?.charAt(0)?.toUpperCase() || "U"}
                  </div>
                </div>
                <div className="identity-info">
                  <strong>{user.name || "Rider"}</strong>
                  <span>{displayPhone}</span>
                </div>
                <span className="row-chevron">›</span>
              </div>

              <div className="identity-divider"></div>

              <button
                type="button"
                className="rating-summary-row"
                onClick={() => showToast(`Your RideConnect rating is ${displayRating} ★`, "info")}
              >
                <span className="star-badge-icon">★</span>
                <span className="rating-text">{displayRating} My Rating</span>
                <span className="row-chevron">›</span>
              </button>
            </div>

            {/* Clean List Menu */}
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

              {user.role !== "driver" && (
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
              )}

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

        {/* SUBVIEW: MY RIDES HISTORY */}
        {subView === "rides" && (
          <div className="profile-subview">
            <h3>🕒 My Past Rides</h3>
            {loadingRides ? (
              <p className="subview-muted">Loading ride history...</p>
            ) : rides.length === 0 ? (
              <p className="subview-muted">No completed rides yet. Book your first ride!</p>
            ) : (
              <div className="history-list">
                {rides.map((r) => (
                  <div key={r._id} className="history-card">
                    <div className="hc-top">
                      <span className="hc-veh">
                        {r.serviceMode === "parcel"
                          ? "📦 Parcel · "
                          : ""}
                        {r.vehicleType === "Bike" ? "🏍️" : r.vehicleType === "Cab" ? "🚕" : "🛺"} {r.vehicleType}
                      </span>
                      <strong className="hc-fare">₹{r.fare}</strong>
                    </div>
                    <div className="hc-route">
                      <div><span className="dot-g">●</span> {r.pickupAddress}</div>
                      <div><span className="dot-s">●</span> {r.dropoffAddress}</div>
                    </div>
                    <div className="hc-meta">
                      <span>{new Date(r.createdAt).toLocaleDateString()}</span>
                      {r.discountAmount > 0 && <span className="hc-saved">Saved ₹{r.discountAmount}</span>}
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
            <h3>❓ Help & Support</h3>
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
          </div>
        )}

        {/* SUBVIEW: NOTIFICATIONS */}
        {subView === "notifications" && (
          <div className="profile-subview">
            <h3>🔔 Notifications</h3>
            <div className="info-panel-card">
              <strong>🔥 Streak Alert</strong>
              <p>You are at {(riderStatus.rideStreak || 0) % 5}/5 rides toward your next ₹25 cashback bonus!</p>
            </div>
            <div className="info-panel-card">
              <strong>🏷️ Promo Available</strong>
              <p>Use code <strong>RIDE20</strong> for 20% OFF on your next city ride.</p>
            </div>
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
