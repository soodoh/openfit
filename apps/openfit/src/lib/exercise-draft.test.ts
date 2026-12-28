import { describe, expect, it } from "vitest";
import { createAdminExercise, createExerciseDetail } from "@/test/fixtures";
import { createExerciseDraft, type ExerciseDraft } from "./exercise-draft";

const benchPress = createExerciseDetail({
	name: "Bench Press",
	equipmentId: "barbell",
	categoryId: "strength",
	level: "intermediate",
	force: "push",
	mechanic: "compound",
	loadType: "assisted",
	primaryMuscleIds: ["chest"],
	secondaryMuscleIds: ["triceps", "shoulders"],
	instructions: ["Set up", "Press"],
});

const texts = (draft: ExerciseDraft) => draft.steps.map(({ text }) => text);

describe("createExerciseDraft", () => {
	it("starts a new exercise with defaults and nothing to save", () => {
		const draft = createExerciseDraft();

		expect(draft).toMatchObject({
			name: "",
			categoryId: "",
			level: "beginner",
			equipmentId: "",
			force: "",
			mechanic: "",
			loadType: "external",
			muscleIds: { primary: [], secondary: [] },
			dirty: false,
			missing: ["name", "category", "primary"],
		});
		expect(draft.request).toBeUndefined();
	});

	it("starts from an existing exercise without being dirty", () => {
		const draft = createExerciseDraft(benchPress);

		expect(draft).toMatchObject({
			name: "Bench Press",
			categoryId: "strength",
			level: "intermediate",
			equipmentId: "barbell",
			force: "push",
			mechanic: "compound",
			loadType: "assisted",
			muscleIds: { primary: ["chest"], secondary: ["triceps", "shoulders"] },
			dirty: false,
			missing: [],
		});
	});

	it("reads an exercise's unset equipment, force and mechanic as empty choices", () => {
		const draft = createExerciseDraft(
			createAdminExercise({ equipmentId: null, force: null, mechanic: null }),
		);

		expect(draft).toMatchObject({
			equipmentId: "",
			force: "",
			mechanic: "",
			dirty: false,
		});
	});

	it("is dirty while a field differs from the starting exercise", () => {
		const changed = createExerciseDraft(benchPress).set({ force: "pull" });
		expect(changed.force).toBe("pull");
		expect(changed.dirty).toBe(true);

		expect(changed.set({ force: "push" }).dirty).toBe(false);
	});

	it("lists what is missing in form order and has no request until nothing is", () => {
		const unnamed = createExerciseDraft(benchPress).set({ name: " \t " });
		expect(unnamed.missing).toEqual(["name"]);
		expect(unnamed.request).toBeUndefined();

		const uncategorized = unnamed.set({ categoryId: "" });
		expect(uncategorized.missing).toEqual(["name", "category"]);
		expect(uncategorized.request).toBeUndefined();

		const named = uncategorized.set({ name: "Bench Press" });
		expect(named.missing).toEqual(["category"]);
		expect(named.request).toBeUndefined();

		const complete = named.set({ categoryId: "strength" });
		expect(complete.missing).toEqual([]);
		expect(complete.request).toBeDefined();
	});

	it("builds the request with a trimmed name and every other value", () => {
		const draft = createExerciseDraft(benchPress).set({
			name: "  Paused Bench Press ",
		});

		expect(draft.request).toEqual({
			name: "Paused Bench Press",
			categoryId: "strength",
			level: "intermediate",
			equipmentId: "barbell",
			force: "push",
			mechanic: "compound",
			loadType: "assisted",
			primaryMuscleIds: ["chest"],
			secondaryMuscleIds: ["triceps", "shoulders"],
			instructions: ["Set up", "Press"],
		});
	});

	it.each(["equipmentId", "force", "mechanic"] as const)(
		"requests null for an empty %s",
		(field) => {
			const draft = createExerciseDraft(benchPress).set({ [field]: "" });

			expect(draft.request).toHaveProperty(field, null);
		},
	);

	it("moves a muscle to the role it is turned on in, in both directions", () => {
		const asPrimary = createExerciseDraft(benchPress).toggleMuscle(
			"primary",
			"triceps",
		);
		expect(asPrimary.muscleIds).toEqual({
			primary: ["chest", "triceps"],
			secondary: ["shoulders"],
		});
		expect(asPrimary.dirty).toBe(true);

		expect(asPrimary.toggleMuscle("secondary", "chest").muscleIds).toEqual({
			primary: ["triceps"],
			secondary: ["shoulders", "chest"],
		});
	});

	it("is dirty while a muscle differs from the starting exercise", () => {
		const removed = createExerciseDraft(benchPress).toggleMuscle(
			"primary",
			"chest",
		);
		expect(removed.muscleIds.primary).toEqual([]);
		expect(removed.missing).toEqual(["primary"]);
		expect(removed.request).toBeUndefined();
		expect(removed.dirty).toBe(true);

		expect(removed.toggleMuscle("primary", "chest").dirty).toBe(false);
	});

	it("keeps a muscle that an exercise lists in both roles until one is turned off", () => {
		// As the built-in "Barbell Step Ups" does.
		const draft = createExerciseDraft(
			createAdminExercise({
				primaryMuscleIds: ["quadriceps"],
				secondaryMuscleIds: ["calves", "quadriceps"],
			}),
		);
		expect(draft.muscleIds).toEqual({
			primary: ["quadriceps"],
			secondary: ["calves", "quadriceps"],
		});
		expect(draft.dirty).toBe(false);

		expect(draft.toggleMuscle("primary", "quadriceps").muscleIds).toEqual({
			primary: [],
			secondary: ["calves", "quadriceps"],
		});
		expect(draft.toggleMuscle("secondary", "quadriceps").muscleIds).toEqual({
			primary: ["quadriceps"],
			secondary: ["calves"],
		});
	});

	it.each([
		["a new exercise", undefined],
		["an exercise without instructions", createExerciseDetail()],
	])("starts %s with one blank step it cannot remove", (_, exercise) => {
		const draft = createExerciseDraft(exercise);
		expect(texts(draft)).toEqual([""]);
		expect(draft.dirty).toBe(false);

		const kept = draft.removeStep(draft.steps[0].id);
		expect(kept.steps).toEqual(draft.steps);
		expect(kept.dirty).toBe(false);
	});

	it("is dirty while a step's text differs from the starting exercise", () => {
		const draft = createExerciseDraft(benchPress);
		const [, press] = draft.steps;

		const edited = draft.setStep(press.id, "Press up");
		expect(texts(edited)).toEqual(["Set up", "Press up"]);
		expect(edited.dirty).toBe(true);

		expect(edited.setStep(press.id, "Press").dirty).toBe(false);
	});

	it("counts an added blank step as a change until it is removed", () => {
		const added = createExerciseDraft(benchPress).addStep();
		expect(texts(added)).toEqual(["Set up", "Press", ""]);
		expect(added.dirty).toBe(true);

		expect(added.removeStep(added.steps[2].id).dirty).toBe(false);
	});

	it("keeps step ids stable across edits and never reuses a removed one", () => {
		const draft = createExerciseDraft(benchPress);
		const [setUp, press] = draft.steps;

		const removed = draft.removeStep(setUp.id);
		expect(removed.steps).toEqual([press]);

		const added = draft.removeStep(press.id).addStep();
		expect(added.steps[0]).toEqual(setUp);
		expect([setUp.id, press.id]).not.toContain(added.steps[1].id);
	});

	it("compares step texts, not ids, with the starting exercise", () => {
		const draft = createExerciseDraft(benchPress);
		const replaced = draft.removeStep(draft.steps[1].id).addStep();

		expect(replaced.setStep(replaced.steps[1].id, "Press").dirty).toBe(false);
	});

	it("trims requested instructions and drops blank ones", () => {
		const draft = createExerciseDraft(benchPress).addStep().addStep();
		const [setUp, , blank, last] = draft.steps;

		expect(
			draft
				.setStep(setUp.id, "  Set up ")
				.setStep(blank.id, "  \n")
				.setStep(last.id, "Rack the bar\n").request?.instructions,
		).toEqual(["Set up", "Press", "Rack the bar"]);
	});

	describe("the unassisted version", () => {
		const pullUp = { id: "pullup", name: "Pull-up", archived: false };
		const dip = { id: "dip", name: "Dip", archived: false };
		const linked = createExerciseDetail({
			name: "Band Pull-up",
			loadType: "assisted",
			primaryMuscleIds: ["back"],
			unassistedVersion: pullUp,
		});

		it("is requested only once it differs from the stored one", () => {
			const draft = createExerciseDraft(linked);
			expect(draft).toMatchObject({ unassistedVersion: pullUp, dirty: false });
			expect(draft.request).not.toHaveProperty("unassistedVersionId");

			const changed = draft.set({ unassistedVersion: dip });
			expect(changed.dirty).toBe(true);
			expect(changed.request).toHaveProperty("unassistedVersionId", "dip");

			const cleared = changed.set({ unassistedVersion: null });
			expect(cleared.dirty).toBe(true);
			expect(cleared.request).toHaveProperty("unassistedVersionId", null);

			const restored = cleared.set({ unassistedVersion: pullUp });
			expect(restored.dirty).toBe(false);
			expect(restored.request).not.toHaveProperty("unassistedVersionId");
		});

		it("keeps the stored one when the exercise stops being assisted", () => {
			const draft = createExerciseDraft(linked).set({
				unassistedVersion: dip,
				loadType: "external",
			});

			expect(draft.request).toMatchObject({ loadType: "external" });
			expect(draft.request).not.toHaveProperty("unassistedVersionId");
		});

		it("shows a stored one again when the exercise is made assisted again", () => {
			const draft = createExerciseDraft(
				createExerciseDetail({
					loadType: "external",
					primaryMuscleIds: ["back"],
					storedUnassistedVersion: pullUp,
				}),
			).set({ loadType: "assisted" });

			expect(draft.unassistedVersion).toEqual(pullUp);
			expect(draft.request).not.toHaveProperty("unassistedVersionId");
		});

		it("is no unsaved change while the exercise isn't assisted", () => {
			const draft = createExerciseDraft()
				.set({ loadType: "assisted", unassistedVersion: dip })
				.set({ loadType: "external" });

			expect(draft.dirty).toBe(false);
		});
	});

	describe("changes", () => {
		it("lists nothing for an untouched exercise", () => {
			expect(createExerciseDraft(benchPress).changes).toEqual({});
		});

		it("lists only the fields that differ from the starting exercise", () => {
			const draft = createExerciseDraft(benchPress).set({
				name: "Paused Bench Press",
			});

			expect(draft.changes).toEqual({ name: "Paused Bench Press" });
			expect(draft.set({ name: "Bench Press" }).changes).toEqual({});
		});

		it.each(["equipmentId", "force", "mechanic"] as const)(
			"lists a cleared %s as null",
			(field) => {
				const draft = createExerciseDraft(benchPress).set({ [field]: "" });

				expect(draft.changes).toEqual({ [field]: null });
			},
		);

		it("lists a cleared unassisted version as null", () => {
			const draft = createExerciseDraft(
				createExerciseDetail({
					loadType: "assisted",
					primaryMuscleIds: ["back"],
					unassistedVersion: { id: "pullup", name: "Pull-up" },
				}),
			).set({ unassistedVersion: null });

			expect(draft.changes).toEqual({ unassistedVersionId: null });
		});

		it("compares each muscle role as a set", () => {
			const reordered = createExerciseDraft(benchPress)
				.toggleMuscle("secondary", "triceps")
				.toggleMuscle("secondary", "triceps");
			expect(reordered.muscleIds.secondary).toEqual(["shoulders", "triceps"]);
			expect(reordered.changes).toEqual({});

			expect(reordered.toggleMuscle("primary", "back").changes).toEqual({
				primaryMuscleIds: ["chest", "back"],
			});
			expect(reordered.toggleMuscle("secondary", "triceps").changes).toEqual({
				secondaryMuscleIds: ["shoulders"],
			});
		});

		it("lists instructions only when their saved text differs", () => {
			const padded = createExerciseDraft(benchPress).addStep();
			expect(padded.setStep(padded.steps[0].id, " Set up ").changes).toEqual(
				{},
			);

			expect(padded.setStep(padded.steps[2].id, "Rack").changes).toEqual({
				instructions: ["Set up", "Press", "Rack"],
			});
		});

		it("lists a cleared name while the draft cannot be requested", () => {
			const draft = createExerciseDraft(benchPress).set({ name: " " });

			expect(draft.request).toBeUndefined();
			expect(draft.changes).toEqual({ name: "" });
		});
	});

	it("leaves the earlier draft unchanged by every edit", () => {
		const draft = createExerciseDraft(benchPress);
		const [firstStep] = draft.steps;

		draft.set({ name: "Changed", loadType: "external" });
		draft.toggleMuscle("primary", "triceps");
		draft.toggleMuscle("secondary", "shoulders");
		draft.setStep(firstStep.id, "Changed");
		draft.addStep();
		draft.removeStep(firstStep.id);

		expect(draft).toMatchObject({
			name: "Bench Press",
			loadType: "assisted",
			muscleIds: { primary: ["chest"], secondary: ["triceps", "shoulders"] },
			dirty: false,
		});
		expect(texts(draft)).toEqual(["Set up", "Press"]);
	});
});
