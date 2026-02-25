import { GoogleGenerativeAI } from "@google/generative-ai";

let chatModel = null;

function getChatModel() {
  const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
  if (!apiKey) {
    return null;
  }
  if (!chatModel) {
    const genAI = new GoogleGenerativeAI(apiKey);
    chatModel = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
  }
  return chatModel;
}

function formatContextItems(contextItems = []) {
  if (!Array.isArray(contextItems) || contextItems.length === 0) {
    return "No matching records were found.";
  }
  return contextItems
    .map((item, index) => {
      const metadata = item.metadata || {};
      const diagnosis = metadata.diagnosis || metadata.summary?.diagnosis || "Unknown";
      const medicines = metadata.medicines;
      let medicinesText = "None";
      if (Array.isArray(medicines) && medicines.length > 0) {
        medicinesText = medicines
          .map((med) => {
            if (typeof med === "string") {
              return med;
            }
            const name = med?.name || "Unknown";
            const dosage = med?.dosage || med?.instruction || med?.frequency || "";
            return dosage ? `${name} (${dosage})` : name;
          })
          .join(", ");
      } else if (typeof medicines === "string" && medicines.trim() !== "") {
        medicinesText = medicines;
      }
      const date = metadata.date_iso || metadata.date || metadata.uploaded_at || "Unknown date";
      const doctor = metadata.summary?.doctor || metadata.doctor_name || "Unknown doctor";
      const hospital = metadata.summary?.hospital || metadata.hospital || "Unknown hospital";
      const summary = metadata.page_content || metadata.summary?.notes || metadata.summary?.description || "";
      const trimmedSummary = summary && summary.length > 600 ? `${summary.slice(0, 600)}...` : summary;
      return `Record ${index + 1} (Doctor: ${doctor}, Hospital: ${hospital}, Date: ${date})\nDiagnosis: ${diagnosis}\nMedicines: ${medicinesText}\nDetails: ${trimmedSummary}`;
    })
    .join("\n\n");
}

export async function generateChatResponse(query, contextItems = []) {
  const model = getChatModel();
  if (!model) {
    return "I located matching prescription records, but the AI service is not configured.";
  }
  const contextBlock = formatContextItems(contextItems);
  const prompt = `You are HealthMind AI, a helpful medical assistant. Answer the patient's question using the provided prescription context. Reference the findings directly without inventing new data. If the context does not contain the answer, advise the patient to consult their healthcare provider. Respond in under five sentences.\n\nQuestion: ${query}\n\nPrescription Context:\n${contextBlock}`;
  const result = await model.generateContent([prompt]);
  const text = result?.response?.text?.() || "";
  return text.trim() || "I was unable to produce a response.";
}

function extractJsonPayload(input) {
  if (!input) {
    return null;
  }
  const trimmed = input.trim();
  try {
    return JSON.parse(trimmed);
  } catch (_) {
    const fenced = trimmed.match(/```json([\s\S]*?)```/i) || trimmed.match(/```([\s\S]*?)```/);
    if (fenced && fenced[1]) {
      try {
        return JSON.parse(fenced[1].trim());
      } catch (_) {
      }
    }
    const braces = trimmed.match(/\{[\s\S]*\}/);
    if (braces && braces[0]) {
      try {
        return JSON.parse(braces[0]);
      } catch (_) {
      }
    }
  }
  return null;
}

function normalizeNumber(value) {
  const num = Number(value);
  return Number.isFinite(num) ? num : 0;
}

function normalizeText(value) {
  if (value === undefined || value === null) {
    return "";
  }
  if (Array.isArray(value)) {
    return value
      .map((item) => normalizeText(item))
      .filter(Boolean)
      .join("; ");
  }
  if (typeof value === "object") {
    if (value.summary) {
      return normalizeText(value.summary);
    }
    const values = Object.values(value)
      .map((item) => normalizeText(item))
      .filter(Boolean);
    return values.join("; ");
  }
  return String(value).trim();
}

function normalizeDietPlanStructure(raw = {}) {
  const dietSource =
    raw.diet_plan ||
    raw.dietPlan ||
    raw.plan ||
    raw.meal_plan ||
    {};
  const dietPlan = {
    breakfast: normalizeText(dietSource.breakfast || dietSource.morning || dietSource.breakfast_meal),
    lunch: normalizeText(dietSource.lunch || dietSource.afternoon || dietSource.lunch_meal),
    dinner: normalizeText(dietSource.dinner || dietSource.evening || dietSource.dinner_meal || dietSource.supper),
    nutrition: normalizeText(
      dietSource.nutrition ||
        dietSource.nutritional_balance ||
        raw.nutrition ||
        raw.nutritional_balance ||
        raw.nutrition_summary ||
        raw.nutrition_notes
    ),
  };

  const riskSource = raw.risk_analysis || raw.risk || {};
  const riskSlices = Array.isArray(riskSource.slices)
    ? riskSource.slices
    : Array.isArray(raw.risk_slices)
    ? raw.risk_slices
    : Array.isArray(raw.risks)
    ? raw.risks
    : [];
  const normalizedSlices = riskSlices
    .map((slice) => {
      if (!slice || typeof slice !== "object") {
        return null;
      }
      const label = slice.label || slice.name || slice.condition || "Risk";
      const value = normalizeNumber(slice.value || slice.percentage || slice.percent);
      return {
        label,
        value,
      };
    })
    .filter(Boolean);

  const riskAssessment = normalizeText(
    raw.risk_assessment || raw.assessment || raw.analysis || (riskSource && riskSource.assessment)
  );

  const tipsSource = Array.isArray(raw.health_tips)
    ? raw.health_tips
    : Array.isArray(raw.tips)
    ? raw.tips
    : Array.isArray(raw.wellness_tips)
    ? raw.wellness_tips
    : [];
  const healthTips = tipsSource
    .map((tip) => {
      if (!tip || typeof tip !== "object") {
        return null;
      }
      const title = tip.title || tip.heading || tip.area || "Tip";
      const description = normalizeText(tip.description || tip.detail || tip.text || tip.recommendation);
      return {
        title,
        description,
      };
    })
    .filter(Boolean);

  return {
    diagnosisSummary: normalizeText(
      raw.diagnosis_summary || raw.diagnosis || raw.condition_summary || raw.health_profile
    ),
    dietPlan,
    riskSlices: normalizedSlices,
    riskAssessment,
    healthTips,
  };
}

export async function generateDietPlanResponse(query, contextItems = []) {
  const model = getChatModel();
  if (!model) {
    return {
      plan: normalizeDietPlanStructure(),
      rawOutput: null,
      notice: "AI service is not configured.",
      generatedAt: new Date().toISOString(),
    };
  }
  const contextBlock = formatContextItems(contextItems);
  const prompt = `You are HealthMind AI, a clinical dietician assistant. A patient described their health concern as: ${query}. Use the prescription context to understand diagnoses, medicines, and medical history. Produce a personalized diet and risk summary in strict JSON with this schema:\n{\n  "diet_plan": {\n    "diagnosis_summary": string (brief summary of relevant diagnoses),\n    "breakfast": string,\n    "lunch": string,\n    "dinner": string,\n    "nutrition": string (calories, protein, carbs, fats)\n  },\n  "risk_analysis": {"slices": [{"label": string, "value": number}]},\n  "risk_assessment": string,\n  "health_tips": [{"title": string, "description": string}]\n}\nRespond with JSON only.\n\nPrescription Context:\n${contextBlock}`;
  try {
    const result = await model.generateContent([prompt]);
    const text = result?.response?.text?.() || "";
    const parsed = extractJsonPayload(text);
    const plan = normalizeDietPlanStructure(parsed || {});
    return {
      plan,
      rawOutput: parsed || text,
      notice: null,
      generatedAt: new Date().toISOString(),
    };
  } catch (error) {
    console.error("⚠️  Diet plan generation error:", error);
    return {
      plan: normalizeDietPlanStructure(),
      rawOutput: null,
      notice: `Unable to generate AI diet plan automatically. ${error?.message || "Please try again later."}`,
      generatedAt: new Date().toISOString(),
    };
  }
}
