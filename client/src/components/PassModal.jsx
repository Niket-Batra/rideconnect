import { useState } from "react";
import api from "../api/axios";
import { useToast } from "./useToast";
import "./PassModal.css";

export default function PassModal({
  offersData,
  appliedPromo,
  onApplyPromo,
  onStatusUpdated,
  onClose
}) {
  const showToast = useToast();
  const [payVia, setPayVia] = useState("wallet"); // "wallet" | "upi"
  const [loadingPlan, setLoadingPlan] = useState(null);
  const [toppingUp, setToppingUp] = useState(false);

  const riderStatus = offersData?.riderStatus || {
    walletBalance: 250,
    membership: { plan: "none", freeRidesRemaining: 0 },
    activePass: null,
    completedRides: 0,
    rideStreak: 0,
    totalSavings: 0,
    loyalty: { tier: "Explorer", badge: "🌱 Explorer", discountPercent: 0, nextTier: "Silver Commuter", ridesToNext: 5 }
  };

  const plans = offersData?.plans || [];
  const promos = offersData?.promos || [];

  const streakProgress = riderStatus.rideStreak % 5;
  const streakPercent = Math.round((streakProgress / 5) * 100);

  const handleSubscribe = async (planId) => {
    setLoadingPlan(planId);
    try {
      const res = await api.post("/ride/pass/subscribe", {
        planId,
        paymentMethod: payVia
      });
      showToast(res.data.message, "success");
      onStatusUpdated?.(res.data.riderStatus);
    } catch (err) {
      showToast(err.response?.data?.error || "Could not activate pass.", "error");
    } finally {
      setLoadingPlan(null);
    }
  };

  const handleTopUp = async () => {
    setToppingUp(true);
    try {
      const res = await api.post("/ride/wallet/topup", { amount: 200 });
      showToast(res.data.message, "success");
      onStatusUpdated?.({
        ...riderStatus,
        walletBalance: res.data.walletBalance
      });
    } catch {
      showToast("Wallet top-up failed.", "error");
    } finally {
      setToppingUp(false);
    }
  };

  return (
    <div className="pass-overlay" role="dialog" aria-modal="true">
      <div className="pass-modal animate-pop">
        <div className="pass-header">
          <div>
            <span className="pass-eyebrow">LOYALTY & MEMBERSHIP</span>
            <h2>RidePass & Rewards</h2>
          </div>
          <button type="button" className="pass-close-x" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        {/* WALLET & LOYALTY SUMMARY */}
        <div className="loyalty-summary-grid">
          <div className="loyalty-card">
            <div className="loyalty-top-row">
              <span className="tier-pill">{riderStatus.loyalty?.badge || "🌱 Explorer"}</span>
              {riderStatus.loyalty?.discountPercent > 0 && (
                <span className="auto-off-tag">-{riderStatus.loyalty.discountPercent}% Auto OFF</span>
              )}
            </div>
            <div className="loyalty-tier-name">{riderStatus.loyalty?.tier}</div>
            <div className="loyalty-meta">
              {riderStatus.completedRides} rides · <strong>₹{riderStatus.totalSavings}</strong> lifetime saved
            </div>
          </div>

          <div className="wallet-card">
            <span className="wallet-label">RideConnect Wallet</span>
            <div className="wallet-row">
              <strong>₹{riderStatus.walletBalance}</strong>
              <button
                type="button"
                className="topup-btn"
                onClick={handleTopUp}
                disabled={toppingUp}
              >
                {toppingUp ? "..." : "+ ₹200"}
              </button>
            </div>
            <span className="wallet-hint">Instant zero-fee checkout</span>
          </div>
        </div>

        {/* DAILY COMMUTER STREAK */}
        <div className="streak-banner">
          <div className="streak-header">
            <span>🔥 Commuter Streak: <strong>{streakProgress}/5 rides</strong></span>
            <span className="streak-reward">Next Reward: ₹25 Cashback</span>
          </div>
          <div className="streak-track">
            <div className="streak-fill" style={{ width: `${streakPercent}%` }}></div>
          </div>
          <small>Complete {5 - streakProgress} more {5 - streakProgress === 1 ? "ride" : "rides"} to earn ₹25 wallet bonus automatically!</small>
        </div>

        {/* MEMBERSHIP PASS PLANS */}
        <div className="pass-section-header">
          <h3>🎫 Commuter Passes</h3>
          <div className="pass-pay-toggle">
            <button
              type="button"
              className={payVia === "wallet" ? "active" : ""}
              onClick={() => setPayVia("wallet")}
            >
              👛 Wallet
            </button>
            <button
              type="button"
              className={payVia === "upi" ? "active" : ""}
              onClick={() => setPayVia("upi")}
            >
              📱 UPI
            </button>
          </div>
        </div>

        <div className="plans-grid">
          {plans.map((plan) => {
            const isActive = riderStatus.membership?.plan === plan.id;
            return (
              <div key={plan.id} className={`plan-card ${isActive ? "plan-active" : ""} ${plan.id === "monthly" ? "plan-pro" : ""}`}>
                <div className="plan-top">
                  <span className="plan-badge">{plan.badge}</span>
                  <span className="plan-price">₹{plan.price}<small>/{plan.durationDays}d</small></span>
                </div>
                <h4>{plan.name}</h4>
                <ul className="plan-perks">
                  {plan.perks.map((perk, idx) => (
                    <li key={idx}>✓ {perk}</li>
                  ))}
                </ul>

                {isActive ? (
                  <div className="plan-active-pill">
                    ✓ Active Pass
                    {plan.id === "monthly" && riderStatus.membership?.freeRidesRemaining > 0 && (
                      <span> · {riderStatus.membership.freeRidesRemaining} free rides left</span>
                    )}
                  </div>
                ) : (
                  <button
                    type="button"
                    className="activate-plan-btn"
                    onClick={() => handleSubscribe(plan.id)}
                    disabled={loadingPlan === plan.id}
                  >
                    {loadingPlan === plan.id ? "Activating..." : `Activate for ₹${plan.price}`}
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* PROMO CODES */}
        <div className="promo-section">
          <h3>🏷️ Commuter & Frequent Rider Coupons</h3>
          <div className="promo-list">
            {promos.map((promo) => {
              const isApplied = appliedPromo === promo.code;
              return (
                <div key={promo.code} className={`promo-item ${isApplied ? "promo-applied" : ""}`}>
                  <div>
                    <div className="promo-code-tag">{promo.code}</div>
                    <div className="promo-desc">{promo.label}</div>
                  </div>
                  <button
                    type="button"
                    className="apply-promo-btn"
                    onClick={() => {
                      onApplyPromo?.(isApplied ? "" : promo.code);
                      if (!isApplied) onClose();
                    }}
                  >
                    {isApplied ? "Remove" : "Apply"}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
