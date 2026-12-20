const mongoose = require("mongoose");
const Product = require("../models/Product");

const ALLOWED_FOOD_TYPES = new Set(["Veg", "Non-Veg", "Egg"]);

function serializeProduct(doc) {
  const category = doc.category_id;
  const hasPopulatedCategory = category && typeof category === "object" && category._id;
  return {
    id: String(doc._id),
    name: doc.name,
    category_id: hasPopulatedCategory
      ? String(category._id)
      : category
      ? String(category)
      : null,
    category_name: hasPopulatedCategory ? category.name : null,
    price: doc.price,
    image: doc.image || null,
    food_type: doc.food_type || "Veg",
    status: doc.status || "Available"
  };
}

// Get products (supports ?includeUnavailable=true)
exports.getProducts = async (req, res) => {
  try {
    const includeUnavailable = req.query.includeUnavailable === "true";
    const filter = includeUnavailable ? {} : { status: "Available" };

    const products = await Product.find(filter)
      .populate("category_id", "name")
      .sort({ _id: -1 })
      .lean();

    res.json(products.map(serializeProduct));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Add product
exports.createProduct = async (req, res) => {
  try {
    const name = req.body.name?.trim();
    const numericPrice = Number(req.body.price);
    const rawCatId = req.body.category_id;
    const categoryId =
      rawCatId && mongoose.Types.ObjectId.isValid(rawCatId) ? rawCatId : null;
    const image = req.body.image?.trim() || null;
    const foodType = ALLOWED_FOOD_TYPES.has(req.body.food_type)
      ? req.body.food_type
      : "Veg";
    const status =
      req.body.status === "Unavailable" ? "Unavailable" : "Available";

    if (!name || !Number.isFinite(numericPrice) || numericPrice < 0) {
      return res.status(400).json({
        message: "Valid product name and non-negative price are required"
      });
    }

    const created = await Product.create({
      name,
      category_id: categoryId,
      price: numericPrice,
      image,
      food_type: foodType,
      status
    });

    const populated = await Product.findById(created._id)
      .populate("category_id", "name")
      .lean();

    const product = serializeProduct(populated);

    res.status(201).json({
      success: true,
      id: product.id,
      product,
      message: "Product added successfully"
    });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// Update product
exports.updateProduct = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({ message: "Product not found" });
    }

    const name = req.body.name?.trim();
    const numericPrice = Number(req.body.price);
    const rawCatId = req.body.category_id;
    const categoryId =
      rawCatId && mongoose.Types.ObjectId.isValid(rawCatId) ? rawCatId : null;
    const image = req.body.image?.trim() || null;
    const foodType = ALLOWED_FOOD_TYPES.has(req.body.food_type)
      ? req.body.food_type
      : "Veg";
    const status =
      req.body.status === "Unavailable" ? "Unavailable" : "Available";

    if (!name || !Number.isFinite(numericPrice) || numericPrice < 0) {
      return res.status(400).json({
        message: "Valid product name and non-negative price are required"
      });
    }

    const updated = await Product.findByIdAndUpdate(
      req.params.id,
      {
        name,
        category_id: categoryId,
        price: numericPrice,
        image,
        food_type: foodType,
        status
      },
      { new: true, runValidators: true }
    )
      .populate("category_id", "name")
      .lean();

    if (!updated) {
      return res.status(404).json({ message: "Product not found" });
    }

    res.json({
      success: true,
      product: serializeProduct(updated),
      message: "Product updated successfully"
    });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// Toggle availability status
exports.toggleProductStatus = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({ message: "Product not found" });
    }

    const existing = await Product.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ message: "Product not found" });
    }

    const nextStatus =
      existing.status === "Available" ? "Unavailable" : "Available";
    existing.status = nextStatus;
    await existing.save();

    res.json({
      success: true,
      status: nextStatus,
      message: `Item marked as ${nextStatus}`
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Delete product (soft delete by default, or permanent if ?permanent=true)
exports.deleteProduct = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({ message: "Product not found" });
    }

    const permanent = req.query.permanent === "true";
    const result = permanent
      ? await Product.findByIdAndDelete(req.params.id)
      : await Product.findByIdAndUpdate(
          req.params.id,
          { status: "Unavailable" },
          { new: true }
        );

    if (!result) {
      return res.status(404).json({ message: "Product not found" });
    }

    res.json({
      success: true,
      message: permanent
        ? "Product deleted permanently"
        : "Product disabled successfully"
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
