// PROTOTYPE stub data: plausible household numbers, not read from Homebox.
export const cleanup = {
	total: 37,
	rooms: [
		{ room: 'Garage', n: 14 },
		{ room: 'Basement', n: 8 },
		{ room: 'Office', n: 9 },
		{ room: 'Kitchen', n: 6 },
	],
	kinds: [
		{ kind: 'No photo', n: 15 },
		{ kind: 'Not tagged', n: 11 },
		{ kind: 'Likely duplicate', n: 4 },
		{ kind: 'Vague name', n: 5 },
		{ kind: 'Shared asset ID', n: 2 },
	],
};

export const lent = [
	{ item: 'Cordless drill', borrower: 'Jonas', since: '12 Nov', due: '1 Dec', overdue: true },
	{ item: 'Aluminium ladder', borrower: 'Kurt (next door)', since: '28 Oct', due: '15 Nov', overdue: true },
	{ item: '4-person tent', borrower: 'Mia', since: '3 Dec', due: '28 Dec', overdue: false },
	{ item: 'Azul (board game)', borrower: 'Lena', since: '10 Dec', due: null, overdue: false },
];
export const overdue = lent.filter((l) => l.overdue).length;
export const goneCount = 23;

export const recentItems = [
	{ name: 'Bosch PST 18 jigsaw', path: 'Garage › Shelf 2 › Box B', tag: '001-309', when: '2 h ago', photo: true },
	{ name: 'USB-C hub (Anker 7-in-1)', path: 'Office › Desk drawer', tag: '001-308', when: 'yesterday', photo: true },
	{ name: 'Fondue set', path: 'Kitchen › Top cabinet', tag: '001-307', when: 'yesterday', photo: false },
	{ name: 'Christmas lights (warm white)', path: 'Basement › Rack 1 › Bin 4', tag: '001-306', when: '3 days ago', photo: true },
	{ name: 'Spare HDMI cables', path: 'Office › Cable box', tag: '999-041', when: '4 days ago', photo: false },
];

export const recentLocations = [
	{ name: 'Shelf 2', path: 'Garage', items: 42 },
	{ name: 'Desk drawer', path: 'Office', items: 17 },
	{ name: 'Bin 4', path: 'Basement › Rack 1', items: 9 },
];

export const draft = { name: 'Makita impact driver', photos: 2, location: 'Garage › Shelf 2' };
export const tags = { next: '001-312', unusedPrinted: 6, lastPrint: '001-310 + 001-311' };
export const printer = { name: 'Phomemo M110', paired: true };
