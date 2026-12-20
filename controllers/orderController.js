const mongoose = require("mongoose");
const Order = require("../models/Order");
const DiningTable = require("../models/DiningTable");
const Setting = require("../models/Setting");

const round2 = (num) => Math.round((Number(num) + Number.EPSILON) * 100) / 100;

async function getDefaultGstRate() {
  const row = await Setting.findOne({ key: "gst_rate" }).lean();
  const parsed = Number(row?.value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 5;
}

function calculateTotals(items, discountType = "flat", discountValue = 0, gstRate = 5) {
  const sanitizedItems = items.map((item) => {
    const price = round2(Math.max(0, Number(item.price) || 0));
    const quantity = Math.max(1, Math.floor(Number(item.quantity) || 1));
    const total = round2(price * quantity);
    const rawProductId = item.product_id || item.id;
    const productId =
      rawProductId && mongoose.Types.ObjectId.isValid(rawProductId)
        ? rawProductId
        : null;

    return {
      product_id: productId,
      product_name: String(item.product_name || item.name || "Item").trim(),
      food_type: item.food_type || "Veg",
      price,
      quantity,
      total
    };
  });

  const subtotal = round2(
    sanitizedItems.reduce((sum, item) => sum + item.total, 0)
  );

  const rawDiscount = Math.max(0, Number(discountValue) || 0);
  const discountAmount = round2(
    discountType === "percent"
      ? subtotal * (Math.min(100, rawDiscount) / 100)
      : Math.min(subtotal, rawDiscount)
  );

  const taxable = round2(Math.max(0, subtotal - discountAmount));
  const effectiveGstRate = Math.max(0, Number(gstRate) || 0);
  const gst = round2(taxable * (effectiveGstRate / 100));
  const grandTotal = round2(taxable + gst);

  return {
    sanitizedItems,
    subtotal,
    discountType: discountType === "percent" ? "percent" : "flat",
    discountAmount,
    gstRate: effectiveGstRate,
    gst,
    grandTotal
  };
}

async function generateInvoiceNumber() {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  const prefix = `INV-${yyyy}${mm}${dd}-`;

  const latest = await Order.findOne({
    invoice_number: { $regex: `^${prefix}` }
  })
    .sort({ _id: -1 })
    .lean();

  let nextSeq = 1;
  if (latest?.invoice_number) {
    const tail = Number(latest.invoice_number.split("-").pop());
    if (Number.isFinite(tail)) {
      nextSeq = tail + 1;
    }
  }
  return `${prefix}${String(nextSeq).padStart(4, "0")}`;
}

async function syncTableStatus(tableNumber) {
  if (!tableNumber) return;
  const openOrder = await Order.findOne({
    order_type: "Dine-in",
    table_number: String(tableNumber),
    status: "Open"
  })
    .select("_id")
    .lean();

  await DiningTable.updateOne(
    { table_number: String(tableNumber) },
    { status: openOrder ? "Occupied" : "Available" }
  );
}

// Get all orders with filters
exports.getOrders = async (req, res) => {
  try {
    const { status, order_type, search, date, limit } = req.query;
    const filter = {};

    if (status && status !== "All") {
      filter.status = status;
    }
    if (order_type && order_type !== "All") {
      filter.order_type = order_type;
    }
    if (date) {
      const start = new Date(`${date}T00:00:00`);
      const end = new Date(`${date}T23:59:59.999`);
      if (!Number.isNaN(start.getTime())) {
        filter.created_at = { $gte: start, $lte: end };
      }
    }
    if (search?.trim()) {
      const regex = new RegExp(search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      filter.$or = [
        { invoice_number: regex },
        { customer_name: regex },
        { customer_phone: regex },
        { table_number: regex },
        { room_number: regex }
      ];
    }

    const rowLimit = Math.min(500, Math.max(1, Number(limit) || 200));
    const orders = await Order.find(filter)
      .sort({ created_at: -1 })
      .limit(rowLimit);

    res.json(orders.map((o) => o.toJSON()));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Get active/open orders (KOT / Running bills)
exports.getActiveOrders = async (req, res) => {
  try {
    const orders = await Order.find({ status: "Open" }).sort({
      updated_at: -1,
      _id: -1
    });
    res.json(orders.map((o) => o.toJSON()));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Get single order with items
exports.getOrderById = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({ message: "Order not found" });
    }
    const order = await Order.findById(req.params.id);
    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }
    res.json(order.toJSON());
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Create new order (Paid immediately OR Open/KOT)
exports.createOrder = async (req, res) => {
  try {
    const {
      order_type = "Dine-in",
      table_number = null,
      room_number = null,
      customer_name = null,
      customer_phone = null,
      discount_type = "flat",
      discount_value = 0,
      gst_rate,
      payment_method = "Cash",
      amount_received = 0,
      status = "Paid",
      notes = null,
      items = []
    } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: "Order must contain at least one item" });
    }

    const targetStatus = status === "Open" ? "Open" : "Paid";
    if (targetStatus === "Open" && order_type === "Dine-in" && table_number) {
      const existingOpen = await Order.findOne({
        order_type: "Dine-in",
        table_number: String(table_number),
        status: "Open"
      })
        .select("_id")
        .lean();

      if (existingOpen) {
        return res.status(409).json({
          message: `Table ${table_number} already has an active running order`
        });
      }
    }

    const effectiveGst =
      gst_rate !== undefined && gst_rate !== null
        ? Number(gst_rate)
        : await getDefaultGstRate();

    const calc = calculateTotals(items, discount_type, discount_value, effectiveGst);
    const invoiceNumber = await generateInvoiceNumber();

    const received =
      targetStatus === "Paid"
        ? round2(Math.max(calc.grandTotal, Number(amount_received) || calc.grandTotal))
        : 0;
    const change =
      targetStatus === "Paid" && payment_method === "Cash"
        ? round2(Math.max(0, received - calc.grandTotal))
        : 0;

    const created = await Order.create({
      invoice_number: invoiceNumber,
      order_type,
      table_number:
        order_type === "Dine-in" && table_number ? String(table_number) : null,
      room_number:
        order_type === "Room Service" && room_number
          ? String(room_number).trim()
          : null,
      customer_name: customer_name?.trim() || null,
      customer_phone: customer_phone?.trim() || null,
      subtotal: calc.subtotal,
      discount_type: calc.discountType,
      discount: calc.discountAmount,
      gst_rate: calc.gstRate,
      gst: calc.gst,
      grand_total: calc.grandTotal,
      payment_method: targetStatus === "Open" ? "Pending" : payment_method,
      amount_received: received,
      change_amount: change,
      status: targetStatus,
      notes: notes?.trim() || null,
      items: calc.sanitizedItems
    });

    if (order_type === "Dine-in" && table_number) {
      await syncTableStatus(table_number);
    }

    res.status(201).json({
      success: true,
      order: created.toJSON(),
      message:
        targetStatus === "Open"
          ? "KOT saved & table marked occupied"
          : "Payment completed & bill generated"
    });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// Update an open running order
exports.updateOrder = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({ message: "Order not found" });
    }

    const existing = await Order.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ message: "Order not found" });
    }
    if (existing.status !== "Open") {
      return res
        .status(400)
        .json({ message: "Only open running orders can be modified" });
    }

    const defaultGst = await getDefaultGstRate();
    const {
      order_type = existing.order_type,
      table_number = existing.table_number,
      room_number = existing.room_number,
      customer_name = existing.customer_name,
      customer_phone = existing.customer_phone,
      discount_type = existing.discount_type || "flat",
      discount_value = existing.discount || 0,
      gst_rate = existing.gst_rate ?? defaultGst,
      notes = existing.notes,
      items = []
    } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: "Order must contain at least one item" });
    }

    const prevTableNumber = existing.table_number;
    const calc = calculateTotals(items, discount_type, discount_value, gst_rate);

    existing.order_type = order_type;
    existing.table_number =
      order_type === "Dine-in" && table_number ? String(table_number) : null;
    existing.room_number =
      order_type === "Room Service" && room_number
        ? String(room_number).trim()
        : null;
    existing.customer_name = customer_name?.trim() || null;
    existing.customer_phone = customer_phone?.trim() || null;
    existing.subtotal = calc.subtotal;
    existing.discount_type = calc.discountType;
    existing.discount = calc.discountAmount;
    existing.gst_rate = calc.gstRate;
    existing.gst = calc.gst;
    existing.grand_total = calc.grandTotal;
    existing.notes = notes?.trim() || null;
    existing.items = calc.sanitizedItems;

    await existing.save();

    if (prevTableNumber) await syncTableStatus(prevTableNumber);
    if (existing.table_number) await syncTableStatus(existing.table_number);

    res.json({
      success: true,
      order: existing.toJSON(),
      message: "Running order updated"
    });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// Settle / Pay an Open order
exports.payOrder = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({ message: "Order not found" });
    }

    const existing = await Order.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ message: "Order not found" });
    }
    if (existing.status === "Paid") {
      return res.status(400).json({ message: "Order is already paid" });
    }
    if (existing.status === "Cancelled") {
      return res.status(400).json({ message: "Cancelled order cannot be paid" });
    }

    const defaultGst = await getDefaultGstRate();
    const {
      payment_method = "Cash",
      amount_received,
      customer_name = existing.customer_name,
      customer_phone = existing.customer_phone,
      discount_type = existing.discount_type || "flat",
      discount_value,
      gst_rate = existing.gst_rate ?? defaultGst,
      items
    } = req.body;

    const currentItems =
      Array.isArray(items) && items.length > 0 ? items : existing.items;
    const effectiveDiscountVal =
      discount_value !== undefined ? discount_value : existing.discount || 0;

    const calc = calculateTotals(
      currentItems,
      discount_type,
      effectiveDiscountVal,
      gst_rate
    );

    const received = round2(
      Math.max(calc.grandTotal, Number(amount_received) || calc.grandTotal)
    );
    const change =
      payment_method === "Cash"
        ? round2(Math.max(0, received - calc.grandTotal))
        : 0;

    existing.customer_name = customer_name?.trim() || null;
    existing.customer_phone = customer_phone?.trim() || null;
    existing.subtotal = calc.subtotal;
    existing.discount_type = calc.discountType;
    existing.discount = calc.discountAmount;
    existing.gst_rate = calc.gstRate;
    existing.gst = calc.gst;
    existing.grand_total = calc.grandTotal;
    existing.payment_method = payment_method;
    existing.amount_received = received;
    existing.change_amount = change;
    existing.status = "Paid";
    existing.items = calc.sanitizedItems;

    await existing.save();

    if (existing.table_number) {
      await syncTableStatus(existing.table_number);
    }

    res.json({
      success: true,
      order: existing.toJSON(),
      message: "Payment settled successfully"
    });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// Cancel an order
exports.cancelOrder = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(404).json({ message: "Order not found" });
    }

    const existing = await Order.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ message: "Order not found" });
    }
    if (existing.status === "Cancelled") {
      return res.status(400).json({ message: "Order is already cancelled" });
    }

    existing.status = "Cancelled";
    await existing.save();

    if (existing.table_number) {
      await syncTableStatus(existing.table_number);
    }

    res.json({
      success: true,
      message: "Order cancelled successfully"
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Sales & dashboard summary
exports.getOrderSummary = async (req, res) => {
  try {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);

    const start7Days = new Date(startOfToday);
    start7Days.setDate(start7Days.getDate() - 6);

    const [
      todayOrders,
      allTimeAgg,
      openOrdersCount,
      occupiedTablesCount,
      totalTablesCount,
      topItemsAgg,
      last7DaysOrders
    ] = await Promise.all([
      Order.find({
        status: "Paid",
        created_at: { $gte: startOfToday, $lte: endOfToday }
      }).lean(),
      Order.aggregate([
        { $match: { status: "Paid" } },
        {
          $group: {
            _id: null,
            total_revenue: { $sum: "$grand_total" },
            total_orders: { $sum: 1 }
          }
        }
      ]),
      Order.countDocuments({ status: "Open" }),
      DiningTable.countDocuments({ status: "Occupied" }),
      DiningTable.countDocuments(),
      Order.aggregate([
        { $match: { status: "Paid" } },
        { $unwind: "$items" },
        {
          $group: {
            _id: "$items.product_name",
            total_qty: { $sum: "$items.quantity" },
            total_sales: { $sum: "$items.total" }
          }
        },
        { $sort: { total_qty: -1 } },
        { $limit: 8 },
        {
          $project: {
            _id: 0,
            product_name: "$_id",
            total_qty: 1,
            total_sales: { $round: ["$total_sales", 2] }
          }
        }
      ]),
      Order.find({
        status: "Paid",
        created_at: { $gte: start7Days, $lte: endOfToday }
      })
        .select("created_at grand_total")
        .lean()
    ]);

    const todayRevenue = round2(
      todayOrders.reduce((s, o) => s + Number(o.grand_total || 0), 0)
    );
    const todayGst = round2(
      todayOrders.reduce((s, o) => s + Number(o.gst || 0), 0)
    );
    const todayDiscount = round2(
      todayOrders.reduce((s, o) => s + Number(o.discount || 0), 0)
    );
    const todayCount = todayOrders.length;
    const todayAvg = todayCount > 0 ? round2(todayRevenue / todayCount) : 0;

    const paymentMap = new Map();
    const orderTypeMap = new Map();
    for (const o of todayOrders) {
      const pm = o.payment_method || "Cash";
      const pmEntry = paymentMap.get(pm) || { payment_method: pm, count: 0, total: 0 };
      pmEntry.count += 1;
      pmEntry.total = round2(pmEntry.total + Number(o.grand_total || 0));
      paymentMap.set(pm, pmEntry);

      const ot = o.order_type || "Dine-in";
      const otEntry = orderTypeMap.get(ot) || { order_type: ot, count: 0, total: 0 };
      otEntry.count += 1;
      otEntry.total = round2(otEntry.total + Number(o.grand_total || 0));
      orderTypeMap.set(ot, otEntry);
    }

    const dailyMap = new Map();
    for (const o of last7DaysOrders) {
      const d = new Date(o.created_at);
      const dayKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
        d.getDate()
      ).padStart(2, "0")}`;
      const entry = dailyMap.get(dayKey) || { day: dayKey, orders_count: 0, revenue: 0 };
      entry.orders_count += 1;
      entry.revenue = round2(entry.revenue + Number(o.grand_total || 0));
      dailyMap.set(dayKey, entry);
    }

    const allTime = allTimeAgg[0] || { total_revenue: 0, total_orders: 0 };

    res.json({
      today: {
        revenue: todayRevenue,
        orders: todayCount,
        avg_bill: todayAvg,
        gst: todayGst,
        discount: todayDiscount
      },
      all_time: {
        revenue: round2(allTime.total_revenue),
        orders: allTime.total_orders
      },
      live: {
        open_orders: openOrdersCount,
        occupied_tables: occupiedTablesCount,
        total_tables: totalTablesCount
      },
      payment_breakdown: Array.from(paymentMap.values()).sort(
        (a, b) => b.total - a.total
      ),
      order_type_breakdown: Array.from(orderTypeMap.values()).sort(
        (a, b) => b.total - a.total
      ),
      top_items: topItemsAgg,
      daily_sales: Array.from(dailyMap.values()).sort((a, b) =>
        a.day.localeCompare(b.day)
      )
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
