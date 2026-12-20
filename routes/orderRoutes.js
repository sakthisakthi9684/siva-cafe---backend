const express = require("express");
const router = express.Router();

const {
  getOrders,
  getActiveOrders,
  getOrderSummary,
  getOrderById,
  createOrder,
  updateOrder,
  payOrder,
  cancelOrder
} = require("../controllers/orderController");

router.get("/", getOrders);
router.get("/active", getActiveOrders);
router.get("/summary", getOrderSummary);
router.get("/:id", getOrderById);
router.post("/", createOrder);
router.put("/:id", updateOrder);
router.post("/:id/pay", payOrder);
router.patch("/:id/cancel", cancelOrder);

module.exports = router;
