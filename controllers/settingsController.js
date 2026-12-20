const Setting = require("../models/Setting");

const ALLOWED_KEYS = [
  "hotel_name",
  "hotel_tagline",
  "address",
  "phone",
  "gstin",
  "gst_rate",
  "receipt_footer"
];

// Get all settings as an object
exports.getSettings = async (req, res) => {
  try {
    const rows = await Setting.find().lean();
    const settings = {};
    for (const row of rows) {
      settings[row.key] = row.value;
    }
    res.json(settings);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Update settings
exports.updateSettings = async (req, res) => {
  try {
    const ops = [];
    for (const key of ALLOWED_KEYS) {
      if (req.body[key] !== undefined) {
        let val = String(req.body[key]).trim();
        if (key === "gst_rate") {
          const num = Number(val);
          val = Number.isFinite(num) && num >= 0 && num <= 28 ? String(num) : "5";
        }
        ops.push(
          Setting.updateOne(
            { key },
            { $set: { key, value: val } },
            { upsert: true }
          )
        );
      }
    }

    await Promise.all(ops);

    const rows = await Setting.find().lean();
    const settings = {};
    for (const row of rows) {
      settings[row.key] = row.value;
    }

    res.json({
      success: true,
      settings,
      message: "Settings saved successfully"
    });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};
