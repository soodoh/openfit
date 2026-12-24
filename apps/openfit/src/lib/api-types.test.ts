import { describe, expectTypeOf, it } from "vitest";
import type { RoutineDay } from "@/lib/contracts/routine-day";
import type {
	CursorPage,
	MutationIdResult,
	MutationSuccessResult,
	RoutineDto,
	RoutineQueryDto,
	RoutineQueryResult,
} from "./api-types";

describe("api-types", () => {
	it("separates cursor pagination from admin pagination", () => {
		expectTypeOf<CursorPage<RoutineDto>>().toMatchTypeOf<{
			page: RoutineDto[];
			isDone: boolean;
			continueCursor: string | null;
		}>();
	});

	it("keeps mutation results explicit", () => {
		expectTypeOf<MutationIdResult>().toEqualTypeOf<{ id: string }>();
		expectTypeOf<MutationSuccessResult>().toEqualTypeOf<{ success: true }>();
	});

	it("models routines as API DTOs instead of DB records", () => {
		expectTypeOf<RoutineDto["createdAt"]>().toEqualTypeOf<string>();
		expectTypeOf<RoutineDto["description"]>().toEqualTypeOf<string | null>();
		expectTypeOf<RoutineDto["routineDays"]>().toEqualTypeOf<
			Omit<RoutineDay, "routine">[]
		>();
		expectTypeOf<RoutineQueryDto["createdAt"]>().toEqualTypeOf<string>();
		expectTypeOf<
			RoutineQueryDto["routineDays"][number]["updatedAt"]
		>().toEqualTypeOf<string>();
		expectTypeOf<RoutineQueryResult["createdAt"]>().toEqualTypeOf<Date>();
		expectTypeOf<
			RoutineQueryResult["routineDays"][number]["updatedAt"]
		>().toEqualTypeOf<Date>();
	});
});
