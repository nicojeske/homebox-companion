import type { PrinterTransportAdapter } from './link';
import { browserSerial, webSerialTransport, type SerialLike } from './webSerialLink';

/**
 * Which transport this browser prints over: feature detection, no setting. Web Serial
 * (Bluetooth RFCOMM) when the browser has it; Web Bluetooth joins as the fallback. A browser
 * with neither (Firefox, Safari) cannot print, and every print action hides.
 */

/** The browser APIs the detection looks at, injectable for tests. */
export interface TransportEnv {
	serial: SerialLike | null;
}

export function printerTransport(
	env: TransportEnv = { serial: browserSerial() }
): PrinterTransportAdapter | null {
	if (env.serial) return webSerialTransport(env.serial);
	return null;
}
