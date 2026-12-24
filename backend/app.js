const path = require("path");
const express = require("express");
const cookieParser = require("cookie-parser");
const methodOverride = require("method-override");

const { attachCurrentUser } = require("./middleware/auth");
const { attachFlash } = require("./utils/flash");
const webRoutes = require("./routes/webRoutes");
const apiRoutes = require("./routes/apiRoutes");

const ROOT_DIR = path.resolve(__dirname, "..");

function createApp() {
  const app = express();

  app.set("view engine", "ejs");
  app.set("views", path.join(ROOT_DIR, "frontend", "views"));

  app.use(express.json({ limit: "10mb" }));
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());
  app.use(methodOverride("_method"));

  // Structured static asset folders
  app.use("/styles", express.static(path.join(ROOT_DIR, "frontend", "styles")));
  app.use("/uploads", express.static(path.join(ROOT_DIR, "uploads")));
  app.use("/js", express.static(path.join(ROOT_DIR, "frontend", "public", "js")));
  app.use("/samples", express.static(path.join(ROOT_DIR, "frontend", "public", "samples")));

  app.use(attachCurrentUser);
  app.use(attachFlash);

  app.use("/api", apiRoutes);
  app.use("/", webRoutes);

  // 404 Handler
  app.use((req, res) => {
    if (req.originalUrl.startsWith("/api/")) {
      return res.status(404).json({ error: "API endpoint not found." });
    }
    return res.status(404).render("error", {
      title: "Page Not Found",
      statusCode: 404,
      message: "The AgriSentinel page you requested could not be found.",
    });
  });

  // Global Error Handler (handles Multer & runtime errors cleanly)
  app.use((err, req, res, _next) => {
    console.error("[Express Error]", err);
    const status = err.status || (err.code === "LIMIT_FILE_SIZE" ? 413 : 500);
    const msg = err.message || "Unexpected server error.";
    if (req.originalUrl.startsWith("/api/")) {
      return res.status(status).json({ error: msg });
    }
    return res.status(status).render("error", {
      title: "Error",
      statusCode: status,
      message: msg,
    });
  });

  return app;
}

module.exports = { createApp };
