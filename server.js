require("dotenv").config();
const express = require("express");
const cors = require("cors");

const { connectDatabase } = require("./config/database");

const app = express();

app.use(cors());
app.use(express.json({ limit: "5mb" }));

app.use("/api/categories", require("./routes/categoryRoutes"));
app.use("/api/products", require("./routes/productRoutes"));
app.use("/api/orders", require("./routes/orderRoutes"));
app.use("/api/tables", require("./routes/tableRoutes"));
app.use("/api/settings", require("./routes/settingsRoutes"));

app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    database: "MongoDB",
    message: "Hotel Billing API Running"
  });
});

const PORT = process.env.PORT || 5000;

async function startServer() {
  try {
    await connectDatabase();
    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
  } catch (error) {
    console.error("Failed to connect to MongoDB:", error.message);
    process.exit(1);
  }
}

startServer();
