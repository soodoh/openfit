/**
 * The force, level, mechanic and load type an exercise can have. The request
 * schemas and client types derive from these. Imports nothing, so browser code
 * can load it.
 */

export const ExerciseForceEnum = {
	push: "push",
	pull: "pull",
	static: "static",
} as const;
export type ExerciseForce =
	(typeof ExerciseForceEnum)[keyof typeof ExerciseForceEnum];

export const ExerciseLevelEnum = {
	beginner: "beginner",
	intermediate: "intermediate",
	expert: "expert",
} as const;
export type ExerciseLevel =
	(typeof ExerciseLevelEnum)[keyof typeof ExerciseLevelEnum];

export const ExerciseMechanicEnum = {
	compound: "compound",
	isolation: "isolation",
} as const;
export type ExerciseMechanic =
	(typeof ExerciseMechanicEnum)[keyof typeof ExerciseMechanicEnum];

/** What the weight logged for an exercise means. */
export const ExerciseLoadTypeEnum = {
	/** Load being lifted, so more is better. */
	external: "external",
	/** Assistance that makes the movement easier, so less is better. */
	assisted: "assisted",
	/** Load added to the user's body, which is lifted whole; 0 for a plain set. */
	bodyweight: "bodyweight",
} as const;
export type ExerciseLoadType =
	(typeof ExerciseLoadTypeEnum)[keyof typeof ExerciseLoadTypeEnum];
