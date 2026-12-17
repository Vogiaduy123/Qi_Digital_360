const path = require("path");
const dotenvPath = process.env.DOTENV_CONFIG_PATH
  ? path.resolve(process.cwd(), process.env.DOTENV_CONFIG_PATH)
  : undefined;
require("dotenv").config(dotenvPath ? { path: dotenvPath, override: true } : {});

const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const fs = require("fs");

const { PORT, UPLOADS_DIR, LEGACY_UPLOADS_DIR } = require("./backend/config/env");
const errorHandler = require("./backend/middlewares/errorHandler");
const securityHeaders = require("./backend/middlewares/securityHeaders");
const { generalApiLimiter } = require("./backend/middlewares/apiRateLimiter");
const { verifyToken } = require("./backend/services/authService");
const UserModel = require("./backend/models/userModel");

// Routers
const publicRoutes = require("./backend/routes/publicRoutes");
const adminRoutes = require("./backend/routes/adminRoutes");
const sseRoutes = require("./backend/routes/sseRoutes");

// Initialize WebRTC MediaMTX Manager
require("./backend/services/webrtcService");

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);

/* ===== MIDDLEWARE ===== */
app.use(securityHeaders);
app.use(cookieParser());

// CORS — chỉ cho phép các origin hợp lệ
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map(s => s.trim())
  .filter(Boolean);

const defaultOrigins = [
  "http://localhost:5173",  // Vite dev
  "http://localhost:3000",  // Express dev
  "http://localhost:5000",  // Express alt port
];

// Render gives the service's public URL in RENDER_EXTERNAL_URL.
const allowedSet = new Set([...defaultOrigins, ...ALLOWED_ORIGINS, process.env.RENDER_EXTERNAL_URL].filter(Boolean));

app.use(cors((req, callback) => {
  const origin = req.header("Origin");
  // Same origin is always allowed: Vite's <script crossorigin> / <link crossorigin> send an
  // Origin header for the page's own /assets files. Without one: mobile app, curl, Postman.
  const sameOrigin = origin === `${req.protocol}://${req.get("host")}`;
  if (origin && !sameOrigin && !allowedSet.has(origin)) {
    const err = new Error(`CORS: Origin '${origin}' không được phép`);
    err.status = 403;
    return callback(err);
  }
  callback(null, {
    origin: true,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"]
  });
}));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const staticMediaOptions = {
  maxAge: "7d",
  immutable: true
};

// Static files
app.use(express.static("public", { maxAge: "1h", index: false }));
app.use(express.static("dist", { maxAge: "1d", index: false }));
app.use("/uploads", express.static(UPLOADS_DIR, staticMediaOptions));
if (path.resolve(LEGACY_UPLOADS_DIR) !== path.resolve(UPLOADS_DIR)) {
  app.use("/uploads", express.static(LEGACY_UPLOADS_DIR, staticMediaOptions));
}
app.use("/backend/tiles", express.static(path.join(__dirname, "backend", "tiles"), staticMediaOptions));

/* ===== ROOT ROUTE: CHECK DB SETUP & AUTHENTICATION ===== */
app.get("/", async (req, res) => {
  try {
    const hasAdmin = await UserModel.hasAdmin();

    // 1. Nếu chưa có admin nào -> chuyển hướng trang setup ban đầu
    if (!hasAdmin) {
      return res.redirect("/admin/setup.html");
    }

    // 2. Kiểm tra phiên đăng nhập hiện tại
    const token = req.cookies?.vt_token || (req.headers.authorization ? req.headers.authorization.split(" ")[1] : null);
    if (!token) {
      return res.redirect("/admin/login.html");
    }

    const decoded = verifyToken(token);
    if (!decoded) {
      return res.redirect("/admin/login.html");
    }

    // 3. Phục vụ giao diện Virtual Tour (dist/index.html)
    const indexFile = path.join(__dirname, "dist", "index.html");
    if (fs.existsSync(indexFile)) {
      return res.sendFile(indexFile);
    }

    return res.redirect("/admin/login.html");
  } catch (err) {
    console.error("Root route error:", err);
    return res.redirect("/admin/login.html");
  }
});

/* ===== TEST ROUTE ===== */
app.get("/test", (req, res) => {
  res.send("SERVER OK");
});

/* ===== MOUNT ROUTERS ===== */
app.use("/events", sseRoutes);
app.use("/api", generalApiLimiter);
app.use("/api", publicRoutes);
app.use("/api/admin", adminRoutes);

/* ===== CENTRAL ERROR HANDLER ===== */
app.use(errorHandler);

/* ===== START SERVER ===== */
app.listen(PORT, () => {
  console.log(`🚀 Virtual Tour 360 Server (MVC Architecture) running on port ${PORT}`);
  console.log(`📁 Uploads Directory: ${UPLOADS_DIR}`);
  require("./backend/services/mqttIngestService").startMqttIngest();
});

module.exports = app;
