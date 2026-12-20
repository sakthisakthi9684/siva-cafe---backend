const mongoose = require("mongoose");
const DiningTable = require("../models/DiningTable");
const Order = require("../models/Order");

// Get all dining tables along with any active open order
exports.getTables = async (req, res) => {
  try {
    const [tables, openOrders] = await Promise.all([
      DiningTable.find().lean(),
      Order.find({ order_type: "Dine-in", status: "Open" })
    ]);

    tables.sort((a, b) => {
      const na = Number(a.table_number);
      const nb = Number(b.table_number);
      if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
      return String(a.table_number).localeCompare(String(b.table_number));
    });

    const openByTable = new Map();
    for (const order of openOrders) {
      openByTable.set(String(order.table_number), order.toJSON());
    }

    const enriched = tables.map((table) => {
      const activeOrder = openByTable.get(String(table.table_number)) || null;
      return {
        id: String(table._id),
        table_number: table.table_number,
        label: table.label,
        capacity: table.capacity,
        status: activeOrder ? "Occupied" : "Available",
        active_order: activeOrder
      };
    });

    res.json(enriched);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Add a dining table
exports.createTable = async (req, res) => {
  try {
    const tableNumber = String(req.body.table_number || "").trim();
    const label = String(req.body.label || `Table ${tableNumber}`).trim();
    const capacity = Math.max(1, Number(req.body.capacity) || 4);

    if (!tableNumber) {
      return res.status(400).json({ message: "Table number is required" });
    }

    const created = await DiningTable.create({
      table_number: tableNumber,
      label,
      capacity,
      status: "Available"
    });

    res.status(201).json({
      success: true,
      table: created.toJSON(),
      message: "Table added successfully"
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ message: "Table number already exists" });
    }
    res.status(400).json({ message: error.message });
  }
};

// Delete a dining table (only if available)
exports.deleteTable = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({ message: "Table not found" });
    }

    const table = await DiningTable.findById(req.params.id);
    if (!table) {
      return res.status(404).json({ message: "Table not found" });
    }

    const active = await Order.findOne({
      order_type: "Dine-in",
      table_number: String(table.table_number),
      status: "Open"
    })
      .select("_id")
      .lean();

    if (active) {
      return res.status(400).json({
        message: "Cannot delete a table with an active running order"
      });
    }

    await DiningTable.findByIdAndDelete(req.params.id);
    res.json({ success: true, message: "Table removed" });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
