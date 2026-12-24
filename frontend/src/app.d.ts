// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	namespace App {
		// interface Error {}
		// interface Locals {}
		// interface PageData {}
		interface PageState {
			/** The full-screen camera is open: its same-page history entry (Back closes it). */
			scanCamera?: boolean;
			cardForm?: boolean;
			/** Crop & rotate is open: its same-page history entry (Back closes it). */
			cropRotate?: boolean;
			/** The app path the item page was opened from, for its back link and after a delete. */
			itemOrigin?: string;
			/** The phone's select mode is on: its same-page history entry (Back leaves select mode). */
			selecting?: boolean;
		}
		// interface Platform {}
	}
}

export {};
