const mongoose = require("mongoose");

const diningTableSchema = new mongoose.Schema(
  {
    table_number: {
      type: String,
      required: true,
      unique: true,
      trim: true
    },
    label: {
      type: String,
      required: true,
      trim: true
    },
    capacity: {
      type: Number,
      default: 4,
      min: 1
    },
    status: {
      type: String,
      enum: ["Available", "Occupied"],
      default: "Available"
    }
  },
  {
    timestamps: true,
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

module.exports = mongoose.model("DiningTable", diningTableSchema);
