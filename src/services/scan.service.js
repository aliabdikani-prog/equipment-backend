import fs from 'fs';
import { openai } from '../lib/openai.js';
import {
  normalizeScanResult,
  isValidNormalizedScanResult,
} from '../utils/normalizeScanResult.js';
import { HttpError } from '../utils/httpError.js';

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

function stripMarkdownCodeFences(text) {
  if (!text || typeof text !== 'string') return '';

  let cleaned = text.trim();

  if (cleaned.startsWith('```json')) {
    cleaned = cleaned.replace(/^```json\s*/i, '');
  } else if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```\s*/i, '');
  }

  if (cleaned.endsWith('```')) {
    cleaned = cleaned.replace(/\s*```$/i, '');
  }

  return cleaned.trim();
}

function extractJsonObject(text) {
  const cleaned = stripMarkdownCodeFences(text);

  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');

  if (firstBrace === -1 || lastBrace === -1 || lastBrace < firstBrace) {
    return cleaned;
  }

  return cleaned.slice(firstBrace, lastBrace + 1).trim();
}

export async function analyzeEquipmentImage({ filePath, mimeType }) {
  if (!filePath) {
    throw new HttpError(400, 'Missing file path for scan.');
  }

  const base64Image = fs.readFileSync(filePath, { encoding: 'base64' });

  const response = await openai.responses.create({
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
              'Return JSON only with no markdown code fences.',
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
- Return raw JSON only. Do not wrap the JSON in markdown or code fences.
- Be concise and practical.
- howToUseIt should have 3-5 items.
- whatItDoes should be 1-2 sentences max.
- whenToUseIt should be 1-2 sentences max.
- If the machine cannot be identified confidently, still return the schema but set confidence to Low and explain uncertainty simply in machineName or whatItDoes.`,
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
    throw new HttpError(500, 'Model returned empty output.');
  }

  const jsonText = extractJsonObject(rawText);

  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new HttpError(500, `Model returned non-JSON output: ${rawText}`);
  }

  const normalized = normalizeScanResult(parsed);

  if (!isValidNormalizedScanResult(normalized)) {
    throw new HttpError(500, 'Model returned invalid scan result structure.');
  }

  return normalized;
}