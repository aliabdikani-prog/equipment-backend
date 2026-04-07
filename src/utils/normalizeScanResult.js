export function normalizeScanResult(parsed) {
  return {
    machineName:
      typeof parsed?.machineName === 'string' && parsed.machineName.trim()
        ? parsed.machineName.trim()
        : 'Unknown machine',

    whatItDoes:
      typeof parsed?.whatItDoes === 'string' && parsed.whatItDoes.trim()
        ? parsed.whatItDoes.trim()
        : 'This machine helps train a muscle group, but the exact equipment is unclear.',

    howToUseIt:
      Array.isArray(parsed?.howToUseIt)
        ? parsed.howToUseIt
            .filter((item) => typeof item === 'string' && item.trim())
            .slice(0, 5)
        : [],

    whenToUseIt:
      typeof parsed?.whenToUseIt === 'string' && parsed.whenToUseIt.trim()
        ? parsed.whenToUseIt.trim()
        : 'Use it when it matches your workout goals and you understand the setup.',

    confidence:
      parsed?.confidence === 'High' ||
      parsed?.confidence === 'Medium' ||
      parsed?.confidence === 'Low'
        ? parsed.confidence
        : 'Medium',
  };
}

export function isValidNormalizedScanResult(result) {
  return (
    result &&
    typeof result.machineName === 'string' &&
    typeof result.whatItDoes === 'string' &&
    Array.isArray(result.howToUseIt) &&
    result.howToUseIt.every((item) => typeof item === 'string') &&
    typeof result.whenToUseIt === 'string' &&
    ['High', 'Medium', 'Low'].includes(result.confidence)
  );
}