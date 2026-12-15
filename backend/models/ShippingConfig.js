const mongoose = require('mongoose');

const zoneRatesSchema = new mongoose.Schema(
  {
    tamilNadu: { type: Number, required: true, min: 0 },
    kerala: { type: Number, required: true, min: 0 },
    andhraPradesh: { type: Number, required: true, min: 0 },
    karnataka: { type: Number, required: true, min: 0 },
    telangana: { type: Number, required: true, min: 0 },
    restOfIndia: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const shippingConfigSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      default: 'default',
      unique: true,
    },
    bulkTierEnabled: {
      type: Boolean,
      default: true,
    },
    bulkThreshold: {
      type: Number,
      default: 20,
      min: 0,
    },
    piecesPerDozen: {
      type: Number,
      default: 12,
      min: 1,
    },
    standardRates: {
      type: zoneRatesSchema,
      default: () => ({
        tamilNadu: 90,
        kerala: 150,
        andhraPradesh: 150,
        karnataka: 150,
        telangana: 150,
        restOfIndia: 250,
      }),
    },
    bulkRates: {
      type: zoneRatesSchema,
      default: () => ({
        tamilNadu: 120,
        kerala: 240,
        andhraPradesh: 240,
        karnataka: 240,
        telangana: 240,
        restOfIndia: 340,
      }),
    },
    updatedBy: {
      type: String,
      default: '',
      trim: true,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('ShippingConfig', shippingConfigSchema);
