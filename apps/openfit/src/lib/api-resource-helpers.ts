import { eq } from "drizzle-orm";
import { db } from "@/db";
import { schema } from "@/db/schema";
import { ExpectedFailure, type FailureReason } from "@/lib/expected-failure";

const WORKOUT_FAILURE_STATUS: Record<FailureReason, number> = {
	notFound: 404,
	notOwner: 403,
	invalid: 400,
	noUnits: 500,
};

/**
 * The response for an error caught in a workout or routine route: a thrown
 * response as-is, the matching status for an `ExpectedFailure`, or a 500 with
 * `fallbackMessage`.
 */
export function workoutErrorResponse(
	error: unknown,
	fallbackMessage: string,
): Response {
	if (error instanceof Response) {
		return error;
	}
	if (error instanceof ExpectedFailure) {
		return Response.json(
			{ error: error.message },
			{ status: WORKOUT_FAILURE_STATUS[error.reason] },
		);
	}
	return Response.json({ error: fallbackMessage }, { status: 500 });
}

export async function loadGymWithEquipment(id: string) {
	return db.query.gyms.findFirst({
		where: eq(schema.gyms.id, id),
		with: {
			equipment: true,
		},
	});
}

export async function requireOwnedGym(userId: string, id: string) {
	const gym = await loadGymWithEquipment(id);
	if (!gym) {
		return { status: 404 as const, error: "Gym not found" };
	}
	if (gym.userId !== userId) {
		return { status: 403 as const, error: "Unauthorized" };
	}
	return { status: 200 as const, gym };
}
