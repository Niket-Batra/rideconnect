# 🚗 RideConnect
> **A Production-Grade Real-Time Urban Mobility, Safety & Commuter Loyalty Platform**

---

## 📌 Executive Summary

**RideConnect** is a full-stack, real-time ride-hailing platform built with **React 19**, **Node.js / Express 5**, **Socket.IO**, **MongoDB**, and **Google Maps JS API**.

Designed as a market-ready alternative to modern urban mobility apps (Bike, Auto, and Cab tiers), RideConnect combines **zero-trust safety verification**, **room-scoped WebSockets**, **public live-trip sharing**, **multi-mode payments**, and a **commuter membership & frequent-traveler rewards engine**.

---

## 🌟 Core & Novelty Features

### 1. 🔒 4-Digit Security Start OTP
- Mitigates driver impersonation and premature trip starts.
- The server generates a dynamic 4-digit PIN upon ride booking (`status: "requested"`).
- The rider's UI displays the PIN in a dedicated security card; the driver's app locks trip start behind a 4-box PIN pad and transitions to `in_progress` only after atomic server-side verification.

### 2. 🛡️ Public Live-Trip Sharing (`/track/:shareId`) & 24x7 SOS
- Riders can share a unique, unauthenticated live tracking URL with family or friends.
- Spectators connect directly to the trip's Socket.IO room to view real-time vehicle GPS coordinates, driver details, payment status, and instant emergency SOS contacts (`112` Police / `108` Medical Helpline).

### 3. 🎫 RidePass Memberships, Frequent Traveler Loyalty & Streak Cashback
- **Commuter Membership Passes**:
  - **Weekly Commuter Pass (`₹49 / 7 days`)**: `20% OFF` every ride (up to `₹30`/ride) and zero surge fee.
  - **Monthly RidePass Pro (`₹149 / 30 days`)**: `30% OFF` every ride (up to `₹50`/ride) plus **2 FREE short rides** (up to `₹45` each).
- **Automatic Loyalty Tiers**:
  - **Explorer** (`0–4` rides) → **Silver Commuter** (`5–14` rides, `5% OFF`) → **Gold Daily Rider** (`15+` rides, `10% OFF`).
- **5-Ride Streak Bonus**: Completing every 5th ride automatically awards **₹25 Cashback** to the RideConnect Wallet.
- **Promo Coupons**: Validated server-side codes (`RIDE20`, `SAVE25`, `DAILY15`).

### 4. 💳 Multi-Mode Payments & Digital Receipt
- Supports **UPI / QR Code** (with interactive QR scanner view), **RideConnect Wallet** (instant auto-debit & `+₹200` top-up), and **Cash**.
- Upon trip completion, riders receive an itemized **Digital Receipt & 5-Star Rating Modal** detailing Base Fare, Distance Fare, GST, Pass/Loyalty/Promo savings, and Transaction Reference ID.

### 5. 🧭 Interpolated GPS Motion Simulator
- Built-in **"Sim GPS: ON / Real GPS: ON"** toggle on the Driver Dashboard.
- When simulation is active, the driver's marker smoothly traverses the Google Maps Directions polyline, computes live bearing angles ($0^\circ - 360^\circ$), and streams real coordinate updates over WebSockets—ideal for live product demonstrations.

### 6. 🛡️ Resilient Dual-Tier Persistence Architecture
- Connects to **MongoDB Atlas** as the primary datastore with an **autonomous in-memory transactional fallback** if network restrictions block database ports.

---

## 📐 System Architecture

```mermaid
flowchart TD
    subgraph ClientLayer ["Frontend Client Layer (React 19 + Vite)"]
        Rider["Rider App (/rider)"]
        Driver["Driver App (/driver)"]
        Public["Public Live Tracker (/track/:shareId)"]
    end

    subgraph TransportLayer ["Network & Real-Time Transport"]
        REST["REST API (JWT Bearer Auth)"]
        WS["Socket.IO (Room-Scoped: ride_id)"]
    end

    subgraph ServerLayer ["Backend Service Layer (Express 5)"]
        AuthSvc["Auth & RBAC Service"]
        PricingEngine["Pricing, Pass & Loyalty Engine"]
        SafetyEngine["OTP & State Machine Controller"]
    end

    subgraph DataLayer ["Resilient Persistence Layer"]
        Atlas[("MongoDB Atlas Cloud")]
        FallbackStore[("Autonomous Resilient Memory Store")]
    end

    Rider -->|HTTP Requests| REST
    Driver -->|HTTP Requests| REST
    Public -->|HTTP Requests| REST

    Rider <-->|Bi-directional Events| WS
    Driver <-->|Bi-directional Events| WS
    Public <-->|Live Stream| WS

    REST --> AuthSvc
    REST --> PricingEngine
    WS --> SafetyEngine

    AuthSvc --> Atlas
    PricingEngine --> Atlas
    SafetyEngine --> Atlas

    Atlas -.->|Auto Fallback if Offline| FallbackStore
```

---

## 🔄 Ride Lifecycle State Machine

```mermaid
stateDiagram-v2
    [*] --> REQUESTED: Rider confirms vehicle, promo & payment
    REQUESTED --> CANCELLED: Rider cancels
    REQUESTED --> ACCEPTED: Driver accepts (Atomic Lock)
    ACCEPTED --> ARRIVED_AT_PICKUP: Driver arrives at pickup
    ARRIVED_AT_PICKUP --> IN_PROGRESS: Driver verifies 4-Digit OTP
    IN_PROGRESS --> COMPLETED: Driver completes trip & settles fare
    COMPLETED --> RATED: Rider submits 5-star review & receipt
    RATED --> [*]
```

---

## 🚀 Quick Start Guide

### Prerequisites
- Node.js (v18+)
- npm or yarn

### 1. Server Setup
```bash
cd server
npm install
npm start
# Server starts at http://localhost:5001
```

### 2. Client Setup
```bash
cd client
npm install
npm run dev
# Frontend starts at http://localhost:5173
```

---

## ⚡ Quick Demo Accounts

On the login page (`/login`), click either quick-login button:
- **🙋 Demo Rider (Aman)**: `aman@rideconnect.in` / `password123` *(Gold Tier · 4/5 Streak · ₹250 Wallet)*
- **🛺 Demo Driver (Raju Auto)**: `raju@driver.com` / `password123`

---

## 🌐 Production Deployment Guide

### Backend (Render / Railway / Fly.io)
1. Root Directory: `server`
2. Build Command: `npm install`
3. Start Command: `npm start`
4. Environment Variables: `PORT`, `JWT_SECRET`, `MONGO_URI`

### Frontend (Vercel / Netlify / Cloudflare Pages)
1. Root Directory: `client`
2. Build Command: `npm run build`
3. Output Directory: `dist`
4. Environment Variables: `VITE_GOOGLE_MAPS_API_KEY`
