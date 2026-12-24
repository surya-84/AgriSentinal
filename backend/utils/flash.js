function setFlash(res, type, message) {
  res.cookie("agrisentinel_flash", JSON.stringify({ type, message }), {
    httpOnly: true,
    sameSite: "lax",
    maxAge: 60 * 1000,
  });
}

function attachFlash(req, res, next) {
  let flash = null;
  if (req.cookies && req.cookies.agrisentinel_flash) {
    try {
      flash = JSON.parse(req.cookies.agrisentinel_flash);
    } catch {
      flash = null;
    }
    res.clearCookie("agrisentinel_flash");
  } else if (req.query.error) {
    flash = { type: "danger", message: String(req.query.error) };
  } else if (req.query.success) {
    flash = { type: "success", message: String(req.query.success) };
  }

  res.locals.flash = flash;
  next();
}

module.exports = { setFlash, attachFlash };
