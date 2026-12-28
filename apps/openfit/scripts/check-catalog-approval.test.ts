import { spawnSync } from "node:child_process";
import {
	copyFileSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const SCRIPT = fileURLToPath(
	new URL("./check-catalog-approval.ts", import.meta.url),
);

const press = {
	catalogKey: "made-up-press",
	name: "Made-Up Press",
	category: "strength",
	equipment: "barbell",
	aliases: [{ alias: "Pretend Press", importDefault: true }],
	loadType: "external",
	trainingTypeOf: null,
	watch: null,
	primaryMuscles: ["chest"],
	secondaryMuscles: ["triceps", "shoulders"],
	level: "beginner",
	force: "push",
	mechanic: "compound",
};

const stretch = {
	...press,
	catalogKey: "made-up-stretch",
	name: "Made-Up Stretch",
	category: "mobility",
	equipment: null,
	aliases: [],
	primaryMuscles: ["glutes"],
	secondaryMuscles: [],
	force: null,
	mechanic: null,
};

const HEADER = `| Exercise | Level | Primary | Secondary | Force | Mechanic |
| --- | --- | --- | --- | --- | --- |`;
const PRESS_ROW =
	"| Made-Up Press | beginner | chest | triceps, shoulders | push | compound |";
const STRETCH_ROW = "| Made-Up Stretch | beginner | glutes | – | – | – |";

function approvalOf(...rows: string[]): string {
	return `## Approved\n\n${HEADER}\n${rows.join("\n")}\n\nThat is all.\n`;
}

/** The manifest entry an exercise file was made from. */
function manifestEntry(
	exercise: typeof press | typeof stretch,
	bodyweightCandidate: "full" | "partial" | null = null,
) {
	const { primaryMuscles, secondaryMuscles, level, force, mechanic, ...held } =
		exercise;
	return { ...held, bodyweightCandidate, discipline: "strength" };
}

let dir = "";
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "openfit-catalog-approval-"));
	// A copy outside the repository finds no node_modules and no `@/` alias.
	copyFileSync(SCRIPT, join(dir, "check.ts"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function check({
	approvals = [approvalOf(PRESS_ROW, STRETCH_ROW)],
	manifest = [manifestEntry(press), manifestEntry(stretch)],
	files = [press, stretch],
}: {
	approvals?: string[];
	manifest?: object[];
	files?: (Record<string, unknown> & { catalogKey: string })[];
} = {}) {
	const exercises = join(dir, "exercises");
	mkdirSync(exercises, { recursive: true });
	for (const file of files) {
		writeFileSync(
			join(exercises, `${file.catalogKey}.json`),
			JSON.stringify(file),
		);
	}
	writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest));
	const approvalFiles = approvals.map((approval, index) => {
		writeFileSync(join(dir, `approval-${index}.md`), approval);
		return `approval-${index}.md`;
	});
	const { status, stdout, stderr } = spawnSync(
		"bun",
		[
			"--no-install",
			"check.ts",
			"--manifest",
			"manifest.json",
			"--exercises",
			"exercises",
			...approvalFiles,
		],
		{ cwd: dir, encoding: "utf8" },
	);
	return { status, output: `${stdout}${stderr}` };
}

describe("check-catalog-approval", () => {
	it("passes files that match the approval and the manifest", () => {
		expect(check()).toEqual({
			status: 0,
			output:
				"2 exercise files match the approval tables (2 rows) and the manifest.\n",
		});
	});

	it.each([
		[
			"a changed level",
			{ level: "expert" },
			'level: approved "beginner", actual "expert"',
		],
		[
			"reordered muscles",
			{ secondaryMuscles: ["shoulders", "triceps"] },
			'secondaryMuscles: approved ["triceps","shoulders"], actual ["shoulders","triceps"]',
		],
		[
			"an alias that differs from the manifest",
			{ aliases: [{ alias: "Pretend Press", importDefault: false }] },
			'aliases: approved [{"alias":"Pretend Press","importDefault":true}], actual [{"alias":"Pretend Press","importDefault":false}]',
		],
		[
			"a name that differs from the manifest",
			{ name: "Invented Press" },
			'name: approved "Made-Up Press", actual "Invented Press"',
		],
	])("reports %s", (_, change, difference) => {
		expect(check({ files: [{ ...press, ...change }, stretch] })).toEqual({
			status: 1,
			output: `Made-Up Press: ${difference}\nDifferences: 1\n`,
		});
	});

	it("reads an empty cell as no value", () => {
		expect(
			check({
				files: [press, { ...stretch, secondaryMuscles: ["hamstrings"] }],
			}).output,
		).toContain(
			'Made-Up Stretch: secondaryMuscles: approved [], actual ["hamstrings"]',
		);
	});

	it("reports an approved exercise with no file", () => {
		expect(check({ files: [press] })).toEqual({
			status: 1,
			output:
				"Made-Up Stretch: approved, but there is no file made-up-stretch.json\nDifferences: 1\n",
		});
	});

	it("reports a file with no approval row", () => {
		expect(check({ approvals: [approvalOf(PRESS_ROW)] })).toEqual({
			status: 1,
			output:
				"Made-Up Stretch: made-up-stretch.json has no approval row\nDifferences: 1\n",
		});
	});

	it("reports exercises the manifest does not hold", () => {
		expect(check({ manifest: [manifestEntry(press)] }).output).toBe(
			"Made-Up Stretch: approved, but not in the manifest\nMade-Up Stretch: made-up-stretch.json has no approval row\nMade-Up Stretch: made-up-stretch.json is not in the manifest\nDifferences: 3\n",
		);
	});

	it("reads the rows of several approval files", () => {
		expect(
			check({ approvals: [approvalOf(PRESS_ROW), approvalOf(STRETCH_ROW)] })
				.status,
		).toBe(0);
	});

	it("lets a later approval correct an earlier row", () => {
		const correction = approvalOf(PRESS_ROW.replace("beginner", "expert"));

		expect(
			check({ approvals: [approvalOf(PRESS_ROW, STRETCH_ROW), correction] })
				.output,
		).toBe(
			'Made-Up Press: level: approved "expert", actual "beginner"\nDifferences: 1\n',
		);
	});

	it("fails on a table with two rows for one exercise", () => {
		expect(
			check({ approvals: [approvalOf(PRESS_ROW, STRETCH_ROW, PRESS_ROW)] }),
		).toEqual({
			status: 1,
			output: `approval-0.md:7: second row for Made-Up Press: ${PRESS_ROW}\n`,
		});
	});

	describe("load type", () => {
		it("expects bodyweight of a full bodyweight candidate", () => {
			const manifest = [
				manifestEntry(press, "full"),
				manifestEntry(stretch, "partial"),
			];

			expect(check({ manifest }).output).toBe(
				'Made-Up Press: loadType: approved "bodyweight", actual "external"\nDifferences: 1\n',
			);
			expect(
				check({
					manifest,
					files: [{ ...press, loadType: "bodyweight" }, stretch],
				}).status,
			).toBe(0);
		});

		it("keeps the named exceptions external", () => {
			const climb = {
				...press,
				catalogKey: "rope-climb",
				name: "Rope Climb",
			};

			expect(
				check({
					approvals: [
						approvalOf(PRESS_ROW.replace("Made-Up Press", "Rope Climb")),
					],
					manifest: [manifestEntry(climb, "full")],
					files: [climb],
				}).status,
			).toBe(0);
		});
	});

	it.each([
		["a missing cell", "| Made-Up Press | beginner | chest | – | push |"],
		["an unknown level", PRESS_ROW.replace("beginner", "novice")],
		["an unknown force", PRESS_ROW.replace("push", "shove")],
		["a blank cell", PRESS_ROW.replace("push", "")],
		["a muscle that is not a key", PRESS_ROW.replace("chest", "Chest")],
		["text straight after the table", "That is all."],
	])("fails on %s instead of skipping the row", (_, row) => {
		expect(check({ approvals: [approvalOf(STRETCH_ROW, row)] })).toEqual({
			status: 1,
			output: `approval-0.md:6: unreadable table row: ${row}\n`,
		});
	});

	it.each([
		["rows cut off from their header", STRETCH_ROW],
		[
			"a table with a header that is slightly wrong",
			`${HEADER.replace("Mechanic", "Mechanics")}\n${STRETCH_ROW}`,
		],
		[
			"a table with a bold header",
			`${HEADER.replace(/[A-Z]\w+/g, "**$&**")}\n${STRETCH_ROW}`,
		],
		["a table with no rows", HEADER],
		["a table without outer pipes", HEADER.replace(/^\| | \|$/gm, "")],
		["a row without outer pipes", STRETCH_ROW.slice(2, -2)],
		["a quoted row", `> ${STRETCH_ROW}`],
	])("fails on %s", (_, addition) => {
		const { status, output } = check({
			approvals: [`${approvalOf(PRESS_ROW, STRETCH_ROW)}\n${addition}\n`],
		});

		expect(status).toBe(1);
		// The addition starts on the tenth line.
		expect(output).toContain("approval-0.md:10: ");
	});

	it("passes over tables about something else", () => {
		const other =
			"| Exercise | Reference |\n| --- | --- |\n| Made-Up Press | None |";

		expect(
			check({
				approvals: [`${approvalOf(PRESS_ROW, STRETCH_ROW)}\n${other}\n`],
			}).status,
		).toBe(0);
	});

	it("fails on an approval file with no table rows", () => {
		expect(
			check({
				approvals: [approvalOf(PRESS_ROW, STRETCH_ROW), "Approved.\n"],
			}),
		).toEqual({
			status: 1,
			output: "approval-1.md: no approval table rows\n",
		});
	});

	it("expects a dropped manifest alias to be gone", () => {
		const swing = {
			...press,
			catalogKey: "kettlebell-swing",
			name: "Kettlebell Swing",
		};
		const manifest = [
			manifestEntry({
				...swing,
				aliases: [
					...swing.aliases,
					{ alias: "American Kettlebell Swing", importDefault: true },
				],
			}),
		];
		const approvals = [
			approvalOf(PRESS_ROW.replace("Made-Up Press", "Kettlebell Swing")),
		];
		expect(check({ approvals, manifest, files: [swing] }).status).toBe(0);
	});

	it("exits 2 when it is not given an approval file", () => {
		const { status, output } = check({ approvals: [] });

		expect(status).toBe(2);
		expect(output).toContain("Usage:");
	});

	it("exits 2 and names a file it can't parse", () => {
		mkdirSync(join(dir, "exercises"));
		writeFileSync(join(dir, "exercises", "broken.json"), "{");

		const { status, output } = check();

		expect(status).toBe(2);
		expect(output).toContain("broken.json: ");
	});
});
