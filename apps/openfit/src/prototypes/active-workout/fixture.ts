export type SetRow = {
	id: string;
	exercise: string;
	round: number;
	load: string;
	amount: string;
	weightUnit: "lbs" | "kg";
	repUnit: "reps" | "sec";
	rest: number;
	previous?: string;
	type: "Working" | "Warm-up";
	rpe?: number;
	done?: boolean;
};

export type Group = { id: string; name: string; kind: string; rows: SetRow[] };

export function sampleWorkout(): Group[] {
	const set = (
		id: string,
		exercise: string,
		round: number,
		load: string,
		amount: string,
		extras: Partial<SetRow> = {},
	): SetRow => ({
		id,
		exercise,
		round,
		load,
		amount,
		weightUnit: "lbs",
		repUnit: "reps",
		rest: 90,
		type: "Working",
		...extras,
	});
	const bench = "Barbell bench press";
	const row = "Chest-supported dumbbell row";
	const pull = "Rope face pull";
	const hold = "Hollow body hold";
	const raise = "Single-arm cable lateral raise";
	return [
		{
			id: "bench",
			name: bench,
			kind: "Barbell",
			rows: [
				set("b1", bench, 1, "95", "10", {
					type: "Warm-up",
					done: true,
					rest: 45,
					previous: "95 lbs × 10",
				}),
				set("b2", bench, 2, "135", "8", {
					done: true,
					previous: "135 lbs × 8",
				}),
				set("b3", bench, 3, "145", "8", { previous: "140 lbs × 8" }),
				set("b4", bench, 4, "145", "8", { previous: "140 lbs × 7" }),
			],
		},
		{
			id: "pull",
			name: "Row + face pull",
			kind: "Superset",
			rows: [1, 2, 3].flatMap((round) => [
				set(`r${round}`, row, round, "45", "12", {
					rest: 0,
					previous: "40 lbs × 12",
				}),
				set(`f${round}`, pull, round, "25", "15", {
					rest: 60,
					previous: "25 lbs × 14",
				}),
			]),
		},
		{
			id: "hold",
			name: hold,
			kind: "Timed exercise",
			rows: [1, 2].map((round) =>
				set(`h${round}`, hold, round, "0", "30", {
					repUnit: "sec",
					rest: 30,
					previous: "30 sec",
				}),
			),
		},
		{
			id: "raise",
			name: raise,
			kind: "Cable",
			rows: [
				set("l1", raise, 1, "7.5", "12", {
					weightUnit: "kg",
					rest: 0,
					previous: "7.5 kg × 11",
				}),
			],
		},
	];
}

export const duration = (seconds: number, hours = false) => {
	const two = (n: number) => String(n).padStart(2, "0");
	const minutes = Math.floor(seconds / 60);
	const tail = `${two(hours ? minutes % 60 : minutes)}:${two(seconds % 60)}`;
	return hours ? `${two(Math.floor(minutes / 60))}:${tail}` : tail;
};

export function fieldError(value: string, field: "load" | "amount") {
	if (field === "load")
		return /^\d+(?:[.,]\d+)?$/.test(value.trim())
			? ""
			: "Enter a weight of 0 or more.";
	return /^\d+$/.test(value.trim()) ? "" : "Enter a whole number of 0 or more.";
}

export type ClockState = {
	remaining: number;
	end: number | null;
	total: number;
};
export const idleClock: ClockState = { remaining: 0, end: null, total: 0 };
export const remainingAt = (clock: ClockState, now: number) =>
	clock.end === null
		? clock.remaining
		: Math.max(0, Math.ceil((clock.end - now) / 1000));
export const startClock = (seconds: number): ClockState => ({
	end: Date.now() + seconds * 1000,
	total: seconds,
	remaining: seconds,
});
