import { describe, expect, it } from "vitest";
import {
	CSV_EXPORT_HEADERS,
	escapeCsvField,
	formatSessionsToCsv,
	parseOpenFitJsonExport,
	parseWorkoutCsv,
} from "./data-portability";

describe("escapeCsvField", () => {
	it("returns empty string for null or undefined", () => {
		expect(escapeCsvField(null)).toBe("");
		expect(escapeCsvField(undefined)).toBe("");
	});

	it("leaves plain strings and numbers untouched", () => {
		expect(escapeCsvField("Bench Press")).toBe("Bench Press");
		expect(escapeCsvField(135.5)).toBe("135.5");
	});

	it("escapes commas, double quotes, and newlines per RFC 4180", () => {
		expect(escapeCsvField('Press, "Heavy"')).toBe('"Press, ""Heavy"""');
		expect(escapeCsvField("Line 1\nLine 2")).toBe('"Line 1\nLine 2"');
		expect(escapeCsvField("Line 1\r\nLine 2")).toBe('"Line 1\r\nLine 2"');
	});

	it("neutralizes spreadsheet formula prefixes on strings without altering numbers", () => {
		expect(escapeCsvField("=SUM(A1:A5)")).toBe("'=SUM(A1:A5)");
		expect(escapeCsvField("+10 lbs")).toBe("'+10 lbs");
		expect(escapeCsvField("-5 lbs")).toBe("'-5 lbs");
		expect(escapeCsvField("@cmd")).toBe("'@cmd");
		expect(escapeCsvField('=HYPERLINK("a","b")')).toBe(
			'"\'=HYPERLINK(""a"",""b"")"',
		);
		expect(escapeCsvField(-5)).toBe("-5");
	});
});

describe("formatSessionsToCsv", () => {
	it("formats ordered sessions, set groups, sets, durations, and escaped notes", () => {
		const csv = formatSessionsToCsv([
			{
				name: 'Push, "Heavy"',
				startTime: "2026-04-01T10:00:00.000Z",
				endTime: "2026-04-01T10:45:00.000Z",
				notes: "Felt strong\nPR day",
				setGroups: [
					{
						order: 1,
						sets: [
							{
								order: 1,
								type: "NORMAL",
								weight: 185,
								reps: 5,
								restTime: 120,
								rpe: 8.5,
								exercise: { name: "Bench Press" },
								weightUnit: { name: "lb" },
								repetitionUnit: { name: "Repetitions" },
							},
							{
								order: 0,
								type: "WARMUP",
								weight: 135,
								reps: 10,
								restTime: 60,
								rpe: null,
								exercise: { name: "Bench Press" },
								weightUnit: { name: "lb" },
								repetitionUnit: { name: "Repetitions" },
							},
						],
					},
					{
						order: 0,
						sets: [
							{
								order: 0,
								type: "NORMAL",
								weight: 0,
								reps: 15,
								restTime: 45,
								rpe: undefined,
								exercise: null,
								weightUnit: null,
								repetitionUnit: null,
							},
						],
					},
				],
			},
			{
				name: "Active Session",
				startTime: "2026-04-02T10:00:00.000Z",
				endTime: null,
				notes: null,
				setGroups: [
					{
						order: 0,
						sets: [
							{
								order: 0,
								type: "FAILURE",
								weight: 50,
								reps: 12,
								restTime: 90,
								rpe: 10,
								exercise: { name: "Cable Fly" },
								weightUnit: { name: "kg" },
								repetitionUnit: { name: "Repetitions" },
							},
						],
					},
				],
			},
			{
				name: "Bad End Time",
				startTime: "2026-04-03T10:00:00.000Z",
				endTime: "2026-04-03T09:00:00.000Z",
				notes: "",
				setGroups: [
					{
						order: 0,
						sets: [
							{
								order: 0,
								type: "DROPSET",
								weight: 40,
								reps: 8,
								restTime: 30,
								exercise: { name: "Curl" },
								weightUnit: { name: "lb" },
								repetitionUnit: { name: "Repetitions" },
							},
						],
					},
				],
			},
		]);

		const lines = csv.split("\n");
		expect(lines[0]).toBe(CSV_EXPORT_HEADERS.join(","));
		expect(csv).toContain(
			'2026-04-01T10:00:00.000Z,"Push, ""Heavy""",45,Unknown Exercise,1,NORMAL,0,,15,,,45,"Felt strong\nPR day"',
		);
		expect(csv).toContain(
			'2026-04-01T10:00:00.000Z,"Push, ""Heavy""",45,Bench Press,1,WARMUP,135,lb,10,Repetitions,,60,"Felt strong\nPR day"',
		);
		expect(csv).toContain(
			'2026-04-01T10:00:00.000Z,"Push, ""Heavy""",45,Bench Press,2,NORMAL,185,lb,5,Repetitions,8.5,120,"Felt strong\nPR day"',
		);
		expect(csv).toContain(
			"2026-04-02T10:00:00.000Z,Active Session,,Cable Fly,1,FAILURE,50,kg,12,Repetitions,10,90,",
		);
		expect(csv).toContain(
			"2026-04-03T10:00:00.000Z,Bad End Time,,Curl,1,DROPSET,40,lb,8,Repetitions,,30,",
		);
	});
});

describe("parseWorkoutCsv", () => {
	it("round-trips an OpenFit CSV export with quoted fields and newlines", () => {
		const exported = formatSessionsToCsv([
			{
				name: 'Upper "A"',
				startTime: "2026-04-01T10:00:00.000Z",
				endTime: "2026-04-01T11:00:00.000Z",
				notes: "Great session,\nnew PR",
				setGroups: [
					{
						order: 0,
						sets: [
							{
								order: 0,
								type: "WARMUP",
								weight: 135,
								reps: 8,
								restTime: 60,
								rpe: 6,
								exercise: { name: "Bench Press" },
								weightUnit: { name: "lb" },
								repetitionUnit: { name: "Repetitions" },
							},
							{
								order: 1,
								type: "NORMAL",
								weight: 185,
								reps: 5,
								restTime: 120,
								rpe: 8.5,
								exercise: { name: "Bench Press" },
								weightUnit: { name: "lb" },
								repetitionUnit: { name: "Repetitions" },
							},
						],
					},
					{
						order: 1,
						sets: [
							{
								order: 0,
								type: "FAILURE",
								weight: 70,
								reps: 12,
								restTime: 90,
								rpe: 10,
								exercise: { name: "Lat Pulldown" },
								weightUnit: { name: "kg" },
								repetitionUnit: { name: "Repetitions" },
							},
						],
					},
				],
			},
		]);

		const parsed = parseWorkoutCsv(`\uFEFF${exported}`);
		expect(parsed).toHaveLength(1);
		expect(parsed[0].name).toBe('Upper "A"');
		expect(parsed[0].notes).toBe("Great session,\nnew PR");
		expect(parsed[0].startTime.toISOString()).toBe("2026-04-01T10:00:00.000Z");
		expect(parsed[0].endTime?.toISOString()).toBe("2026-04-01T11:00:00.000Z");
		expect(parsed[0].setGroups).toHaveLength(2);
		expect(parsed[0].setGroups[0].sets).toEqual([
			{
				exerciseName: "Bench Press",
				type: "WARMUP",
				weight: 135,
				weightUnit: "lb",
				reps: 8,
				repetitionUnit: "Repetitions",
				restTime: 60,
				rpe: 6,
				completed: true,
			},
			{
				exerciseName: "Bench Press",
				type: "NORMAL",
				weight: 185,
				weightUnit: "lb",
				reps: 5,
				repetitionUnit: "Repetitions",
				restTime: 120,
				rpe: 8.5,
				completed: true,
			},
		]);
		expect(parsed[0].setGroups[1].sets[0]).toMatchObject({
			exerciseName: "Lat Pulldown",
			type: "FAILURE",
			weight: 70,
			weightUnit: "kg",
			reps: 12,
			rpe: 10,
		});
	});

	it("parses Strong and Hevy style CSV headers with duration formats and inferred units", () => {
		const strongCsv = [
			"Date,Workout Name,Duration,Exercise Name,Set Order,Set Type,Weight (kg),Reps,RPE,Notes",
			"2026-03-15 08:30:00,Leg Day,1h 15m,Back Squat,1,W,60,10,,",
			"2026-03-15 08:30:00,Leg Day,1h 15m,Back Squat,2,D,100,5,9,Strong depth",
			"2026-03-15 08:30:00,Leg Day,1h 15m,Romanian Deadlift,1,F,80,8,15,",
			"2026-03-15 08:30:00,Leg Day,1h 15m,,1,,0,0,,",
		].join("\r\n");

		const parsed = parseWorkoutCsv(strongCsv);
		expect(parsed).toHaveLength(1);
		expect(parsed[0].name).toBe("Leg Day");
		expect(parsed[0].notes).toBe("Strong depth");
		expect(parsed[0].endTime).not.toBeNull();
		expect(
			((parsed[0].endTime?.getTime() ?? 0) - parsed[0].startTime.getTime()) /
				60_000,
		).toBe(75);
		expect(parsed[0].setGroups).toHaveLength(2);
		expect(parsed[0].setGroups[0].sets[0]).toMatchObject({
			exerciseName: "Back Squat",
			type: "WARMUP",
			weight: 60,
			weightUnit: "kg",
			reps: 10,
			rpe: null,
		});
		expect(parsed[0].setGroups[0].sets[1]).toMatchObject({
			exerciseName: "Back Squat",
			type: "DROPSET",
			weight: 100,
			weightUnit: "kg",
			reps: 5,
			rpe: 9,
		});
		// Out-of-range RPE (15) is ignored as null
		expect(parsed[0].setGroups[1].sets[0]).toMatchObject({
			exerciseName: "Romanian Deadlift",
			type: "FAILURE",
			weight: 80,
			weightUnit: "kg",
			reps: 8,
			rpe: null,
		});
	});

	it("handles minimal CSV with inferred lb header, CR line endings, and invalid date/duration", () => {
		const csv =
			"Exercise,Weight (lbs),Reps,Duration\rBench Press,155,8,invalid\rBench Press,-5,bad,";
		const parsed = parseWorkoutCsv(csv);
		expect(parsed).toHaveLength(1);
		expect(parsed[0].name).toBe("Imported Workout");
		expect(parsed[0].setGroups[0].sets[0]).toMatchObject({
			exerciseName: "Bench Press",
			weight: 155,
			weightUnit: "lb",
			reps: 8,
		});
		expect(parsed[0].setGroups[0].sets[1]).toMatchObject({
			exerciseName: "Bench Press",
			weight: 0,
			reps: 0,
		});
	});

	it("throws descriptive errors for empty CSV, missing Exercise header, or no valid rows", () => {
		expect(() => parseWorkoutCsv("Date,Workout Name")).toThrow(
			/header row and at least one set/i,
		);
		expect(() => parseWorkoutCsv("Date,Weight,Reps\n2026-04-01,100,5")).toThrow(
			/missing a required "Exercise"/i,
		);
		expect(() => parseWorkoutCsv("Exercise,Reps\n,10")).toThrow(
			/No valid workout sets/i,
		);
	});
});

describe("parseOpenFitJsonExport", () => {
	it("parses a valid version 1 OpenFit export JSON payload", () => {
		const payload = JSON.stringify({
			version: 1,
			exportedAt: "2026-04-01T12:00:00.000Z",
			profile: {
				theme: "dark",
				defaultWeightUnit: "lb",
				defaultRepetitionUnit: "Repetitions",
			},
			gyms: [{ name: "Home Gym", equipment: ["Barbell"] }],
			customExercises: [
				{
					name: "Landmine Press",
					category: "Strength",
					level: "intermediate",
					equipment: "Barbell",
					force: "push",
					mechanic: "compound",
					primaryMuscles: ["Shoulders"],
					secondaryMuscles: ["Triceps"],
					instructions: ["Press up at an angle"],
				},
			],
			routines: [
				{
					name: "Push Pull",
					description: "Weekly split",
					days: [
						{
							description: "Push Day",
							weekdays: [1, 4],
							setGroups: [
								{
									type: "NORMAL",
									sets: [
										{
											exerciseName: "Landmine Press",
											reps: 10,
											weight: 45,
										},
									],
								},
							],
						},
					],
				},
			],
			sessions: [
				{
					name: "Push Day",
					startTime: "2026-04-01T10:00:00.000Z",
					endTime: "2026-04-01T10:50:00.000Z",
					impression: 5,
					setGroups: [],
				},
			],
		});

		const parsed = parseOpenFitJsonExport(payload);
		expect(parsed.version).toBe(1);
		expect(parsed.customExercises).toHaveLength(1);
		expect(parsed.routines).toHaveLength(1);
		expect(parsed.sessions).toHaveLength(1);
	});

	it("rejects malformed JSON and unsupported versions", () => {
		expect(() => parseOpenFitJsonExport("{not json")).toThrow(
			/Invalid JSON file/i,
		);
		expect(() =>
			parseOpenFitJsonExport(JSON.stringify({ version: 2 })),
		).toThrow(/Invalid OpenFit export format/i);
		expect(() => parseOpenFitJsonExport("null")).toThrow(
			/Invalid OpenFit export format/i,
		);
	});
});
