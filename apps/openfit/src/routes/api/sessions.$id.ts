import { createFileRoute } from "@tanstack/react-router";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { schema } from "@/db/schema";
import { workoutErrorResponse } from "@/lib/api-resource-helpers";
import { checkSignedIn } from "@/lib/auth-middleware";
import { getSessionWithData } from "@/lib/data-loaders";
import { parseJsonBody } from "@/lib/request-helpers";
import { updateSessionSchema } from "@/lib/request-schemas";
import { deleteSession, updateSession } from "@/lib/workout-plan";
export const Route = createFileRoute("/api/sessions/$id")({
	server: {
		handlers: {
			// GET /api/sessions/[id] - Get single session
			GET: async ({
				request,
				params,
			}: {
				request: Request;
				params: Record<string, string>;
			}) => {
				const { session: authSession, response } = await checkSignedIn(request);
				if (!authSession) {
					return response;
				}
				const { id } = params;
				try {
					const session = await db.query.workoutSessions.findFirst({
						where: eq(schema.workoutSessions.id, id),
					});
					if (!session) {
						return Response.json(
							{ error: "Session not found" },
							{ status: 404 },
						);
					}
					if (session.userId !== authSession.user.id) {
						return Response.json({ error: "Unauthorized" }, { status: 403 });
					}
					const sessionWithData = await getSessionWithData(id);
					return Response.json(sessionWithData);
				} catch (error) {
					if (error instanceof Response) {
						return error;
					}
					return Response.json(
						{ error: "Failed to fetch session" },
						{ status: 500 },
					);
				}
			},
			// PATCH /api/sessions/[id] - Update session
			PATCH: async ({
				request,
				params,
			}: {
				request: Request;
				params: Record<string, string>;
			}) => {
				const { session, response } = await checkSignedIn(request);
				if (!session) {
					return response;
				}
				const { id } = params;
				try {
					const body = await parseJsonBody(request, updateSessionSchema);
					const updated = await updateSession(session.user.id, id, body);
					return Response.json(updated);
				} catch (error) {
					return workoutErrorResponse(error, "Failed to update session");
				}
			},
			// DELETE /api/sessions/[id] - Delete session (cascades)
			DELETE: async ({
				request,
				params,
			}: {
				request: Request;
				params: Record<string, string>;
			}) => {
				const { session, response } = await checkSignedIn(request);
				if (!session) {
					return response;
				}
				const { id } = params;
				try {
					deleteSession(session.user.id, id);
					return Response.json({ success: true });
				} catch (error) {
					return workoutErrorResponse(error, "Failed to delete session");
				}
			},
		},
	},
});
export default Route;
