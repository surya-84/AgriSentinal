const User = require("../../schemas/User");
const Alert = require("../../schemas/Alert");
const { signToken, setAuthCookie, clearAuthCookie } = require("../middleware/auth");
const { setFlash } = require("../utils/flash");

function showLogin(req, res) {
  if (req.user) return res.redirect("/dashboard");
  return res.render("auth/login", { title: "Sign In — AgriSentinel AI" });
}

function showRegister(req, res) {
  if (req.user) return res.redirect("/dashboard");
  return res.render("auth/register", { title: "Register — AgriSentinel AI" });
}

async function register(req, res, isApi = false) {
  try {
    const { name, email, password, phone, role, language, state, district, expertise } = req.body;
    if (!name || !email || !password || password.length < 8) {
      const msg = "Name, valid email, and password (minimum 8 characters) are required.";
      if (isApi) return res.status(400).json({ error: msg });
      setFlash(res, "danger", msg);
      return res.redirect("/register");
    }

    const existing = await User.findOne({ email: String(email).toLowerCase().trim() });
    if (existing) {
      const msg = "An account with this email already exists.";
      if (isApi) return res.status(409).json({ error: msg });
      setFlash(res, "danger", msg);
      return res.redirect("/register");
    }

    const safeRole = ["farmer", "expert"].includes(role) ? role : "farmer";
    const user = await User.create({
      name: String(name).trim(),
      email: String(email).toLowerCase().trim(),
      password,
      phone: phone || "",
      role: safeRole,
      language: language || "en",
      state: state || "",
      district: district || "",
      expertise: safeRole === "expert" ? expertise || "Plant Pathology & Agronomy" : "",
    });

    await Alert.create({
      user: user._id,
      type: "system",
      severity: "low",
      title: "Welcome to AgriSentinel AI",
      message:
        safeRole === "expert"
          ? "Your agricultural expert account is ready. Review pending uncertain diagnoses from the Expert Queue."
          : "Start by registering your agricultural field GPS location and active crop to unlock weather & AI diagnostics.",
      actionUrl: safeRole === "expert" ? "/expert" : "/fields",
    });

    const token = signToken(user);
    setAuthCookie(res, token);

    if (isApi) {
      return res.status(201).json({ token, user: user.toJSON() });
    }
    setFlash(res, "success", `Welcome, ${user.name}! Your account has been created.`);
    return res.redirect("/dashboard");
  } catch (err) {
    if (isApi) return res.status(500).json({ error: err.message });
    setFlash(res, "danger", err.message);
    return res.redirect("/register");
  }
}

async function login(req, res, isApi = false) {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      const msg = "Email and password are required.";
      if (isApi) return res.status(400).json({ error: msg });
      setFlash(res, "danger", msg);
      return res.redirect("/login");
    }

    const user = await User.findOne({ email: String(email).toLowerCase().trim() });
    if (!user || !(await user.comparePassword(password))) {
      const msg = "Invalid email or password.";
      if (isApi) return res.status(401).json({ error: msg });
      setFlash(res, "danger", msg);
      return res.redirect("/login");
    }

    if (!user.isActive) {
      const msg = "This account has been deactivated by an administrator.";
      if (isApi) return res.status(403).json({ error: msg });
      setFlash(res, "danger", msg);
      return res.redirect("/login");
    }

    const token = signToken(user);
    setAuthCookie(res, token);

    if (isApi) {
      return res.json({ token, user: user.toJSON() });
    }
    setFlash(res, "success", `Signed in as ${user.name} (${user.role}).`);
    return res.redirect(user.role === "expert" ? "/expert" : user.role === "admin" ? "/admin" : "/dashboard");
  } catch (err) {
    if (isApi) return res.status(500).json({ error: err.message });
    setFlash(res, "danger", err.message);
    return res.redirect("/login");
  }
}

function logout(req, res, isApi = false) {
  clearAuthCookie(res);
  if (isApi) return res.json({ message: "Signed out." });
  setFlash(res, "info", "You have signed out cleanly.");
  return res.redirect("/login");
}

function getMe(req, res) {
  return res.json({ user: req.user });
}

module.exports = { showLogin, showRegister, register, login, logout, getMe };
