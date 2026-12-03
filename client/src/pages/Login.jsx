import { useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api/axios";
import "./Login.css";

export default function Login() {
  const navigate = useNavigate();
  const [mode, setMode] = useState("login"); // "login" | "signup"
  const [role, setRole] = useState("rider"); // "rider" | "driver"
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    phone: "",
    gender: "prefer_not_to_say",
    vehicleType: "Auto",
    vehicleNumber: "PB 11 AT 4521"
  });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleQuickDemoLogin = async (demoEmail) => {
    setError("");
    setLoading(true);
    try {
      const payload = { email: demoEmail, password: "password123" };
      const res = await api.post("/auth/login", payload);
      const { token, user } = res.data;

      localStorage.setItem("token", token);
      localStorage.setItem("user", JSON.stringify(user));

      navigate(user.role === "driver" ? "/driver" : "/rider");
    } catch (err) {
      setError(err.response?.data?.error || "Quick login failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const endpoint = mode === "login" ? "/auth/login" : "/auth/signup";
      const payload =
        mode === "login"
          ? { email: form.email, password: form.password }
          : { ...form, role };

      const res = await api.post(endpoint, payload);
      const { token, user } = res.data;

      localStorage.setItem("token", token);
      localStorage.setItem("user", JSON.stringify(user));

      navigate(user.role === "driver" ? "/driver" : "/rider");
    } catch (err) {
      setError(err.response?.data?.error || "Something went wrong. Try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      {/* LEFT: BRAND PANEL */}
      <div className="auth-brand">
        <div className="auth-brand-top">
          Ride<span>Connect</span>
        </div>

        <div className="auth-brand-copy">
          <span className="safety-badge">🛡️ ZERO-TRUST SAFETY CERTIFIED</span>
          <h1>Your daily ride, secured with 4-Digit OTP.</h1>
          <p>
            Upfront transparent pricing, real-time GPS streaming, public live-trip
            sharing, and RidePass commuter memberships.
          </p>

          <div className="quick-demo-box">
            <span className="demo-label">⚡ Presentation Quick Demo Logins:</span>
            <div className="demo-buttons">
              <button
                type="button"
                className="demo-btn rider-demo"
                onClick={() => handleQuickDemoLogin("aman@rideconnect.in")}
              >
                🙋 Rider (Aman)
              </button>
              <button
                type="button"
                className="demo-btn driver-demo"
                onClick={() => handleQuickDemoLogin("raju@driver.com")}
              >
                🛺 Driver (Raju)
              </button>
              <button
                type="button"
                className="demo-btn sheride-rider-demo"
                onClick={() => handleQuickDemoLogin("ananya@rideconnect.in")}
              >
                🌸 SheRide (Ananya)
              </button>
              <button
                type="button"
                className="demo-btn sheride-driver-demo"
                onClick={() => handleQuickDemoLogin("priya@driver.com")}
              >
                🌸 Captain (Priya)
              </button>
            </div>
          </div>
        </div>

        <div className="auth-brand-foot">REAL-TIME DISPATCH · SAFE URBAN MOBILITY</div>

        {/* Signature SVG route animation */}
        <svg className="route-svg" viewBox="0 0 500 300" preserveAspectRatio="none">
          <path
            className="route-path"
            d="M 40 260 C 140 200, 180 240, 260 160 S 400 60, 460 40"
          />
          <circle cx="40" cy="260" r="6" fill="#138808" className="pin" />
          <circle cx="40" cy="260" r="6" fill="none" stroke="#138808" strokeWidth="2" className="pin-pulse" />
          <circle cx="460" cy="40" r="6" fill="#FF7A00" className="pin" />
        </svg>
      </div>

      {/* RIGHT: FORM PANEL */}
      <div className="auth-form-panel">
        <div className="auth-card">
          <h2>{mode === "login" ? "Welcome back" : "Create an account"}</h2>
          <p className="subtitle">
            {mode === "login"
              ? "Sign in to book a ride or start driving."
              : "Register as a verified rider or driver."}
          </p>

          {mode === "signup" && (
            <div className="role-toggle">
              <button
                type="button"
                className={role === "rider" ? "active" : ""}
                onClick={() => setRole("rider")}
              >
                🙋 I'm a Rider
              </button>
              <button
                type="button"
                className={role === "driver" ? "active" : ""}
                onClick={() => setRole("driver")}
              >
                🛺 I'm a Driver
              </button>
            </div>
          )}

          {error && <div className="error-banner">{error}</div>}

          <form onSubmit={handleSubmit} className="auth-form">
            {mode === "signup" && (
              <div className="input-group">
                <label>Full Name</label>
                <input
                  type="text"
                  name="name"
                  placeholder="e.g. Aman Sharma"
                  value={form.name}
                  onChange={handleChange}
                  required
                />
              </div>
            )}

            <div className="input-group">
              <label>Email Address</label>
              <input
                type="email"
                name="email"
                placeholder="name@example.com or driver@mail.com"
                value={form.email}
                onChange={handleChange}
                required
              />
            </div>

            {mode === "signup" && (
              <>
                <div className="input-group">
                  <label>Phone Number</label>
                  <input
                    type="tel"
                    name="phone"
                    placeholder="+91 98765 43210"
                    value={form.phone}
                    onChange={handleChange}
                  />
                </div>

                <div className="input-group">
                  <label>Gender (Optional · Enables SheRide Safety Matching)</label>
                  <select
                    name="gender"
                    value={form.gender}
                    onChange={handleChange}
                    className="styled-select"
                  >
                    <option value="prefer_not_to_say">Prefer not to say</option>
                    <option value="female">👩 Woman / Female</option>
                    <option value="male">👨 Man / Male</option>
                    <option value="other">Non-binary / Other</option>
                  </select>
                  {role === "driver" && form.gender === "female" && (
                    <small className="sheride-verify-hint">
                      🌸 Eligible for Verified Woman Captain badge on SheRide trips
                    </small>
                  )}
                </div>
              </>
            )}

            {mode === "signup" && role === "driver" && (
              <>
                <div className="input-group">
                  <label>Vehicle Type</label>
                  <select
                    name="vehicleType"
                    value={form.vehicleType}
                    onChange={handleChange}
                    className="styled-select"
                  >
                    <option value="Bike">🏍️ Bike</option>
                    <option value="Auto">🛺 Auto Rickshaw</option>
                    <option value="Cab">🚕 Cab / Taxi</option>
                  </select>
                </div>

                <div className="input-group">
                  <label>Vehicle Registration Number</label>
                  <input
                    type="text"
                    name="vehicleNumber"
                    placeholder="e.g. PB 11 AT 4521"
                    value={form.vehicleNumber}
                    onChange={handleChange}
                    required
                  />
                </div>
              </>
            )}

            <div className="input-group">
              <label>Password</label>
              <input
                type="password"
                name="password"
                placeholder="••••••••"
                value={form.password}
                onChange={handleChange}
                required
              />
            </div>

            <button type="submit" className="submit-btn" disabled={loading}>
              {loading ? "Processing..." : mode === "login" ? "Sign In →" : "Create Account →"}
            </button>
          </form>

          <div className="auth-switch">
            {mode === "login" ? (
              <p>
                Don't have an account?{" "}
                <button type="button" onClick={() => setMode("signup")}>
                  Sign up
                </button>
              </p>
            ) : (
              <p>
                Already registered?{" "}
                <button type="button" onClick={() => setMode("login")}>
                  Sign in
                </button>
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
