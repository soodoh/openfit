import { describe, expect, it } from "vitest";
import { type Locator, page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import type {
	ExerciseHistoryResponse,
	ExerciseHistorySessionDto,
	ExercisePersonalBestRecord,
	ExercisePersonalBests,
} from "@/lib/types";
import { ExerciseHistoryTab } from "./ExerciseHistoryTab";
import "@/styles/globals.css";

function session(
	sessionId: string,
	date: string,
	bestE1rm: number,
	weight = 185,
): ExerciseHistorySessionDto {
	return {
		sessionId,
		sessionName: `Workout ${sessionId}`,
		date: `${date}T12:00:00.000Z`,
		bestWeight: weight,
		bestE1rm,
		totalVolume: weight * 5,
		holdsE1rmRecord: false,
		sets: [
			{
				id: `set-${sessionId}`,
				type: "NORMAL",
				reps: bestE1rm > 0 ? 5 : 0,
				weight,
				weightUnit: "lbs",
				repetitionUnit: "Reps",
				completed: true,
			},
		],
	};
}

const record = (
	value: number,
	date: string,
	sessionId: string,
): ExercisePersonalBestRecord => ({
	value,
	unit: "lbs",
	date: `${date}T12:00:00.000Z`,
	sessionId,
});

/** A history response; like the API, it flags the session holding `bestE1rm`. */
function history(
	returnedSessions: ExerciseHistorySessionDto[],
	bestE1rm: ExercisePersonalBestRecord | null,
): ExerciseHistoryResponse {
	const sessions = returnedSessions.map((session) => ({
		...session,
		holdsE1rmRecord: session.sessionId === bestE1rm?.sessionId,
	}));
	return {
		exerciseId: "bench",
		personalBests: {
			loadType: "external",
			maxWeight: {
				value: 205,
				unit: "lbs",
				date: sessions[0]?.date ?? "",
				sessionId: sessions[0]?.sessionId ?? "",
			},
			bestE1rm,
			bestSetVolume: null,
			totalSessions: sessions.length,
		},
		sessions,
	};
}

// Newest first, as the history API returns them.
const manySessions = [
	session("g", "2026-04-08", 212.5),
	session("f", "2026-03-27", 221.7),
	session("e", "2026-03-23", 205),
	session("d", "2026-03-12", 0, 0),
	session("c", "2026-03-05", 193),
	session("b", "2026-02-23", 198),
	session("a", "2026-02-17", 184),
];

async function renderHistory(data: ExerciseHistoryResponse | undefined) {
	return render(
		<ExerciseHistoryTab history={data} isLoading={false} isError={false} />,
	);
}

function estimateRows(table: Element) {
	return [...table.querySelectorAll("tbody tr")].map((row) =>
		[...row.querySelectorAll("th, td")].map((cell) => cell.textContent),
	);
}

/** The wording of every set listed, newest session first. */
function setWordings(screen: Awaited<ReturnType<typeof renderHistory>>) {
	return [
		...screen
			.getByRole("region", { name: "Recent sessions" })
			.element()
			.querySelectorAll("ul li > span:last-child"),
	].map((wording) => wording.textContent);
}

/** A session of one set of 8 reps. */
function eightReps(sessionId: string, weight: number, weightUnit = "lbs") {
	const logged = session(sessionId, "2026-04-01", 0, weight);
	for (const set of logged.sets) Object.assign(set, { reps: 8, weightUnit });
	return logged;
}

describe("ExerciseHistoryTab for an assisted exercise", () => {
	const assistedHistory = (
		leastAssistance: (ExercisePersonalBestRecord & { reps: number }) | null,
	): ExerciseHistoryResponse => ({
		exerciseId: "pull-up",
		personalBests: { loadType: "assisted", leastAssistance, totalSessions: 2 },
		sessions: [
			session("b", "2026-04-08", 0, 80),
			session("a", "2026-04-01", 0, 40),
		],
	});

	const leastAssistanceLabel = (
		screen: Awaited<ReturnType<typeof renderHistory>>,
	) => screen.getByText("Least Assistance", { exact: true });
	const cardText = (label: Locator) =>
		label.element().closest(".rounded-lg")?.textContent;

	it("shows one Least Assistance card and badges its session, without lifted records or a chart", async () => {
		const screen = await renderHistory(
			assistedHistory({ ...record(40, "2026-04-01", "a"), reps: 8 }),
		);

		await expect.element(leastAssistanceLabel(screen)).toBeVisible();
		expect(cardText(leastAssistanceLabel(screen))).toBe(
			"Least Assistance40 lbs × 8Apr 1, 2026",
		);
		for (const label of ["Max Weight", "Best Set Volume", /1RM/]) {
			await expect.element(screen.getByText(label)).not.toBeInTheDocument();
		}
		await expect
			.element(screen.getByRole("region", { name: "Est. 1RM progression" }))
			.not.toBeInTheDocument();

		const items = screen
			.getByRole("region", { name: "Recent sessions" })
			.getByRole("listitem");
		const badge = "Least Assistance PR";
		await expect
			.element(items.filter({ hasText: "Workout a" }).getByText(badge))
			.toBeVisible();
		await expect.element(screen.getByText("Workout b")).toBeVisible();
		await expect
			.element(items.filter({ hasText: "Workout b" }).getByText(badge))
			.not.toBeInTheDocument();
	});

	it("words sets with and without assistance", async () => {
		const screen = await renderHistory({
			...assistedHistory(null),
			sessions: [eightReps("b", 60), eightReps("a", 0)],
		});

		expect(setWordings(screen)).toEqual(["60 lbs assist × 8", "8 reps"]);
	});

	it("shows an empty card when no set qualifies", async () => {
		const screen = await renderHistory(assistedHistory(null));

		await expect.element(leastAssistanceLabel(screen)).toBeVisible();
		expect(cardText(leastAssistanceLabel(screen))).toBe("Least Assistance—");
		await expect.element(screen.getByText("Workout b")).toBeVisible();
		await expect
			.element(screen.getByText("Least Assistance PR"))
			.not.toBeInTheDocument();
	});
});

describe("ExerciseHistoryTab for a bodyweight exercise", () => {
	type BodyweightBests = Extract<
		ExercisePersonalBests,
		{ loadType: "bodyweight" }
	>;

	const bodyweightHistory = (
		records: Pick<BodyweightBests, "heaviestAddedWeight" | "mostReps">,
	): ExerciseHistoryResponse => ({
		exerciseId: "pull-up",
		personalBests: { loadType: "bodyweight", ...records, totalSessions: 2 },
		sessions: [
			session("b", "2026-04-08", 0, 25),
			session("a", "2026-04-01", 0, 0),
		],
	});
	const mostReps = (
		sessionId: string,
		addedWeight: number,
	): BodyweightBests["mostReps"] => ({
		reps: 12,
		addedWeight,
		unit: "lb",
		date: "2026-04-01T12:00:00.000Z",
		sessionId,
	});
	const heaviest = {
		value: 25,
		reps: 8,
		unit: "lb",
		date: "2026-04-08T12:00:00.000Z",
		sessionId: "b",
	};

	type Screen = Awaited<ReturnType<typeof renderHistory>>;
	const cardText = (screen: Screen, label: string) =>
		screen.getByText(label, { exact: true }).element().closest(".rounded-lg")
			?.textContent;
	/** The record badges of each session listed, by its name. */
	const badges = (screen: Screen) =>
		screen
			.getByRole("region", { name: "Recent sessions" })
			.getByText(/^Workout /)
			.elements()
			.map((name) => [
				name.textContent,
				[...(name.closest("li")?.querySelectorAll("span") ?? [])]
					.map((span) => span.textContent)
					.filter((text, index, all) => {
						return text?.endsWith(" PR") && all.indexOf(text) === index;
					}),
			]);

	it("words weighted, plain and Body Weight unit sets by the weight added", async () => {
		const screen = await renderHistory({
			...bodyweightHistory({ heaviestAddedWeight: null, mostReps: null }),
			sessions: [
				eightReps("c", 25),
				eightReps("b", 0),
				eightReps("a", 1, "Body Weight"),
			],
		});

		expect(setWordings(screen)).toEqual(["+25 lbs × 8", "8 reps", "8 reps"]);
	});

	it("shows both record cards and badges each holder, without other records or a chart", async () => {
		const screen = await renderHistory(
			bodyweightHistory({
				heaviestAddedWeight: heaviest,
				mostReps: mostReps("a", 0),
			}),
		);

		await expect
			.element(screen.getByText("Most Reps", { exact: true }))
			.toBeVisible();
		expect(cardText(screen, "Heaviest Added Weight")).toBe(
			"Heaviest Added Weight25 lb × 8Apr 8, 2026",
		);
		expect(cardText(screen, "Most Reps")).toBe("Most Reps12 repsApr 1, 2026");
		for (const label of ["Max Weight", "Best Set Volume", /1RM/]) {
			await expect.element(screen.getByText(label)).not.toBeInTheDocument();
		}
		await expect
			.element(screen.getByRole("region", { name: "Est. 1RM progression" }))
			.not.toBeInTheDocument();
		expect(badges(screen)).toEqual([
			["Workout b", ["Heaviest Added Weight PR"]],
			["Workout a", ["Most Reps PR"]],
		]);
	});

	it("gives one session both badges, and names the weight added to its most reps", async () => {
		const screen = await renderHistory(
			bodyweightHistory({
				heaviestAddedWeight: heaviest,
				mostReps: mostReps("b", 25),
			}),
		);

		await expect
			.element(screen.getByText("Most Reps", { exact: true }))
			.toBeVisible();
		expect(cardText(screen, "Most Reps")).toBe(
			"Most Reps12 reps (+25 lb)Apr 1, 2026",
		);
		expect(badges(screen)).toEqual([
			["Workout b", ["Heaviest Added Weight PR", "Most Reps PR"]],
			["Workout a", []],
		]);
	});

	it("shows an empty heaviest added weight card when every set was plain", async () => {
		const screen = await renderHistory(
			bodyweightHistory({
				heaviestAddedWeight: null,
				mostReps: mostReps("a", 0),
			}),
		);

		await expect
			.element(screen.getByText("Most Reps", { exact: true }))
			.toBeVisible();
		expect(cardText(screen, "Heaviest Added Weight")).toBe(
			"Heaviest Added Weight—",
		);
		expect(badges(screen)).toEqual([
			["Workout b", []],
			["Workout a", ["Most Reps PR"]],
		]);
	});
});

describe("ExerciseHistoryTab assisted progress", () => {
	const assistedProgress: ExerciseHistoryResponse["assistedProgress"] = {
		unit: "lb",
		exercises: [
			{
				id: "band",
				name: "Band pull-up",
				archived: false,
				loadType: "assisted",
			},
		],
		points: [
			{
				sessionId: "a",
				date: "2026-04-01T12:00:00.000Z",
				exerciseId: "band",
				weight: 60,
				reps: 8,
			},
		],
	};
	const chartOf = (screen: Awaited<ReturnType<typeof renderHistory>>) =>
		screen.getByRole("region", { name: "Assisted to unassisted progress" });

	it("shows the chart between the records and the sessions", async () => {
		const screen = await renderHistory({
			exerciseId: "band",
			personalBests: {
				loadType: "assisted",
				leastAssistance: null,
				totalSessions: 1,
			},
			sessions: [eightReps("a", 60)],
			assistedProgress,
		});

		await expect.element(chartOf(screen)).toBeVisible();
		const top = (locator: Locator) =>
			locator.element().getBoundingClientRect().top;
		expect(top(chartOf(screen))).toBeGreaterThan(
			top(screen.getByText("Least Assistance", { exact: true })),
		);
		expect(top(chartOf(screen))).toBeLessThan(
			top(screen.getByRole("region", { name: "Recent sessions" })),
		);
	});

	it("shows the chart with the empty state of an exercise without sessions", async () => {
		const screen = await renderHistory({
			...history([], null),
			assistedProgress,
		});

		await expect.element(chartOf(screen)).toBeVisible();
		await expect
			.element(screen.getByText("No workout history yet"))
			.toBeVisible();
	});

	it("shows no chart without any points", async () => {
		const screen = await renderHistory(history(manySessions, null));

		await expect.element(screen.getByText("Workout a")).toBeVisible();
		await expect.element(chartOf(screen)).not.toBeInTheDocument();
	});
});

describe("ExerciseHistoryTab estimates", () => {
	it("plots dated estimates spaced by time with a gap for a session without one", async () => {
		const screen = await renderHistory(
			history(manySessions, record(221.7, "2026-03-27", "f")),
		);
		const region = screen.getByRole("region", { name: "Est. 1RM progression" });
		await expect
			.element(region.getByText("Estimated one-rep max · lbs"))
			.toBeVisible();
		await expect
			.element(region.getByText("Latest estimate · Apr 8, 2026"))
			.toBeVisible();
		await expect
			.element(region.getByText("212.5 lbs", { exact: true }))
			.toBeVisible();

		const chart = region.getByRole("img", {
			name: "Estimated 1RM in lbs across 7 sessions from Feb 17, 2026 to Apr 8, 2026. Latest 212.5 lbs on Apr 8, 2026. 1 session without an estimate. Est. 1RM PR 221.7 lbs on Mar 27, 2026.",
		});
		await expect.element(chart).toBeVisible();
		const svg = chart.element();
		expect(svg.querySelectorAll("[data-point]")).toHaveLength(6);
		expect(svg.querySelector('[data-point="d"]')).toBeNull();
		// a–b–c connect, the missing estimate breaks the line, e–f–g connect.
		expect(svg.querySelectorAll("[data-segment]")).toHaveLength(4);
		expect(
			[...svg.querySelectorAll("[data-tick]")].map((tick) => tick.textContent),
		).toEqual(["180", "200", "220", "240"]);

		// Elapsed time, not session index, spaces the points.
		const cx = (id: string) =>
			Number(svg.querySelector(`[data-point="${id}"]`)?.getAttribute("cx"));
		const gapAB = cx("b") - cx("a"); // 6 days
		const gapCE = cx("e") - cx("c"); // 18 days
		expect(gapCE / gapAB).toBeCloseTo(3, 1);
	});

	it("marks only the session that holds the Est. 1RM record", async () => {
		const screen = await renderHistory(
			history(manySessions, record(221.7, "2026-03-27", "f")),
		);
		const region = screen.getByRole("region", { name: "Est. 1RM progression" });
		const chart = region.getByRole("img");
		await expect.element(chart).toBeVisible();
		const svg = chart.element();
		expect(
			[...svg.querySelectorAll("[data-record]")].map((mark) =>
				mark.getAttribute("data-record"),
			),
		).toEqual(["f"]);
		await expect
			.element(region.getByText("Est. 1RM PR 221.7 lbs · Mar 27, 2026"))
			.toBeVisible();
		const list = screen.getByRole("region", { name: "Recent sessions" });
		await expect
			.element(list.getByRole("listitem").filter({ hasText: "Workout f" }))
			.toMatchTextContent("Est. 1RM PR");
		await expect
			.element(list.getByText("Est. 1RM PR", { exact: true }))
			.toBeVisible();
	});

	it("does not promote the highest visible estimate when the record is older than the returned sessions", async () => {
		const screen = await renderHistory(
			history(manySessions, record(250, "2025-11-02", "old")),
		);
		const region = screen.getByRole("region", { name: "Est. 1RM progression" });
		const chart = region.getByRole("img");
		await expect.element(chart).toBeVisible();
		const svg = chart.element();
		expect(svg.querySelectorAll("[data-record]")).toHaveLength(0);
		await expect
			.element(
				region.getByText(
					"Est. 1RM PR 250 lbs · Nov 2, 2025 · earlier than the sessions shown",
				),
			)
			.toBeVisible();
		const list = screen.getByRole("region", { name: "Recent sessions" });
		await expect
			.element(list.getByText("Est. 1RM PR", { exact: true }))
			.not.toBeInTheDocument();
	});

	it("lists exact dated estimates, the PR and No estimate in a keyboard disclosure", async () => {
		const screen = await renderHistory(
			history(manySessions, record(221.7, "2026-03-27", "f")),
		);
		const region = screen.getByRole("region", { name: "Est. 1RM progression" });
		const table = region.getByRole("table", { name: "Session estimates" });
		await expect.element(table).not.toBeInTheDocument();

		await userEvent.tab();
		await expect
			.element(region.getByText("Session estimates", { exact: true }))
			.toHaveFocus();
		await userEvent.keyboard("{Enter}");
		await expect.element(table).toBeVisible();
		await expect
			.element(table.getByRole("columnheader", { name: "Est. 1RM (lbs)" }))
			.toBeVisible();
		expect(estimateRows(table.element())).toEqual([
			["Apr 8, 2026", "212.5"],
			["Mar 27, 2026 · PR", "221.7"],
			["Mar 23, 2026", "205"],
			["Mar 12, 2026", "No estimate"],
			["Mar 5, 2026", "193"],
			["Feb 23, 2026", "198"],
			["Feb 17, 2026", "184"],
		]);
	});

	it("shows a single dated estimate and explains a trend needs another", async () => {
		const screen = await renderHistory(
			history(
				[session("only", "2026-04-08", 184)],
				record(184, "2026-04-08", "only"),
			),
		);
		const region = screen.getByRole("region", { name: "Est. 1RM progression" });
		await expect
			.element(region.getByText("Latest estimate · Apr 8, 2026"))
			.toBeVisible();
		await expect
			.element(region.getByText("184 lbs", { exact: true }))
			.toBeVisible();
		await expect
			.element(region.getByText("One estimate. Log another to see a trend."))
			.toBeVisible();
		await expect.element(region.getByRole("img")).not.toBeInTheDocument();
	});

	it("shows estimates without a unit or record when none is reported", async () => {
		const data = history(
			[session("b", "2026-04-08", 112.5), session("a", "2026-04-08", 100)],
			null,
		);
		data.personalBests = {
			loadType: "external",
			maxWeight: null,
			bestE1rm: null,
			bestSetVolume: null,
			totalSessions: 2,
		};
		const screen = await renderHistory(data);
		const region = screen.getByRole("region", {
			name: "Est. 1RM progression",
		});
		await expect
			.element(region.getByText("Estimated one-rep max", { exact: true }))
			.toBeVisible();
		await expect
			.element(region.getByText("112.5", { exact: true }).first())
			.toBeVisible();
		await expect
			.element(
				region.getByRole("img", {
					name: "Estimated 1RM across 2 sessions from Apr 8, 2026 to Apr 8, 2026. Latest 112.5 on Apr 8, 2026.",
				}),
			)
			.toBeVisible();
		await expect
			.element(region.getByText(/Est\. 1RM PR/))
			.not.toBeInTheDocument();
		await userEvent.click(
			region.getByText("Session estimates", { exact: true }),
		);
		await expect
			.element(region.getByRole("columnheader", { name: "Est. 1RM" }))
			.toBeVisible();
	});

	it("keeps history available when no session has a weighted estimate", async () => {
		const screen = await renderHistory(
			history(
				[
					session("b", "2026-04-08", 0, 100),
					session("a", "2026-03-23", 0, 100),
				],
				null,
			),
		);
		const region = screen.getByRole("region", { name: "Est. 1RM progression" });
		await expect
			.element(region.getByText("No weighted estimates yet"))
			.toBeVisible();
		await expect.element(region.getByRole("img")).not.toBeInTheDocument();
		await expect.element(screen.getByText("Workout a")).toBeVisible();
		await expect.element(screen.getByText("Workout b")).toBeVisible();
	});

	it("shows no workout history separately from missing estimates", async () => {
		const screen = await renderHistory(history([], null));
		await expect
			.element(screen.getByText("No workout history yet"))
			.toBeVisible();
		await expect
			.element(screen.getByText("No weighted estimates yet"))
			.not.toBeInTheDocument();
	});

	it("shows loading without an empty or zero state", async () => {
		const screen = await render(
			<ExerciseHistoryTab history={undefined} isLoading isError={false} />,
		);
		await expect
			.element(screen.getByRole("status", { name: "Loading exercise history" }))
			.toBeVisible();
		await expect
			.element(screen.getByText("No workout history yet"))
			.not.toBeInTheDocument();
	});

	it("shows a load error without an empty or zero state", async () => {
		const screen = await render(
			<ExerciseHistoryTab history={undefined} isLoading={false} isError />,
		);
		await expect
			.element(screen.getByText("Failed to load exercise history"))
			.toBeVisible();
		await expect
			.element(screen.getByText("No workout history yet"))
			.not.toBeInTheDocument();
	});

	it("fits dense history at 320px with 12px labels and a 44px disclosure", async () => {
		await page.viewport(320, 800);
		try {
			const dense = Array.from({ length: 20 }, (_, i) => {
				const day = new Date(Date.UTC(2026, 1, 6 + i * 3))
					.toISOString()
					.slice(0, 10);
				return session(`s${i}`, day, i === 14 ? 231.5 : 193 + i);
			}).reverse();
			const screen = await renderHistory(
				history(dense, record(231.5, "2026-03-20", "s14")),
			);
			const region = screen.getByRole("region", {
				name: "Est. 1RM progression",
			});
			const chart = region.getByRole("img");
			await expect.element(chart).toBeVisible();
			const svg = chart.element();
			expect(svg.querySelectorAll("[data-point]")).toHaveLength(20);
			expect(
				[...svg.querySelectorAll("[data-record]")].map((mark) =>
					mark.getAttribute("data-record"),
				),
			).toEqual(["s14"]);
			const regionBox = region.element().getBoundingClientRect();
			await expect
				.poll(() => svg.getBoundingClientRect().right)
				.toBeLessThanOrEqual(regionBox.right);
			expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(320);
			for (const text of svg.querySelectorAll("text")) {
				expect(getComputedStyle(text).fontSize).toBe("12px");
			}
			const toggle = region.getByText("Session estimates", { exact: true });
			expect(
				toggle.element().getBoundingClientRect().height,
			).toBeGreaterThanOrEqual(44);
		} finally {
			await page.viewport(1280, 800);
		}
	});
});
