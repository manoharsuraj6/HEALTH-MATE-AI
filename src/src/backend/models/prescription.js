import mongoose from "mongoose";

const prescriptionSchema = new mongoose.Schema(
  {
    hospital: { type: String, default: "Unknown" },
    doctor: { type: String, default: "Unknown" },
    specialty: { type: String, default: "Unknown" },
    summary: { type: mongoose.Schema.Types.Mixed, default: {} },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
    page_content: { type: String, default: "" },
    cloudinaryUrl: { type: String },
    pineconeRecordId: { type: String },
    sourceFileName: { type: String },
  },
  {
    timestamps: true,
  }
);

export default mongoose.models.Prescription ||
  mongoose.model("Prescription", prescriptionSchema);
