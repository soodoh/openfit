import { describe, expect, it } from "vitest";
import { buildPrompt, type Pose } from "./prompt";

const POSE: Pose = {
	catalogKey: "cable-curl",
	name: "Cable Curl",
	illustrationPriority: 1,
	camera: "side view",
	equipment: "one cable column",
	start: "both arms straight down",
	end: "both elbows bent",
	note: "Exactly one handle.",
};

describe("buildPrompt", () => {
	it("draws the start pose from the style reference", () => {
		const prompt = buildPrompt(POSE, 1);

		expect(prompt).toContain("STYLE REFERENCE only");
		expect(prompt).toContain(
			"CABLE CURL, side view. POSE: both arms straight down.",
		);
		expect(prompt).toContain("Exactly one handle.");
		expect(prompt).not.toContain("both elbows bent");
	});

	it("edits the start image into the end pose, with the correction last", () => {
		const prompt = buildPrompt(POSE, 2, "the arms were too short.");

		expect(prompt).toContain("NEW POSE: both elbows bent.");
		expect(prompt).toMatch(
			/last attempt got this wrong: the arms were too short\.$/,
		);
	});

	it("mentions cables and ropes only where there is a cable, or they get drawn", () => {
		expect(buildPrompt(POSE, 1)).toContain("Cables and ropes");
		expect(buildPrompt({ ...POSE, equipment: "one barbell" }, 1)).not.toContain(
			"Cables and ropes",
		);
	});

	it("rejects an end image for an exercise with one pose", () => {
		expect(() => buildPrompt({ ...POSE, end: null }, 2)).toThrow("no end pose");
	});
});
