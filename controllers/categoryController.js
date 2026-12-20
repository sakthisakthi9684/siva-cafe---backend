const mongoose = require("mongoose");
const Category = require("../models/Category");
const Product = require("../models/Product");

// Get all categories with product counts
exports.getCategories = async (req, res) => {
  try {
    const [categories, counts] = await Promise.all([
      Category.find().sort({ name: 1 }).lean(),
      Product.aggregate([
        { $match: { category_id: { $ne: null } } },
        {
          $group: {
            _id: "$category_id",
            total_count: { $sum: 1 },
            active_count: {
              $sum: { $cond: [{ $eq: ["$status", "Available"] }, 1, 0] }
            }
          }
        }
      ])
    ]);

    const countMap = new Map(
      counts.map((c) => [
        String(c._id),
        { active_count: c.active_count, total_count: c.total_count }
      ])
    );

    const result = categories.map((cat) => {
      const stats = countMap.get(String(cat._id)) || {
        active_count: 0,
        total_count: 0
      };
      return {
        id: String(cat._id),
        name: cat.name,
        active_count: stats.active_count,
        total_count: stats.total_count
      };
    });

    res.json(result);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Create category
exports.createCategory = async (req, res) => {
  try {
    const name = req.body.name?.trim();
    if (!name) {
      return res.status(400).json({ message: "Category name is required" });
    }

    const created = await Category.create({ name });
    const serialized = created.toJSON();

    res.status(201).json({
      success: true,
      id: serialized.id,
      category: serialized,
      message: "Category created successfully"
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: "Category already exists" });
    }
    res.status(400).json({ message: error.message });
  }
};

// Update category
exports.updateCategory = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({ message: "Category not found" });
    }

    const name = req.body.name?.trim();
    if (!name) {
      return res.status(400).json({ message: "Category name is required" });
    }

    const updated = await Category.findByIdAndUpdate(
      req.params.id,
      { name },
      { new: true, runValidators: true }
    );

    if (!updated) {
      return res.status(404).json({ message: "Category not found" });
    }

    res.json({
      success: true,
      message: "Category updated successfully"
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: "Category already exists" });
    }
    res.status(400).json({ message: error.message });
  }
};

// Delete category
exports.deleteCategory = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({ message: "Category not found" });
    }

    const linked = await Product.countDocuments({ category_id: req.params.id });
    if (linked > 0) {
      return res.status(400).json({
        message: `Cannot delete category: ${linked} menu item(s) are still assigned to it`
      });
    }

    const deleted = await Category.findByIdAndDelete(req.params.id);
    if (!deleted) {
      return res.status(404).json({ message: "Category not found" });
    }

    res.json({
      success: true,
      message: "Category deleted"
    });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};
