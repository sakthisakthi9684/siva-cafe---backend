const mongoose = require("mongoose");
const Category = require("../models/Category");
const Product = require("../models/Product");
const DiningTable = require("../models/DiningTable");
const Setting = require("../models/Setting");

async function seedInitialData() {
  const defaultSettings = {
    hotel_name: "Grand Spice Hotel & Restaurant",
    hotel_tagline: "Authentic Dining & Hospitality",
    address: "12 MG Road, Commercial Complex, City - 600001",
    phone: "+91 98765 43210",
    gstin: "33AABCU9603R1ZM",
    gst_rate: "5",
    receipt_footer: "Thank you for dining with us! Visit again."
  };

  for (const [key, value] of Object.entries(defaultSettings)) {
    await Setting.updateOne(
      { key },
      { $setOnInsert: { key, value } },
      { upsert: true }
    );
  }

  const tableCount = await DiningTable.countDocuments();
  if (tableCount === 0) {
    const tablesToInsert = [];
    for (let i = 1; i <= 12; i++) {
      tablesToInsert.push({
        table_number: String(i),
        label: `Table ${i}`,
        capacity: i <= 4 ? 2 : i <= 9 ? 4 : 6,
        status: "Available"
      });
    }
    await DiningTable.insertMany(tablesToInsert);
  }

  const [categoryCount, productCount] = await Promise.all([
    Category.countDocuments(),
    Product.countDocuments()
  ]);

  if (categoryCount === 0 && productCount === 0) {
    const seedCategories = [
      "Breakfast",
      "Starters",
      "Main Course",
      "Biryani & Rice",
      "Breads",
      "Beverages",
      "Desserts"
    ];

    const createdCategories = await Category.insertMany(
      seedCategories.map((name) => ({ name }))
    );
    const catMap = {};
    for (const cat of createdCategories) {
      catMap[cat.name] = cat._id;
    }

    const menuItems = [
      { name: "Masala Dosa", category: "Breakfast", price: 85, food_type: "Veg" },
      { name: "Idli Vada (2+1)", category: "Breakfast", price: 65, food_type: "Veg" },
      { name: "Poori Masala", category: "Breakfast", price: 90, food_type: "Veg" },
      { name: "Egg Omelette", category: "Breakfast", price: 60, food_type: "Egg" },
      { name: "Paneer Tikka", category: "Starters", price: 220, food_type: "Veg" },
      { name: "Gobi Manchurian", category: "Starters", price: 160, food_type: "Veg" },
      { name: "Chicken 65", category: "Starters", price: 210, food_type: "Non-Veg" },
      { name: "Pepper Chicken Fry", category: "Starters", price: 240, food_type: "Non-Veg" },
      { name: "Paneer Butter Masala", category: "Main Course", price: 230, food_type: "Veg" },
      { name: "Dal Tadka", category: "Main Course", price: 150, food_type: "Veg" },
      { name: "Butter Chicken", category: "Main Course", price: 270, food_type: "Non-Veg" },
      { name: "Mutton Rogan Josh", category: "Main Course", price: 340, food_type: "Non-Veg" },
      { name: "Veg Meals (Thali)", category: "Main Course", price: 160, food_type: "Veg" },
      { name: "Chicken Dum Biryani", category: "Biryani & Rice", price: 240, food_type: "Non-Veg" },
      { name: "Mutton Biryani", category: "Biryani & Rice", price: 320, food_type: "Non-Veg" },
      { name: "Veg Pulao", category: "Biryani & Rice", price: 170, food_type: "Veg" },
      { name: "Chicken Fried Rice", category: "Biryani & Rice", price: 190, food_type: "Non-Veg" },
      { name: "Butter Naan", category: "Breads", price: 55, food_type: "Veg" },
      { name: "Malabar Parotta (2 pcs)", category: "Breads", price: 60, food_type: "Veg" },
      { name: "Tandoori Roti", category: "Breads", price: 35, food_type: "Veg" },
      { name: "Filter Coffee", category: "Beverages", price: 35, food_type: "Veg" },
      { name: "Masala Tea", category: "Beverages", price: 25, food_type: "Veg" },
      { name: "Fresh Lime Soda", category: "Beverages", price: 55, food_type: "Veg" },
      { name: "Mango Lassi", category: "Beverages", price: 90, food_type: "Veg" },
      { name: "Gulab Jamun (2 pcs)", category: "Desserts", price: 75, food_type: "Veg" },
      { name: "Vanilla Ice Cream", category: "Desserts", price: 80, food_type: "Veg" }
    ];

    await Product.insertMany(
      menuItems.map((item) => ({
        name: item.name,
        category_id: catMap[item.category],
        price: item.price,
        image: null,
        food_type: item.food_type,
        status: "Available"
      }))
    );
  }
}

async function connectDatabase() {
  const uri = process.env.MONGO_URI || "mongodb://127.0.0.1:27017/hotel_pos";
  await mongoose.connect(uri);
  console.log(`MongoDB connected: ${mongoose.connection.host}/${mongoose.connection.name}`);
  await seedInitialData();
  return mongoose.connection;
}

module.exports = { connectDatabase, mongoose };
