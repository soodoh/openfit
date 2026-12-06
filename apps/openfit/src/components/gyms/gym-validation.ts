export const GYM_FIELD_ERRORS = {
	"name-required": "Gym name is required",
	"equipment-required": "Select at least one piece of equipment",
} as const;

type GymFieldError = keyof typeof GYM_FIELD_ERRORS;
export type GymFormError =
	| { kind: GymFieldError }
	| { kind: "save"; message: string };

export function validateGymDraft(
	name: string,
	equipmentIds: readonly string[],
): GymFormError | undefined {
	if (!name.trim()) return { kind: "name-required" };
	if (equipmentIds.length === 0) return { kind: "equipment-required" };
}
