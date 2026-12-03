const jwt = require("jsonwebtoken");

module.exports = function (req, res, next) {
  const token = req.header("Authorization");

  if (!token) return res.status(401).json({ message: "Access Denied. No token provided." });

  try {
    const secret = process.env.JWT_SECRET || "rideconnect_super_secret_key_2026";
    const verified = jwt.verify(token.replace("Bearer ", ""), secret);
    req.user = verified;
    next();
  } catch {
    res.status(401).json({ message: "Invalid Token" });
  }
};