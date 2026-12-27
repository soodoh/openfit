import { ExpectedFailure, type FailureReason } from "@/lib/expected-failure";

const FAILURE_STATUS: Record<FailureReason, number> = {
	notFound: 404,
	notOwner: 403,
	invalid: 400,
	conflict: 409,
	noUnits: 500,
};

/**
 * The response for an error caught in a workout, routine, gym or profile route: a
 * thrown response as-is, the matching status for an `ExpectedFailure`, or a 500 with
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
			{ status: FAILURE_STATUS[error.reason] },
		);
	}
	return Response.json({ error: fallbackMessage }, { status: 500 });
}
