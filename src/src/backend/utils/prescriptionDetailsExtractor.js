import { GoogleGenerativeAI } from "@google/generative-ai";

const apiKey = "AIzaSyA3J0gS8nxf9Vx4PLLneEYI7MKa5bFjeS0";

const genAI = apiKey ? new GoogleGenerativeAI(apiKey) : null;
const MODEL_NAME = "gemini-2.5-flash";

export async function extractPrescriptionDetails(imageBuffer, mimeType, originalFilename) {
  try {
    if (!genAI) {
      throw new Error("Gemini API key is not configured. Please set GEMINI_API_KEY or GOOGLE_API_KEY in the environment.");
    }

    const base64Image = imageBuffer.toString("base64");

    const prompt = `You are a medical data extraction assistant. Analyze the attached prescription image and return a single valid JSON object with the following schema:
{
  "hospital": string,
  "doctor": string,
  "specialty": string,
  "source_file": string
}
Constraints:
- Always return JSON only (no markdown or prose).
- Use "Unknown" when an item cannot be located.
- "specialty" should reflect the doctor's medical specialty or department if available; otherwise "Unknown".
- "source_file" must match the provided filename.
`;

    const imagePart = { inlineData: { mimeType, data: base64Image } };
    const model = genAI.getGenerativeModel({ model: MODEL_NAME });
    const result = await model.generateContent([prompt, imagePart]);
    const responseText = result.response.text();

    let cleaned = responseText
      .replace(/```json/gi, "")
      .replace(/```/g, "")
      .trim();

    let parsed;
    try {
      parsed = JSON.parse(cleaned);
    } catch (_) {
      const start = responseText.indexOf("{");
      const end = responseText.lastIndexOf("}");
      if (start !== -1 && end !== -1 && end > start) {
        const candidate = responseText.slice(start, end + 1);
        parsed = JSON.parse(candidate);
      } else {
        throw new SyntaxError("Model response did not contain a valid JSON object.");
      }
    }

    return {
      hospital: parsed.hospital || "Unknown",
      doctor: parsed.doctor || "Unknown",
      specialty: parsed.specialty || "Unknown",
      source_file: originalFilename,
    };
  } catch (error) {
    console.error("❌ Error extracting prescription details:", error);
    throw new Error("Failed to extract prescription details from the image.");
  }
}
