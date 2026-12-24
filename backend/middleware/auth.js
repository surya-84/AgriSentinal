const jwt = require("jsonwebtoken");
const User = require("../../schemas/User");
const Alert = require("../../schemas/Alert");

const JWT_SECRET =
  process.env.JWT_SECRET || "agrisentinel-dev-jwt-secret-change-in-prod";
const COOKIE_NAME = "agrisentinel_token";

function signToken(user) {
  return jwt.sign(
    {
      sub: String(user._id),
      role: user.role,
      email: user.email,
    },
    JWT_SECRET,
    { expiresIn: "7d" },
  );
}

function setAuthCookie(res, token) {
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

function clearAuthCookie(res) {
  res.clearCookie(COOKIE_NAME);
}

function extractToken(req) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    return authHeader.slice(7).trim();
  }
  if (req.cookies && req.cookies[COOKIE_NAME]) {
    return req.cookies[COOKIE_NAME];
  }
  return null;
}

async function attachCurrentUser(req, res, next) {
  res.locals.currentUser = null;
  res.locals.unreadAlertsCount = 0;
  res.locals.currentPath = req.path;

  const token = extractToken(req);
  if (!token) return next();

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const user = await User.findById(decoded.sub).select("-password").lean();
    if (user && user.isActive) {
      req.user = user;
      res.locals.currentUser = user;
      res.locals.unreadAlertsCount = await Alert.countDocuments({
        user: user._id,
        isRead: false,
      });
    }
  } catch {
    // Invalid/expired token should not block public pages; requireAuth handles protected routes.
  }

  return next();
}

function isApiRequest(req) {
  return (
    req.originalUrl.startsWith("/api/") ||
    req.xhr ||
    (req.headers.accept || "").includes("application/json")
  );
}

function requireAuth(req, res, next) {
  if (req.user) return next();
  if (isApiRequest(req)) {
    return res.status(401).json({ error: "Authentication required." });
  }
  return res.redirect(
    `/login?error=${encodeURIComponent("Please sign in to access AgriSentinel AI.")}`,
  );
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      if (isApiRequest(req)) {
        return res.status(401).json({ error: "Authentication required." });
      }
      return res.redirect("/login");
    }
    if (!roles.includes(req.user.role)) {
      if (isApiRequest(req)) {
        return res
          .status(403)
          .json({
            error: `Access denied. Required role: ${roles.join(" or ")}.`,
          });
      }
      return res.status(403).render("error", {
        title: "Access Restricted",
        statusCode: 403,
        message: `This module is restricted to ${roles.join(" / ")} accounts.`,
      });
    }
    return next();
  };
}

module.exports = {
  signToken,
  setAuthCookie,
  clearAuthCookie,
  attachCurrentUser,
  requireAuth,
  requireRole,
};
