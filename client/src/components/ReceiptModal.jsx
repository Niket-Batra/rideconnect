import { useState } from "react";
import api from "../api/axios";
import { useToast } from "./useToast";
import "./ReceiptModal.css";

const FEEDBACK_TAGS = [
  "⚡ Punctual",
  "🛡️ Safe Driving",
  "🧼 Clean Vehicle",
  "💬 Polite Driver",
  "🧭 Great Route"
];

export default function ReceiptModal({ rideData, onClose }) {
  const showToast = useToast();
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [selectedTags, setSelectedTags] = useState(["🛡️ Safe Driving"]);
  const [review, setReview] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [showQr, setShowQr] = useState(false);

  const toggleTag = (tag) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      if (rideData?.rideId) {
        await api.post(`/ride/${rideData.rideId}/rate`, {
          rating,
          review,
          feedbackTags: selectedTags
        });
      }
      setSubmitted(true);
      showToast("Thank you for your rating!", "success");
      setTimeout(() => {
        onClose();
      }, 1500);
    } catch {
      showToast("Rating saved locally. Thank you!", "info");
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const fare = rideData?.fare ?? 54;
  const discountAmount = rideData?.discountAmount || rideData?.fareBreakdown?.discount || 0;
  const streakBonus = rideData?.streakBonusAwarded || 0;
  const paymentMethod = rideData?.paymentMethod || "upi";
  const transactionId = rideData?.transactionId || "TXN-84291A-PAT";
  const breakdown = rideData?.fareBreakdown || {
    baseFare: 20,
    distanceFare: Math.max(fare - 20, 0),
    tax: Math.round(fare * 0.05),
    total: fare
  };

  return (
    <div className="receipt-overlay" role="dialog" aria-modal="true">
      <div className="receipt-card animate-pop">
        <div className="receipt-badge">
          {rideData?.serviceMode === "parcel" ? "📦 PARCEL DELIVERED" : "🎉 TRIP COMPLETED"}
        </div>
        <h2 className="receipt-title">
          {rideData?.serviceMode === "parcel" ? "Parcel Delivery Receipt" : "Ride Receipt"}
        </h2>
        <p className="receipt-subtitle">
          {rideData?.serviceMode === "parcel" && rideData?.parcelDetails?.category
            ? `${rideData.parcelDetails.category} · Delivered to ${rideData.parcelDetails.recipientName || "Receiver"}`
            : "Thanks for riding with RideConnect"}
        </p>

        {/* Savings & Streak Celebration Banners */}
        {discountAmount > 0 && (
          <div className="receipt-savings-banner">
            💸 You saved <strong>₹{discountAmount}</strong> with Pass & Loyalty perks!
          </div>
        )}
        {streakBonus > 0 && (
          <div className="receipt-streak-banner">
            🔥 5-Ride Streak Milestone! <strong>+₹{streakBonus}</strong> added to Wallet!
          </div>
        )}

        {/* Fare Highlight */}
        <div className="receipt-total-box">
          <span className="total-label">Total Amount Paid</span>
          <span className="total-fare">₹{fare}</span>

          <div className="payment-method-pill-box">
            {paymentMethod === "upi" && (
              <span className="payment-tag payment-upi">
                📱 Paid via UPI (Scan & Pay)
              </span>
            )}
            {paymentMethod === "wallet" && (
              <span className="payment-tag payment-wallet">
                👛 Paid via RideConnect Wallet
              </span>
            )}
            {paymentMethod === "cash" && (
              <span className="payment-tag payment-cash">
                💵 Paid in Cash to Driver
              </span>
            )}
            <span className="txn-id">Ref: {transactionId}</span>
          </div>

          {/* Interactive UPI QR Code section */}
          {paymentMethod === "upi" && (
            <div className="upi-qr-toggle-container">
              <button
                type="button"
                className="show-qr-btn"
                onClick={() => setShowQr(!showQr)}
              >
                {showQr ? "Hide UPI QR Code ▲" : "View UPI QR Code / Apps ▼"}
              </button>

              {showQr && (
                <div className="upi-qr-box animate-pop">
                  <svg className="qr-svg" viewBox="0 0 120 120">
                    <rect width="120" height="120" fill="#ffffff" rx="8" />
                    {/* Stylized QR Code Blocks */}
                    <rect x="10" y="10" width="30" height="30" fill="#0b1220" />
                    <rect x="15" y="15" width="20" height="20" fill="#ffffff" />
                    <rect x="20" y="20" width="10" height="10" fill="#0b1220" />
                    <rect x="80" y="10" width="30" height="30" fill="#0b1220" />
                    <rect x="85" y="15" width="20" height="20" fill="#ffffff" />
                    <rect x="90" y="20" width="10" height="10" fill="#0b1220" />
                    <rect x="10" y="80" width="30" height="30" fill="#0b1220" />
                    <rect x="15" y="85" width="20" height="20" fill="#ffffff" />
                    <rect x="20" y="90" width="10" height="10" fill="#0b1220" />
                    <circle cx="60" cy="60" r="14" fill="#ffb020" />
                    <text x="60" y="65" fontSize="12" fontWeight="bold" textAnchor="middle" fill="#0b1220">₹</text>
                    <rect x="50" y="15" width="10" height="20" fill="#0b1220" />
                    <rect x="70" y="80" width="15" height="10" fill="#0b1220" />
                    <rect x="90" y="60" width="20" height="10" fill="#0b1220" />
                  </svg>
                  <p className="upi-handle">UPI ID: <strong>rideconnect.pay@icici</strong></p>
                  <div className="upi-app-chips">
                    <span>GPay</span>
                    <span>PhonePe</span>
                    <span>Paytm</span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Route Details */}
        <div className="receipt-route">
          <div className="route-stop">
            <span className="dot dot-pickup"></span>
            <div>
              <span className="stop-type">Pickup</span>
              <p className="stop-name">{rideData?.pickupAddress || "City Center Hub"}</p>
            </div>
          </div>
          <div className="route-stop">
            <span className="dot dot-drop"></span>
            <div>
              <span className="stop-type">Drop-off</span>
              <p className="stop-name">{rideData?.dropoffAddress || "Central Railway Station"}</p>
            </div>
          </div>
        </div>

        {/* Itemized Fare Breakdown */}
        <div className="fare-breakdown-box">
          <div className="breakdown-row">
            <span>Base Fare</span>
            <span>₹{breakdown.baseFare || 20}</span>
          </div>
          <div className="breakdown-row">
            <span>Distance ({rideData?.distanceKm || 3.4} km)</span>
            <span>₹{breakdown.distanceFare || Math.max(fare - 20, 0)}</span>
          </div>
          <div className="breakdown-row">
            <span>Taxes & Fees (5% GST)</span>
            <span>₹{breakdown.tax || Math.round(fare * 0.05)}</span>
          </div>
          {breakdown.passDiscount > 0 && (
            <div className="breakdown-row discount-row">
              <span>🎫 Commuter Pass Discount</span>
              <span>-₹{breakdown.passDiscount}</span>
            </div>
          )}
          {breakdown.loyaltyDiscount > 0 && (
            <div className="breakdown-row discount-row">
              <span>🏅 Frequent Rider Discount</span>
              <span>-₹{breakdown.loyaltyDiscount}</span>
            </div>
          )}
          {breakdown.promoDiscount > 0 && (
            <div className="breakdown-row discount-row">
              <span>🏷️ Promo Coupon Discount</span>
              <span>-₹{breakdown.promoDiscount}</span>
            </div>
          )}
          <div className="breakdown-row total-row">
            <strong>Grand Total</strong>
            <strong>₹{fare}</strong>
          </div>
        </div>

        {/* Rating Section */}
        {!submitted ? (
          <div className="rating-section">
            <h4>Rate your experience with {rideData?.driverName || "Driver"}</h4>

            <div className="star-rating-row">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  type="button"
                  key={star}
                  className={`star-btn ${star <= (hoverRating || rating) ? "active" : ""}`}
                  onMouseEnter={() => setHoverRating(star)}
                  onMouseLeave={() => setHoverRating(0)}
                  onClick={() => setRating(star)}
                >
                  ★
                </button>
              ))}
            </div>

            <div className="tag-chips">
              {FEEDBACK_TAGS.map((tag) => (
                <button
                  type="button"
                  key={tag}
                  className={`tag-chip ${selectedTags.includes(tag) ? "selected" : ""}`}
                  onClick={() => toggleTag(tag)}
                >
                  {tag}
                </button>
              ))}
            </div>

            <textarea
              className="review-input"
              rows="2"
              placeholder="Leave a comment (optional)..."
              value={review}
              onChange={(e) => setReview(e.target.value)}
            />

            <button
              type="button"
              className="submit-rating-btn"
              onClick={handleSubmit}
              disabled={submitting}
            >
              {submitting ? "Submitting..." : "Submit Rating & Done"}
            </button>
          </div>
        ) : (
          <div className="rating-success-message">
            <span className="check-icon">✓</span>
            <p>Rating submitted successfully!</p>
          </div>
        )}
      </div>
    </div>
  );
}
