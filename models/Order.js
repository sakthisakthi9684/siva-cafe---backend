const mongoose = require("mongoose");

const orderItemSchema = new mongoose.Schema(
  {
    product_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
      default: null
    },
    product_name: {
      type: String,
      required: true,
      trim: true
    },
    food_type: {
      type: String,
      default: "Veg"
    },
    price: {
      type: Number,
      required: true,
      min: 0
    },
    quantity: {
      type: Number,
      required: true,
      min: 1
    },
    total: {
      type: Number,
      required: true,
      min: 0
    }
  },
  {
    toJSON: {
      virtuals: true,
      transform: (_, ret) => {
        ret.id = ret._id.toString();
        delete ret._id;
      }
    }
  }
);

const orderSchema = new mongoose.Schema(
  {
    invoice_number: {
      type: String,
      required: true,
      unique: true
    },
    order_type: {
      type: String,
      enum: ["Dine-in", "Takeaway", "Room Service"],
      default: "Dine-in"
    },
    table_number: {
      type: String,
      default: null
    },
    room_number: {
      type: String,
      default: null
    },
    customer_name: {
      type: String,
      default: null
    },
    customer_phone: {
      type: String,
      default: null
    },
    subtotal: {
      type: Number,
      default: 0
    },
    discount_type: {
      type: String,
      enum: ["flat", "percent"],
      default: "flat"
    },
    discount: {
      type: Number,
      default: 0
    },
    gst_rate: {
      type: Number,
      default: 5
    },
    gst: {
      type: Number,
      default: 0
    },
    grand_total: {
      type: Number,
      default: 0
    },
    payment_method: {
      type: String,
      default: "Cash"
    },
    amount_received: {
      type: Number,
      default: 0
    },
    change_amount: {
      type: Number,
      default: 0
    },
    status: {
      type: String,
      enum: ["Open", "Paid", "Cancelled"],
      default: "Paid"
    },
    notes: {
      type: String,
      default: null
    },
    items: [orderItemSchema]
  },
  {
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
    toJSON: {
      virtuals: true,
      versionKey: false,
      transform: (_, ret) => {
        ret.id = ret._id.toString();
        delete ret._id;
      }
    }
  }
);

module.exports = mongoose.model("Order", orderSchema);
