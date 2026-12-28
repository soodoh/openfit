import { createFileRoute } from "@tanstack/react-router";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { schema } from "@/db/schema";
import { runTransaction } from "@/db/transaction";
import { workoutErrorResponse } from "@/lib/api-resource-helpers";
import {
	type AuthSession,
	getOptionalSession,
	requireAuth,
} from "@/lib/auth-middleware";
import { ExpectedFailure } from "@/lib/expected-failure";
import { parseJsonBody } from "@/lib/request-helpers";
import { updateUserProfileSchema } from "@/lib/request-schemas";
import { fillActiveSessionBodyWeight } from "@/lib/workout-plan";

// GET /api/user-profile - Get current user's profile
// PATCH /api/user-profile - Update current user's profile
/** A profile's unit as it is sent. */
const withoutCatalogKey = { columns: { catalogKey: false } } as const;

export const Route = createFileRoute("/api/user-profile")({
	server: {
		handlers: {
			GET: async ({ request }: { request: Request }) => {
				const session = await getOptionalSession(request);
				if (!session) {
					return Response.json(null);
				}
				const profile = await db.query.userProfiles.findFirst({
					where: eq(schema.userProfiles.userId, session.user.id),
					with: {
						defaultRepetitionUnit: withoutCatalogKey,
						defaultWeightUnit: withoutCatalogKey,
						defaultGym: true,
					},
				});
				if (!profile) {
					return Response.json(null);
				}
				return Response.json(profile);
			},
			PATCH: async ({ request }: { request: Request }) => {
				let session: NonNullable<AuthSession>;
				try {
					session = await requireAuth(request);
				} catch (error) {
					if (error instanceof Response) {
						return error;
					}
					return Response.json({ error: "Unauthorized" }, { status: 401 });
				}
				try {
					const body = await parseJsonBody(request, updateUserProfileSchema);
					const {
						theme,
						defaultRepetitionUnitId,
						defaultWeightUnitId,
						defaultGymId,
						bodyWeight,
						bodyWeightUnit,
					} = body;
					const userId = session.user.id;
					const profileId = runTransaction((tx) => {
						const profile = tx.query.userProfiles
							.findFirst({ where: eq(schema.userProfiles.userId, userId) })
							.sync();
						if (!profile) {
							throw new ExpectedFailure("notFound", "Profile not found");
						}
						if (defaultGymId !== undefined && defaultGymId !== null) {
							const defaultGym = tx.query.gyms
								.findFirst({
									where: and(
										eq(schema.gyms.id, defaultGymId),
										eq(schema.gyms.userId, userId),
									),
								})
								.sync();
							if (!defaultGym) {
								throw new ExpectedFailure("invalid", "Default gym not found");
							}
						}
						tx.update(schema.userProfiles)
							.set({
								...(theme !== undefined && { theme }),
								...(defaultRepetitionUnitId !== undefined && {
									defaultRepetitionUnitId,
								}),
								...(defaultWeightUnitId !== undefined && {
									defaultWeightUnitId,
								}),
								...(defaultGymId !== undefined && { defaultGymId }),
								...(bodyWeight !== undefined && { bodyWeight }),
								...(bodyWeightUnit !== undefined && { bodyWeightUnit }),
								updatedAt: new Date(),
							})
							.where(eq(schema.userProfiles.id, profile.id))
							.run();
						// Only a new body weight: a request can repeat the saved one.
						if (
							bodyWeight &&
							bodyWeightUnit &&
							(bodyWeight !== profile.bodyWeight ||
								bodyWeightUnit !== profile.bodyWeightUnit)
						) {
							fillActiveSessionBodyWeight(tx, userId, {
								bodyWeight,
								bodyWeightUnit,
							});
						}
						return profile.id;
					});
					const updated = await db.query.userProfiles.findFirst({
						where: eq(schema.userProfiles.id, profileId),
						with: {
							defaultRepetitionUnit: withoutCatalogKey,
							defaultWeightUnit: withoutCatalogKey,
							defaultGym: true,
						},
					});
					return Response.json(updated);
				} catch (error) {
					return workoutErrorResponse(error, "Failed to update profile");
				}
			},
		},
	},
});

export default Route;
