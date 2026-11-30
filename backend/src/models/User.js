import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 80,
    },
    bio: { 
      type: String, 
      trim: true, 
      maxlength: 240, 
      default: "" 
    },
    location: { 
      type: String, 
      trim: true, 
      maxlength: 80, 
      default: "" 
    },
    portrait: { 
      type: String, 
      maxlength: 6200, 
      default: "" 
    },
    profileEditedAt: {
       type: Date, 
      default: null 
    },
    coverImage: { 
      type: String, 
      maxlength: 180000, 
      default: "", 
      select: false 
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    role: {
      type: String,
      enum: ["user", "admin"],
      default: "user",
      required: true,
    },
    status: {
      type: String,
      enum: ["active", "suspended", "terminated"],
      default: "active",
      required: true,
      index: true,
    },
    statusReason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: "",
    },
    statusChangedAt: {
      type: Date,
      default: null,
    },
    statusChangedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    preferences: {
      language: {
        type: String,
        enum: ["en", "hi"],
        default: "en",
      },
      theme: {
        type: String,
        enum: ["light", "dark", "system"],
        default: "system",
      },
    },
  },
  { timestamps: true },
);

export default mongoose.model("User", userSchema);
