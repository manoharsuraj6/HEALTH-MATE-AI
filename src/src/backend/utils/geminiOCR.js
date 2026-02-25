import { GoogleGenerativeAI } from "@google/generative-ai";

// Initialize the Gemini AI client
const genAI = new GoogleGenerativeAI("AIzaSyBhH1HRItc4UcF1fLbE8XkKfZOMWrn0Yfg");

/**
 * Extracts structured data from a prescription image using the Gemini Vision model.
 * @param {Buffer} imageBuffer - The image file data as a buffer.
 * @param {string} mimeType - The MIME type of the image (e.g., "image/png").
 * @param {string} originalFilename - The original name of the uploaded file.
 * @returns {Promise<object>} - A promise that resolves to the structured data from Gemini.
 */
export async function processPrescriptionImage(imageBuffer, mimeType, originalFilename) {
  try {
    const base64Image = imageBuffer.toString("base64");
    const prompt = `
      Analyze the medical prescription image.
      Extract the information and return ONLY a single valid JSON object.
      Do not include markdown formatting like \`\`\`json.
      The JSON object must have two top-level keys: "metadata" and "page_content".

      The "metadata" object should contain:
      - patient_id: String (use a placeholder like "P12345" if not present)
      - patient_name: String
      - record_type: "prescription"
      - doctor_name: String (use "Unknown" if not found)
      - date: String in "YYYY-MM-DD" format
      - diagnosis: String summarizing symptoms or reason for visit
      - investigation_advice: Array of strings for tests like X-rays or MRIs
      - medicines: Array of objects, each with "name" and "dosage"
      - follow_up_date: String in "YYYY-MM-DD" format
      - advice: Array of strings for non-medicine advice like "Physiotherapy"
      
      The "page_content" should be a single string that is a human-readable summary
      of the entire prescription.
    `;

    const imagePart = { inlineData: { mimeType, data: base64Image } };
    const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
    
    const result = await model.generateContent([prompt, imagePart]);
    const responseText = result.response.text();
    
    console.log("🧾 Extracted JSON string from Gemini:", responseText);
    // Some model variants may wrap the JSON in markdown fences; strip them first
    let cleaned = responseText
      .replace(/```json/gi, "")
      .replace(/```/g, "")
      .trim();

    let extractedData;
    try {
      extractedData = JSON.parse(cleaned);
    } catch (_) {
      // Fallback: extract the first JSON object between the first '{' and last '}'
      const start = responseText.indexOf('{');
      const end = responseText.lastIndexOf('}');
      if (start !== -1 && end !== -1 && end > start) {
        const candidate = responseText.slice(start, end + 1);
        extractedData = JSON.parse(candidate);
      } else {
        throw new SyntaxError('Model response did not contain valid JSON object.');
      }
    }

    // Add the source filename to the metadata before returning
    extractedData.metadata.source_file = originalFilename;
    
    return extractedData;

  } catch (error) {
    console.error("❌ Error extracting data from image:", error);
    throw new Error("Failed to extract prescription data from the image.");
  }
}