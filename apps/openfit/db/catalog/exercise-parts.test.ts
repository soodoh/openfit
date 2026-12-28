import { describe, expect, it } from "vitest";
import {
	compareParts,
	type ExercisePart,
	type ExerciseParts,
} from "./exercise-parts";

const base: ExerciseParts = {
	name: "Row",
	equipment: "barbell",
	level: "beginner",
	instructions: ["Pull.", "Lower."],
	muscles: { primary: ["lats"], secondary: ["biceps"] },
	classification: { category: "strength", force: "pull", mechanic: "compound" },
	load: { loadType: "assisted", unassistedVersion: "pull-up" },
};

/** For each value that a part has: what an administrator and the catalog make of it. */
const changes: [string, Partial<ExerciseParts>, Partial<ExerciseParts>][] = [
	["name", { name: "My Row" }, { name: "Barbell Row" }],
	["equipment", { equipment: null }, { equipment: "cable" }],
	["level", { level: "expert" }, { level: "intermediate" }],
	[
		"instructions, by their order",
		{ instructions: ["Lower.", "Pull."] },
		{ instructions: [] },
	],
	[
		"primary muscles",
		{ muscles: { primary: ["lats", "traps"], secondary: ["biceps"] } },
		{ muscles: { primary: ["traps"], secondary: ["biceps"] } },
	],
	[
		"secondary muscles",
		{ muscles: { primary: ["lats"], secondary: [] } },
		{ muscles: { primary: ["lats"], secondary: ["traps"] } },
	],
	[
		"category",
		{ classification: { ...base.classification, category: "own" } },
		{ classification: { ...base.classification, category: "strongman" } },
	],
	[
		"force",
		{ classification: { ...base.classification, force: null } },
		{ classification: { ...base.classification, force: "static" } },
	],
	[
		"mechanic",
		{ classification: { ...base.classification, mechanic: null } },
		{ classification: { ...base.classification, mechanic: "isolation" } },
	],
	[
		"load type",
		{ load: { ...base.load, loadType: "external" } },
		{ load: { loadType: "bodyweight", unassistedVersion: null } },
	],
	[
		"unassisted link",
		{ load: { ...base.load, unassistedVersion: null } },
		{ load: { ...base.load, unassistedVersion: "chin-up" } },
	],
];

describe.each(changes)("the %s", (_, edit, update) => {
	const part = Object.keys(update)[0] as ExercisePart;
	const edited = { ...base, ...edit };
	const updated = { ...base, ...update };

	it("follows the catalog when it wasn't edited", () => {
		expect(compareParts(base, base, updated)).toEqual({
			outdated: update,
			synced: updated,
		});
	});

	it("stays as edited while the catalog doesn't change it", () => {
		expect(compareParts(edited, base, base)).toEqual({
			outdated: {},
			synced: base,
		});
	});

	it("stays as edited, with its old synced value, when the catalog changes it", () => {
		expect(compareParts(edited, base, updated)).toEqual({
			outdated: {},
			synced: base,
		});
	});

	it("is no longer an edit when the catalog changes it to the same", () => {
		expect(compareParts(updated, base, updated)).toEqual({
			outdated: {},
			synced: updated,
		});
	});

	it("follows the catalog when it was never synced", () => {
		const { [part]: _never, ...others } = base;

		expect(compareParts(edited, others, updated)).toEqual({
			outdated: update,
			synced: updated,
		});
	});

	it("is left alone when the catalog's value can't be used here", () => {
		const { [part]: _unusable, ...others } = base;

		expect(compareParts(edited, base, others)).toEqual({
			outdated: {},
			synced: base,
		});
		expect(compareParts(base, others, others)).toEqual({
			outdated: {},
			synced: others,
		});
	});
});

it("keeps an edit to one part while the others follow the catalog", () => {
	const catalog = { ...base, name: "Barbell Row", instructions: ["Row."] };

	expect(compareParts({ ...base, name: "My Row" }, base, catalog)).toEqual({
		outdated: { instructions: ["Row."] },
		synced: { ...base, instructions: ["Row."] },
	});
});
