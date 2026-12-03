import { createFileRoute } from "@tanstack/react-router";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { schema } from "@/db/schema";
import { type AuthSession, requireAuth } from "@/lib/auth-middleware";
import { parseSearchParams } from "@/lib/request-helpers";
import { todayWorkoutsQuerySchema } from "@/lib/request-schemas";
import type { TodayWorkout } from "@/lib/types";

// GET /api/dashboard/today-workouts - Get scheduled routine days for a weekday
export const Route = createFileRoute("/api/dashboard/today-workouts")({
	server: {
		handlers: {
			GET: async ({ request }: { request: Request }) => {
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
					const { searchParams } = new URL(request.url);
					const { weekday } = parseSearchParams(
						searchParams,
						todayWorkoutsQuerySchema,
					);
					const targetWeekday = weekday ?? new Date().getDay();

					const matches = await db
						.select({
							routineDayId: schema.routineDayWeekdays.routineDayId,
						})
						.from(schema.routineDayWeekdays)
						.innerJoin(
							schema.routineDays,
							eq(schema.routineDayWeekdays.routineDayId, schema.routineDays.id),
						)
						.where(
							and(
								eq(schema.routineDays.userId, session.user.id),
								eq(schema.routineDayWeekdays.weekday, targetWeekday),
							),
						);

					const matchingDayIds = [
						...new Set(matches.map((match) => match.routineDayId)),
					];
					if (matchingDayIds.length === 0) {
						return Response.json([] satisfies TodayWorkout[]);
					}

					const days = await db.query.routineDays.findMany({
						where: and(
							eq(schema.routineDays.userId, session.user.id),
							inArray(schema.routineDays.id, matchingDayIds),
						),
						orderBy: [asc(schema.routineDays.createdAt)],
						with: {
							routine: true,
							weekdays: true,
							setGroups: {
								with: {
									sets: true,
								},
							},
						},
					});

					const result: TodayWorkout[] = days.map((day) => {
						const exerciseIds = new Set<string>();
						let setCount = 0;
						for (const setGroup of day.setGroups) {
							for (const set of setGroup.sets) {
								exerciseIds.add(set.exerciseId);
								setCount += 1;
							}
						}
						return {
							id: day.id,
							routineId: day.routineId,
							routineName: day.routine?.name ?? "",
							description: day.description,
							weekdays: day.weekdays
								.map((w) => w.weekday)
								.sort((a, b) => a - b),
							exerciseCount: exerciseIds.size,
							setCount,
						};
					});

					return Response.json(result);
				} catch (error) {
					if (error instanceof Response) {
						return error;
					}
					return Response.json(
						{ error: "Failed to fetch today's scheduled workouts" },
						{ status: 500 },
					);
				}
			},
		},
	},
});

export default Route;
