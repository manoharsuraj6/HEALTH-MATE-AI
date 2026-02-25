import { Pinecone } from "@pinecone-database/pinecone";
import { pipeline } from "@xenova/transformers";
import { v4 as uuidv4 } from 'uuid';


// Clients will be initialized lazily inside the function after dotenv has been configured.

function sanitizeMetadata(metadata) {
  const out = {};
  if (!metadata || typeof metadata !== 'object') return out;
  for (const [key, value] of Object.entries(metadata)) {
    if (value === undefined || value === null) continue;
    const t = typeof value;
    if (t === 'string' || t === 'number' || t === 'boolean') {
      out[key] = value;
    } else if (Array.isArray(value)) {
      if (value.every((v) => typeof v === 'string')) {
        out[key] = value;
      } else {
        out[key] = JSON.stringify(value);
      }
    } else {
      out[key] = JSON.stringify(value);
    }
  }
  return out;
}

let pineconeClient = null;
let pineconeIndex = null;
let embedderPromise = null;

function toTimestamp(value) {
  if (!value) return null;
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) return null;
  return parsed;
}

async function getNamespace() {
  const {
    PINECONE_API_KEY,
    PINECONE_INDEX_NAME,
  } = process.env;
  if (!PINECONE_API_KEY || !PINECONE_INDEX_NAME) {
    return null;
  }
  if (!pineconeClient) {
    pineconeClient = new Pinecone({ apiKey: PINECONE_API_KEY });
  }
  if (!pineconeIndex) {
    pineconeIndex = pineconeClient.Index(PINECONE_INDEX_NAME);
  }
  return pineconeIndex.namespace("prescriptions");
}

async function getEmbedder() {
  if (!embedderPromise) {
    embedderPromise = pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2');
  }
  return embedderPromise;
}

function normalizeMetadata(raw = {}) {
  const normalized = {};
  for (const [key, value] of Object.entries(raw)) {
    if (value === undefined || value === null) continue;
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if ((trimmed.startsWith('{') && trimmed.endsWith('}')) ||
          (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
        try {
          normalized[key] = JSON.parse(trimmed);
          continue;
        } catch (_) {
          // fall through to store original string
        }
      }
      if (key.endsWith('_ts')) {
        const num = Number(trimmed);
        normalized[key] = Number.isNaN(num) ? trimmed : num;
        continue;
      }
      normalized[key] = trimmed;
      continue;
    }
    if (typeof value === 'number' && key.endsWith('_ts')) {
      normalized[key] = value;
      continue;
    }
    normalized[key] = value;
  }
  return normalized;
}

/**
 * Creates an embedding for the given text and stores it in Pinecone.
 * @param {object} extractedData - The full object from geminiOCR.js ({ metadata, page_content }).
 * @returns {Promise<string>} - A promise that resolves to the unique record ID.
 */
export async function createEmbeddingAndStore(extractedData) {
  try {
    const namespace = await getNamespace();
    if (!namespace) {
      return null;
    }
    const embedder = await getEmbedder();

    const textToEmbed = extractedData.page_content;

    if (!textToEmbed) {
      throw new Error("No 'page_content' found to create an embedding.");
    }

    console.log("📝 Creating embedding for text...");

    // Step 1: Create embedding with HuggingFace all-MiniLM-L6-v2
    // Pool to a single vector and normalize for cosine similarity usage
    const output = await embedder(textToEmbed, { pooling: 'mean', normalize: true });
    const embedding = Array.from(output.data);
    console.log('Embedding length:', embedding.length); // should print 384

    // Step 2: Generate a unique ID and prepare the record
    const recordId = uuidv4();
    const enrichedMetadata = {
      ...(extractedData.metadata || {}),
    };
    const summaryData = extractedData.summary;
    if (summaryData && typeof summaryData === 'object') {
      enrichedMetadata.summary = summaryData;
      if (!enrichedMetadata.hospital && summaryData.hospital) {
        enrichedMetadata.hospital = summaryData.hospital;
      }
      if (!enrichedMetadata.doctor_name && summaryData.doctor) {
        enrichedMetadata.doctor_name = summaryData.doctor;
      }
      if (!enrichedMetadata.specialty && summaryData.specialty) {
        enrichedMetadata.specialty = summaryData.specialty;
      }
    }
    if (extractedData.page_content) {
      enrichedMetadata.page_content = extractedData.page_content;
    }
    if (!enrichedMetadata.record_type) {
      enrichedMetadata.record_type = "prescription";
    }
    if (!enrichedMetadata.uploaded_at) {
      enrichedMetadata.uploaded_at = new Date().toISOString();
    }
    const primaryDate = enrichedMetadata.date || enrichedMetadata.follow_up_date;
    const dateTs = toTimestamp(primaryDate);
    if (dateTs) {
      enrichedMetadata.date_ts = dateTs;
      enrichedMetadata.date_iso = new Date(dateTs).toISOString();
    }
    const uploadedTs = toTimestamp(enrichedMetadata.uploaded_at);
    if (uploadedTs) {
      enrichedMetadata.uploaded_at_ts = uploadedTs;
    }
    const metadataToStore = {
      ...sanitizeMetadata(enrichedMetadata),
      recordId: recordId
    };

    const recordsToUpsert = [
      {
        id: recordId,
        values: embedding,
        metadata: metadataToStore,
      },
    ];

    // Step 3: Target a namespace and upsert the data (THE RECTIFIED PART)
    // You can change "prescriptions" to any namespace you want.
    // If you don't have a specific one, using "default" is a good practice.
    console.log(`🌲 Storing vector with ID: ${recordId} in namespace "prescriptions"...`);
    await namespace.upsert(recordsToUpsert);

    console.log("✅ Successfully stored in Pinecone.");
    return recordId;

  } catch (error) {
    console.error("❌ Error in Pinecone service:", error);
    throw new Error("Failed to create embedding or store in Pinecone.");
  }
}

export async function queryRelevantPrescriptions(query, options = {}) {
  try {
    const namespace = await getNamespace();
    if (!namespace) {
      return [];
    }
    const embedder = await getEmbedder();
    const output = await embedder(query, { pooling: 'mean', normalize: true });
    const vector = Array.from(output.data);
    const topK = options.topK || 3;
    const filter = {
      record_type: 'prescription',
      ...(options.filter || {}),
    };
    const result = await namespace.query({
      vector,
      topK,
      filter,
      includeMetadata: true,
      includeValues: false,
    });
    const matches = (result?.matches || []).map((match) => {
      const metadata = normalizeMetadata(match.metadata || {});
      return {
        id: match.id,
        score: match.score,
        metadata,
      };
    });
    matches.sort((a, b) => {
      const aTs = a.metadata?.date_ts ?? a.metadata?.uploaded_at_ts ?? 0;
      const bTs = b.metadata?.date_ts ?? b.metadata?.uploaded_at_ts ?? 0;
      return bTs - aTs;
    });
    return matches.slice(0, topK);
  } catch (error) {
    console.error("❌ Error querying Pinecone:", error);
    throw new Error("Failed to query Pinecone.");
  }
}