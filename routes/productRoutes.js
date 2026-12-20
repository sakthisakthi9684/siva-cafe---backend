const express = require("express");
const router = express.Router();

const {
  getProducts,
  createProduct,
  updateProduct,
  toggleProductStatus,
  deleteProduct
} = require("../controllers/productController");

router.get("/", getProducts);
router.post("/", createProduct);
router.put("/:id", updateProduct);
router.patch("/:id/status", toggleProductStatus);
router.delete("/:id", deleteProduct);

module.exports = router;
