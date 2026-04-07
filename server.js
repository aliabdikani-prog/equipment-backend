import express from 'express';
import cors from 'cors';
import multer from 'multer';
import dotenv from 'dotenv';
import OpenAI from 'openai';
import fs from 'fs';
import path from 'path';

dotenv.config();

const app = express();
const port = process.env.PORT || 3001;

const upload = multer({
  dest: 'uploads/',
  limits: {
    fileSize: 10 * 1024 * 1024,
  },
});

app.use(cors());
app.use(express.json());

if (!process.env.OPENAI_API_KEY) {
  console.error('Missing OPENAI_API_KEY in .env');
  process.exit(1);
}

const client = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

function getUploadedFile(req) {
  if (req.file) return req.file;
  if (Array.isArray(req.files) && req.files.length > 0) return req.files[0];
  return null;
}

function extractTextFromResponse(response) {
  if (typeof response.output_text === 'string' && response.output_text.trim()) {
    return response.output_text.trim();
  }

  const output = response.output;
  if (!Array.isArray(output)) return '';

  const texts = [];

  for (const item of output) {
    if (!Array.isArray(item.content)) continue;

    for (const part of item.content) {
      if (part?.type === 'output_text' && typeof part.text === 'string') {
        texts.push(part.text);
      }
    }
  }

  return texts.join('\n').trim();
}

function normalizeConfidence(value) {
  return value === 'High' || value === 'Medium' || value === 'Low'
    ? value
    : 'Medium';
}

function normalizeString(value, fallback = '') {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

function normalizeStringArray(value) {
  if (!Array.isArray(value)) return [];

  return value
    .filter((item) => typeof item === 'string' && item.trim())
    .map((item) => item.trim());
}

function firstNonEmptyString(...values) {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }
  return '';
}

function mergeInstructionArrays(...arrays) {
  const merged = arrays.flatMap((arr) => normalizeStringArray(arr));
  const unique = [...new Set(merged)];
  return unique.slice(0, 5);
}

function normalizeScanResult(parsed) {
  const machineName = firstNonEmptyString(
    parsed.machineName,
    parsed.machine,
    parsed.equipmentName,
    'Unknown machine'
  );

  const whatItDoes = firstNonEmptyString(
    parsed.whatItDoes,
    parsed.description,
    Array.isArray(parsed.targetMuscles) && parsed.targetMuscles.length
      ? `This machine mainly targets ${parsed.targetMuscles.join(', ')}.`
      : '',
    'This machine helps train a specific muscle group using a guided movement.'
  );

  const howToUseIt = mergeInstructionArrays(
    parsed.howToUseIt,
    parsed.setupSteps,
    parsed.usageSteps,
    parsed.steps
  );

  const whenToUseIt = firstNonEmptyString(
    parsed.whenToUseIt,
    parsed.beginnerTip,
    'This is usually useful when you want a more guided machine-based exercise.'
  );

  return {
    machineName,
    whatItDoes,
    howToUseIt:
      howToUseIt.length > 0
        ? howToUseIt
        : [
            'Adjust the seat or handles so the setup feels comfortable.',
            'Start with light weight and move slowly with control.',
            'Stop the set if anything feels sharp, painful, or unstable.',
          ],
    whenToUseIt,
    confidence: normalizeConfidence(parsed.confidence),
  };
}

function validateScanResult(result) {
  return (
    typeof result.machineName === 'string' &&
    result.machineName.trim().length > 0 &&
    typeof result.whatItDoes === 'string' &&
    result.whatItDoes.trim().length > 0 &&
    Array.isArray(result.howToUseIt) &&
    result.howToUseIt.length > 0 &&
    typeof result.whenToUseIt === 'string' &&
    result.whenToUseIt.trim().length > 0 &&
    ['High', 'Medium', 'Low'].includes(result.confidence)
  );
}

function getMimeTypeFromFile(file) {
  const extension = path.extname(file.originalname || '').toLowerCase();

  if (extension === '.png') return 'image/png';
  if (extension === '.webp') return 'image/webp';
  if (extension === '.heic') return 'image/heic';
  return 'image/jpeg';
}

async function analyzeEquipmentImage(base64Image, mimeType = 'image/jpeg') {
  const response = await client.responses.create({
    model: 'gpt-4.1-mini',
    input: [
      {
        role: 'system',
        content: [
          {
            type: 'input_text',
            text:
              'You are Gymli, a beginner-friendly gym equipment assistant. ' +
              'Identify the most prominent gym machine in the image and return safe, simple, structured guidance. ' +
              'If uncertain, say so clearly and lower confidence. ' +
              'Never invent dangerous instructions. ' +
              'Keep the response practical, short, and easy to understand. ' +
              'Return JSON only.',
          },
        ],
      },
      {
        role: 'user',
        content: [
          {
            type: 'input_text',
            text: `Analyze this gym machine photo and return valid JSON only with this exact schema:
{
  "machineName": "string",
  "whatItDoes": "string",
  "howToUseIt": ["string"],
  "whenToUseIt": "string",
  "confidence": "High|Medium|Low"
}

Rules:
- Be concise and practical.
- howToUseIt should have 3-5 items.
- whatItDoes should be 1-2 sentences max.
- whenToUseIt should be 1-2 sentences max.
- If the machine cannot be identified confidently, still return the schema but set confidence to Low and explain uncertainty simply in machineName or whatItDoes.
- Return JSON only with no markdown, no prose, and no code fences.`,
          },
          {
            type: 'input_image',
            image_url: `data:${mimeType};base64,${base64Image}`,
          },
        ],
      },
    ],
  });

  const rawText = extractTextFromResponse(response);

  if (!rawText) {
    throw new Error('Model returned empty output.');
  }

  let parsed;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error(`Model returned non-JSON output: ${rawText}`);
  }

  const normalized = normalizeScanResult(parsed);

  if (!validateScanResult(normalized)) {
    throw new Error(
      `Model returned invalid scan result structure. Raw parsed output: ${JSON.stringify(parsed)}`
    );
  }

  return normalized;
}

async function handleAnalyzeRequest(req, res, expectedFieldName) {
  let filePath = null;

  try {
    const uploadedFile = getUploadedFile(req);

    if (!uploadedFile) {
      return res.status(400).json({
        error: `No image uploaded. Use form-data key "${expectedFieldName}".`,
      });
    }

    filePath = uploadedFile.path;
    const mimeType = getMimeTypeFromFile(uploadedFile);
    const base64Image = fs.readFileSync(filePath, { encoding: 'base64' });

    const result = await analyzeEquipmentImage(base64Image, mimeType);
    return res.json(result);
  } catch (error) {
    console.error('Equipment analyze error:', error);

    return res.status(500).json({
      error: 'Failed to analyze equipment image.',
      details: error?.message || 'Unknown error',
    });
  } finally {
    if (filePath && fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
      } catch (cleanupError) {
        console.error('Failed to clean up upload:', cleanupError);
      }
    }
  }
}

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'equipment-backend' });
});

app.post('/scan', upload.single('file'), async (req, res) => {
  return handleAnalyzeRequest(req, res, 'file');
});

app.post('/analyze-equipment', upload.single('image'), async (req, res) => {
  return handleAnalyzeRequest(req, res, 'image');
});

app.use((error, _req, res, _next) => {
  if (error instanceof multer.MulterError) {
    return res.status(400).json({
      error: 'Upload error.',
      details: error.message,
    });
  }

  return res.status(500).json({
    error: 'Unexpected server error.',
    details: error?.message || 'Unknown error',
  });
});

app.listen(port, () => {
  console.log(`Equipment backend running on http://localhost:${port}`);
});