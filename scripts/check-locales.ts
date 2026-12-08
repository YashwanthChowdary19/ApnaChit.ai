import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const localesDir = path.resolve(__dirname, '..', 'locales');
const sourcePath = path.join(localesDir, 'en.json');

const EXPECTED_LOCALE_CODES = [
  'as',
  'bn',
  'brx',
  'doi',
  'gu',
  'hi',
  'kn',
  'ks',
  'kok',
  'mai',
  'ml',
  'mni',
  'mr',
  'ne',
  'or',
  'pa',
  'sa',
  'sat',
  'sd',
  'ta',
  'te',
  'ur',
] as const;

function flattenKeys(
  obj: Record<string, unknown>,
  prefix = ''
): Map<string, string> {
  const result = new Map<string, string>();
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      const nested = flattenKeys(value as Record<string, unknown>, fullKey);
      for (const [nestedKey, nestedValue] of nested.entries()) {
        result.set(nestedKey, nestedValue);
      }
    } else if (typeof value === 'string') {
      result.set(fullKey, value);
    }
  }
  return result;
}

function extractPlaceholders(text: string): string[] {
  const matches = text.match(/\{\{\s*[\w.-]+\s*\}\}/g) ?? [];
  return Array.from(new Set(matches.map((m) => m.replace(/\s+/g, '')))).sort();
}

function main() {
  if (!fs.existsSync(sourcePath)) {
    console.error(`Source locale file not found: ${sourcePath}`);
    process.exit(1);
  }

  const sourceJson = JSON.parse(fs.readFileSync(sourcePath, 'utf8')) as Record<string, unknown>;
  const sourceKeys = flattenKeys(sourceJson);

  console.log(`Source locale en.json loaded (${sourceKeys.size} keys across ${Object.keys(sourceJson).length} namespaces).\n`);

  let totalMissing = 0;
  let totalEmpty = 0;
  let totalPlaceholderMismatches = 0;
  let missingFiles = 0;

  for (const code of EXPECTED_LOCALE_CODES) {
    const filePath = path.join(localesDir, `${code}.json`);
    if (!fs.existsSync(filePath)) {
      console.error(`[MISSING FILE] locales/${code}.json`);
      missingFiles += 1;
      continue;
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Record<string, unknown>;
    } catch (error) {
      console.error(`[INVALID JSON] locales/${code}.json:`, error);
      missingFiles += 1;
      continue;
    }

    const localeKeys = flattenKeys(parsed);
    const missing: string[] = [];
    const empty: string[] = [];
    const placeholderErrors: string[] = [];

    for (const [key, enValue] of sourceKeys.entries()) {
      if (!localeKeys.has(key)) {
        missing.push(key);
        continue;
      }
      const val = localeKeys.get(key) ?? '';
      if (val.trim().length === 0) {
        empty.push(key);
        continue;
      }

      const expectedVars = extractPlaceholders(enValue);
      const actualVars = extractPlaceholders(val);
      if (expectedVars.join(',') !== actualVars.join(',')) {
        placeholderErrors.push(
          `${key} (expected ${expectedVars.join(', ') || 'none'}, got ${actualVars.join(', ') || 'none'})`
        );
      }
    }

    totalMissing += missing.length;
    totalEmpty += empty.length;
    totalPlaceholderMismatches += placeholderErrors.length;

    if (missing.length === 0 && empty.length === 0 && placeholderErrors.length === 0) {
      console.log(`[OK] ${code}.json (${localeKeys.size}/${sourceKeys.size} keys)`);
    } else {
      console.log(`[ISSUES] ${code}.json: ${missing.length} missing, ${empty.length} empty, ${placeholderErrors.length} placeholder mismatches`);
      for (const k of missing.slice(0, 20)) {
        console.log(`  - missing: ${k}`);
      }
      if (missing.length > 20) {
        console.log(`  ... and ${missing.length - 20} more missing keys`);
      }
      for (const k of empty.slice(0, 10)) {
        console.log(`  - empty: ${k}`);
      }
      for (const err of placeholderErrors.slice(0, 10)) {
        console.log(`  - placeholder: ${err}`);
      }
    }
  }

  console.log('\nSummary:');
  console.log(`  Missing files: ${missingFiles}`);
  console.log(`  Missing keys: ${totalMissing}`);
  console.log(`  Empty values: ${totalEmpty}`);
  console.log(`  Placeholder mismatches: ${totalPlaceholderMismatches}`);

  if (missingFiles > 0 || totalMissing > 0 || totalEmpty > 0 || totalPlaceholderMismatches > 0) {
    process.exit(1);
  }
}

main();
