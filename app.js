require("dotenv").config();
const { startServer } = require("./backend/server");

startServer().catch((err) => {
  console.error("Fatal startup error:", err);
  process.exit(1);
});
