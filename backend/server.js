const { connectDB } = require("./config/db");
const { createApp } = require("./app");
const { ensureInitialSeed } = require("./seed/seedData");

const PORT = Number(process.env.PORT || 8080);

async function startServer() {
  await connectDB();
  console.log("Connected to MongoDB (AgriSentinel AI)");

  await ensureInitialSeed();

  const app = createApp();
  app.listen(PORT, () => {
    console.log(`AgriSentinel AI server running at http://localhost:${PORT}`);
  });
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error("Failed to start AgriSentinel AI server:", err);
    process.exit(1);
  });
}

module.exports = { startServer };
