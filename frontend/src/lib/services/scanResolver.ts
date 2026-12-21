/**
 * Scan resolution: raw scanned text (from BLE, camera, or manual entry) to a
 * structured `ScannedCode`.
 *
 * `resolveScannedCode()` is the `resolveQrUrl() -> parseScannedCode()` chain the
 * scan router (`$lib/scan`) and the remaining per-page scan handlers share. It
 * never throws - both underlying calls already degrade gracefully (`resolveQrUrl`
 * falls back to the raw text on a failed redirect lookup; `parseScannedCode`
 * falls back to `{kind: 'unknown'}`) - so "always resolve before parsing" is
 * impossible to get wrong. What a code opens is the scan rule's business
 * (`$lib/scan/rule.ts`).
 */

import { resolveQrUrl } from '$lib/utils/qrUrl';
import { parseScannedCode, type ScannedCode } from '$lib/utils/scanCode';
import { createLogger } from '$lib/utils/logger';

const log = createLogger({ prefix: 'ScanResolver' });

/**
 * Resolve raw scanned text into a structured `ScannedCode`. Follows redirects
 * first via `resolveQrUrl()`, then parses the result via `parseScannedCode()`.
 * Never throws.
 */
export async function resolveScannedCode(rawText: string): Promise<ScannedCode> {
	const resolved = await resolveQrUrl(rawText);
	log.debug(`Resolved scan: ${resolved}`);
	return parseScannedCode(resolved);
}
