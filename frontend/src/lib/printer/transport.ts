import type { PrinterTransportAdapter } from './link';
import { browserBluetooth, webBluetoothTransport, type BluetoothLike } from './webBluetoothLink';
import { browserSerial, webSerialTransport, type SerialLike } from './webSerialLink';

/**
 * Which transport this browser prints over: feature detection, no setting. Web Serial
 * (Bluetooth RFCOMM) when the browser has it, else Web Bluetooth (BLE). A browser with
 * neither (Firefox, Safari) cannot print, and every print action hides.
 */

/** The browser APIs the detection looks at, injectable for tests. */
export interface TransportEnv {
	serial: SerialLike | null;
	bluetooth: BluetoothLike | null;
}

export function printerTransport(
	env: TransportEnv = { serial: browserSerial(), bluetooth: browserBluetooth() }
): PrinterTransportAdapter | null {
	if (env.serial) return webSerialTransport(env.serial);
	if (env.bluetooth) return webBluetoothTransport(env.bluetooth);
	return null;
}
