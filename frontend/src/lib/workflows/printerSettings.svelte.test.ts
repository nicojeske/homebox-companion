import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('$lib/api/printer', () => ({
	CONFIRM_REQUIRED_STATUS: 428,
	printer: { get: vi.fn(), setNextTagNumber: vi.fn(), setRoll: vi.fn(), reserve: vi.fn() },
}));

import { ApiError } from '$lib/api/client';
import { printer, type PrinterState } from '$lib/api/printer';
import { DEFAULT_ROLL_SETTINGS } from '$lib/printer/rollGeometry';
import {
	PRINTING_NEEDS_CHROME,
	PrinterSettingsService,
	RollSettingsForm,
} from './printerSettings.svelte';

const roll = { x_offset: 58, gap: 16, row_height: 75, density: 6, speed: 1 };

function serverState(overrides: Partial<PrinterState> = {}): PrinterState {
	return {
		next_tag_number: 1281,
		is_set: true,
		hint: 1281,
		running_low: false,
		reserve_from: 1281,
		ceiling_warning: false,
		highest_asset_id: 999_234,
		roll,
		...overrides,
	};
}

const unset = serverState({ next_tag_number: null, is_set: false, reserve_from: null });

let service: PrinterSettingsService;

beforeEach(() => {
	vi.clearAllMocks();
	service = new PrinterSettingsService({ printingAvailable: true });
});

describe('can print', () => {
	it('says the settings are loading, or did not load, rather than not set', async () => {
		let loaded!: (state: PrinterState) => void;
		vi.mocked(printer.get).mockReturnValue(new Promise((resolve) => (loaded = resolve)));

		const loading = service.load();
		expect(service.printDisabledReason).toBe('Loading the printer settings…');
		loaded(serverState());
		await loading;
		expect(service.printDisabledReason).toBeNull();

		const failing = new PrinterSettingsService({ printingAvailable: true });
		vi.mocked(printer.get).mockRejectedValue(new Error('Network down'));
		await failing.load();
		expect(failing.canPrint).toBe(false);
		expect(failing.printDisabledReason).toBe("The printer settings didn't load: Network down");
	});

	it('is off with the Settings text until the Next tag number is set', async () => {
		vi.mocked(printer.get).mockResolvedValue(unset);
		await service.load();

		expect(service.canPrint).toBe(false);
		expect(service.printDisabledReason).toBe('Set the Next tag number in Settings → Printer');
	});

	it('is on once the Next tag number is set', async () => {
		vi.mocked(printer.get).mockResolvedValue(unset);
		await service.load();
		vi.mocked(printer.setNextTagNumber).mockResolvedValue(serverState());

		await service.setNextTagNumber(1281);

		expect(service.canPrint).toBe(true);
		expect(service.printDisabledReason).toBeNull();
	});

	it('is off in a browser that cannot reach the printer, even with the number set', async () => {
		const noPrinting = new PrinterSettingsService({ printingAvailable: false });
		vi.mocked(printer.get).mockResolvedValue(serverState());
		await noPrinting.load();

		expect(noPrinting.printingAvailable).toBe(false);
		expect(noPrinting.canPrint).toBe(false);
		expect(noPrinting.printDisabledReason).toBe(PRINTING_NEEDS_CHROME);
		expect(PRINTING_NEEDS_CHROME).toMatch(/needs Chrome/);
	});
});

describe('roll settings', () => {
	it('are the defaults until loaded, then the server values', async () => {
		expect(service.roll).toEqual(DEFAULT_ROLL_SETTINGS);

		const custom = { ...roll, x_offset: 40, density: 9 };
		vi.mocked(printer.get).mockResolvedValue(serverState({ roll: custom }));
		await service.load();

		expect(service.roll).toEqual(custom);
		expect(service.rollGeometry).toEqual({ offset: 40, gap: 16, height: 75 });
	});
});

describe('the next tag', () => {
	it('is the number the next print takes, past Homebox when it holds higher', async () => {
		vi.mocked(printer.get).mockResolvedValue(
			serverState({ next_tag_number: 1600, hint: 2001, reserve_from: 2001 })
		);
		await service.load();

		expect(service.nextTag).toBe('002-001');
		expect(service.noneLeft).toBe(false);
	});

	it('is none left once the next print would reach 999-000', async () => {
		vi.mocked(printer.get).mockResolvedValue(
			serverState({ next_tag_number: 999_000, reserve_from: 999_000, running_low: true })
		);
		await service.load();

		expect(service.nextTag).toBeNull();
		expect(service.noneLeft).toBe(true);
	});

	it('is nothing while unset or not loaded', async () => {
		expect(service.nextTag).toBeNull();
		vi.mocked(printer.get).mockResolvedValue(unset);
		await service.load();

		expect(service.nextTag).toBeNull();
		expect(service.noneLeft).toBe(false);
	});
});

describe('warnings', () => {
	it('names the not-set, ceiling and running-low problems', async () => {
		vi.mocked(printer.get).mockResolvedValue(
			serverState({ ceiling_warning: true, highest_asset_id: 1500, running_low: true })
		);
		await service.load();

		expect(service.warnings.map((w) => w.kind)).toEqual(['ceiling', 'running-low']);
		expect(service.warnings[0].message).toContain('001-500');

		vi.mocked(printer.get).mockResolvedValue(unset);
		await service.load();

		expect(service.warnings.map((w) => w.kind)).toEqual(['not-set']);
	});

	it('says how many tag numbers are left when running low', async () => {
		vi.mocked(printer.get).mockResolvedValue(
			serverState({ next_tag_number: 1600, reserve_from: 995_000, running_low: true })
		);
		await service.load();

		expect(service.warnings[0].message).toContain('4,000');
	});

	it('says no tag numbers are left once the next print would reach 999-000', async () => {
		vi.mocked(printer.get).mockResolvedValue(
			serverState({ next_tag_number: 999_000, reserve_from: 999_000, running_low: true })
		);
		await service.load();

		expect(service.warnings).toEqual([
			{ kind: 'none-left', message: 'No tag numbers are left before 999-000.' },
		]);
	});

	it('are none when all is well', async () => {
		vi.mocked(printer.get).mockResolvedValue(serverState());
		await service.load();

		expect(service.warnings).toEqual([]);
	});
});

describe('setting the Next tag number', () => {
	beforeEach(async () => {
		vi.mocked(printer.get).mockResolvedValue(serverState());
		await service.load();
	});

	it('saves a forward move straight away', async () => {
		vi.mocked(printer.setNextTagNumber).mockResolvedValue(serverState({ next_tag_number: 1300 }));

		expect(await service.setNextTagNumber(1300)).toBe('saved');

		expect(printer.setNextTagNumber).toHaveBeenCalledWith(1300, false);
		expect(service.state?.next_tag_number).toBe(1300);
	});

	it('asks for a confirm on a backward move, then sends it confirmed', async () => {
		vi.mocked(printer.setNextTagNumber).mockRejectedValueOnce(
			new ApiError(428, 'Numbers you skip back over may already be printed')
		);

		expect(await service.setNextTagNumber(1260)).toBe('needs-confirm');
		expect(service.pendingBackward).toBe(1260);
		expect(service.state?.next_tag_number).toBe(1281);

		vi.mocked(printer.setNextTagNumber).mockResolvedValue(serverState({ next_tag_number: 1260 }));
		expect(await service.confirmBackward()).toBe('saved');

		expect(printer.setNextTagNumber).toHaveBeenLastCalledWith(1260, true);
		expect(service.pendingBackward).toBeNull();
		expect(service.state?.next_tag_number).toBe(1260);
	});

	it('drops the backward move on cancel', async () => {
		vi.mocked(printer.setNextTagNumber).mockRejectedValueOnce(new ApiError(428, 'confirm'));
		await service.setNextTagNumber(1260);

		service.cancelBackward();

		expect(service.pendingBackward).toBeNull();
		expect(printer.setNextTagNumber).toHaveBeenCalledTimes(1);
	});

	it("shows the server's refusal", async () => {
		vi.mocked(printer.setNextTagNumber).mockRejectedValueOnce(
			new ApiError(409, 'Homebox already holds tag number 001-250')
		);

		expect(await service.setNextTagNumber(1200)).toBe('refused');

		expect(service.saveError).toBe('Homebox already holds tag number 001-250');
		expect(service.state?.next_tag_number).toBe(1281);
	});

	it.each(['', 'abc', '0', '999-000', '1000000'])(
		'refuses %j before asking the server',
		async (text) => {
			expect(await service.setNextTagNumberFromText(text)).toBe('refused');
			expect(service.saveError).toBe('Enter a tag number from 000-001 to 998-999');
			expect(printer.setNextTagNumber).not.toHaveBeenCalled();
		}
	);

	it.each([
		['001-300', 1300],
		['1300', 1300],
		['a1300', 1300],
	])('reads %j as %i', async (text, value) => {
		vi.mocked(printer.setNextTagNumber).mockResolvedValue(serverState({ next_tag_number: value }));

		await service.setNextTagNumberFromText(text);

		expect(printer.setNextTagNumber).toHaveBeenCalledWith(value, false);
	});
});

describe('reserving tag numbers', () => {
	it('returns the numbers and moves the Next tag number on', async () => {
		vi.mocked(printer.get).mockResolvedValue(serverState({ next_tag_number: 988_999 }));
		await service.load();
		vi.mocked(printer.reserve).mockResolvedValue({
			numbers: [989_000, 989_001],
			state: serverState({ next_tag_number: 989_002, reserve_from: 989_002, running_low: true }),
		});

		expect(await service.reserve(2)).toEqual([989_000, 989_001]);

		expect(printer.reserve).toHaveBeenCalledWith(2);
		expect(service.state?.next_tag_number).toBe(989_002);
		expect(service.state?.running_low).toBe(true);
	});
});

describe('ensureLoaded', () => {
	it('loads once for every print spot that asks', async () => {
		vi.mocked(printer.get).mockResolvedValue(serverState());

		await Promise.all([service.ensureLoaded(), service.ensureLoaded()]);
		await service.ensureLoaded();

		expect(printer.get).toHaveBeenCalledTimes(1);
		expect(service.canPrint).toBe(true);
	});
});

describe('roll settings', () => {
	const edited = { x_offset: 40, gap: 20, row_height: 80, density: 9, speed: 3 };

	it('saves on the server and the next print geometry follows', async () => {
		vi.mocked(printer.get).mockResolvedValue(serverState());
		await service.load();
		vi.mocked(printer.setRoll).mockResolvedValue(serverState({ roll: edited }));

		expect(await service.setRoll(edited)).toBe(true);

		expect(printer.setRoll).toHaveBeenCalledWith(edited);
		expect(service.roll).toEqual(edited);
		expect(service.rollGeometry).toEqual({ offset: 40, gap: 20, height: 80 });
		expect(service.state?.next_tag_number).toBe(1281);
	});

	it('keeps the old values and says why when the server refuses', async () => {
		vi.mocked(printer.get).mockResolvedValue(serverState());
		await service.load();
		vi.mocked(printer.setRoll).mockRejectedValue(new Error('Density: out of range'));

		expect(await service.setRoll(edited)).toBe(false);

		expect(service.roll).toEqual(roll);
		expect(service.rollError).toBe('Density: out of range');
	});

	it('resets to 58 / 16 / 75 / 6 / 1', async () => {
		vi.mocked(printer.get).mockResolvedValue(serverState({ roll: edited }));
		await service.load();
		vi.mocked(printer.setRoll).mockResolvedValue(serverState());

		await service.resetRoll();

		expect(printer.setRoll).toHaveBeenCalledWith({
			x_offset: 58,
			gap: 16,
			row_height: 75,
			density: 6,
			speed: 1,
		});
		expect(service.roll).toEqual(DEFAULT_ROLL_SETTINGS);
	});
});

describe('the roll settings form', () => {
	const edited = { x_offset: 40, gap: 20, row_height: 80, density: 9, speed: 3 };

	beforeEach(async () => {
		vi.mocked(printer.get).mockResolvedValue(serverState());
		await service.load();
	});

	it('shows the saved values until a field is edited', () => {
		const form = new RollSettingsForm(service);

		expect(form.text('x_offset')).toBe('58');
		form.edit('x_offset', '40');
		expect(form.text('x_offset')).toBe('40');
		expect(form.dirty).toBe(true);
	});

	it('names a value out of range and does not save', async () => {
		const form = new RollSettingsForm(service);

		form.edit('density', '16');

		expect(form.error('density')).toBe('Density: a whole number from 1 to 15');
		expect(await form.save()).toBe(false);
		expect(printer.setRoll).not.toHaveBeenCalled();
	});

	it('saves the edited values for every device and starts over from them', async () => {
		vi.mocked(printer.setRoll).mockResolvedValue(serverState({ roll: edited }));
		const form = new RollSettingsForm(service);
		for (const [key, value] of Object.entries(edited)) {
			form.edit(key as keyof typeof edited, String(value));
		}

		expect(await form.save()).toBe(true);

		expect(printer.setRoll).toHaveBeenCalledWith(edited);
		expect(form.dirty).toBe(false);
		expect(form.text('x_offset')).toBe('40');
	});

	it('puts one field back to its default', () => {
		const form = new RollSettingsForm(service);
		form.edit('gap', '30');

		form.useDefault('gap');

		expect(form.text('gap')).toBe('16');
		expect(form.isDefault('gap')).toBe(true);
	});
});

describe('reading the Next tag number fresh', () => {
	it('asks the server every time and updates the displayed number', async () => {
		vi.mocked(printer.get).mockResolvedValue(
			serverState({ next_tag_number: 107, reserve_from: 107 })
		);
		await service.ensureLoaded();
		vi.mocked(printer.get).mockResolvedValue(
			serverState({ next_tag_number: 120, reserve_from: 120 })
		);

		await expect(service.readNextTag()).resolves.toBe(120);
		expect(service.nextTag).toBe('000-120');
	});

	it('answers null when the read fails, and keeps what it had', async () => {
		vi.mocked(printer.get).mockResolvedValue(serverState());
		await service.load();
		vi.mocked(printer.get).mockRejectedValue(new Error('Network down'));

		await expect(service.readNextTag()).resolves.toBeNull();
		expect(service.state?.next_tag_number).toBe(1281);
		expect(service.printDisabledReason).toBeNull();
	});

	it('answers null while the number is unset', async () => {
		vi.mocked(printer.get).mockResolvedValue(unset);

		await expect(service.readNextTag()).resolves.toBeNull();
	});
});
