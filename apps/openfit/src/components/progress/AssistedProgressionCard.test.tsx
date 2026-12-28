import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import type {
	AssistedProgress,
	AssistedProgressExercise,
	AssistedProgressPoint,
} from "@/lib/api-types";
import { AssistedProgressionCard } from "./AssistedProgressionCard";
import "@/styles/globals.css";

const PULL_UP: AssistedProgressExercise = {
	id: "pullup",
	name: "Pull-up",
	archived: false,
	loadType: "bodyweight",
};
const BAND: AssistedProgressExercise = {
	id: "band",
	name: "Band pull-up",
	archived: false,
	loadType: "assisted",
};
const OLD_MACHINE: AssistedProgressExercise = {
	id: "machine",
	name: "Machine pull-up",
	archived: true,
	loadType: "assisted",
};

const point = (
	date: string,
	{ id }: AssistedProgressExercise,
	weight: number,
	reps = 8,
): AssistedProgressPoint => ({
	sessionId: date,
	date: `${date}T12:00:00.000Z`,
	exerciseId: id,
	weight,
	reps,
});

const progress = (
	points: AssistedProgressPoint[],
	exercises = [PULL_UP, BAND],
): AssistedProgress => ({ unit: "lb", exercises, points });

/** From assisted through plain to weighted pull-ups. */
const STORY = progress([
	point("2026-01-05", BAND, 60),
	point("2026-02-04", BAND, 30),
	point("2026-03-06", PULL_UP, 0),
	point("2026-03-16", PULL_UP, 25, 5),
]);

async function renderCard(data: AssistedProgress) {
	const screen = await render(<AssistedProgressionCard progress={data} />);
	const region = screen.getByRole("region", {
		name: "Assisted to unassisted progress",
	});
	const texts = (selector: string) =>
		[...region.element().querySelectorAll(selector)].map(
			(element) => element.textContent,
		);
	/** The center of the mark of an exercise in a session. */
	const markAt = (date: string, { id }: AssistedProgressExercise) => {
		const mark = region
			.element()
			.querySelector<SVGGElement>(`[data-point="${date} ${id}"]`);
		const [, x, y] =
			mark?.getAttribute("transform")?.match(/translate\((\S+) (\S+)\)/) ?? [];
		return { x: Number(x), y: Number(y) };
	};
	return { region, texts, markAt };
}

async function openValues({ region }: Awaited<ReturnType<typeof renderCard>>) {
	await userEvent.tab();
	await expect
		.element(region.getByText("Session values", { exact: true }))
		.toHaveFocus();
	await userEvent.keyboard("{Enter}");
	const table = region.getByRole("table", { name: "Session values" });
	await expect.element(table).toBeVisible();
	return [...table.element().querySelectorAll("tbody tr")].map((row) =>
		[...row.querySelectorAll("th, td")].map((cell) => cell.textContent),
	);
}

describe("AssistedProgressionCard", () => {
	it("draws assistance below the body weight line and added weight above it", async () => {
		const card = await renderCard(STORY);

		await expect
			.element(
				card.region.getByRole("img", {
					name: "Assistance and added weight from Jan 5, 2026 to Mar 16, 2026. Pull-up: 2 sets, from 8 reps to +25 lb × 5. Band pull-up: 2 sets, from 60 lb assist × 8 to 30 lb assist × 8. Latest +25 lb × 5, Pull-up, on Mar 16, 2026.",
				}),
			)
			.toBeVisible();
		expect(card.texts("[data-tick]")).toEqual([
			"100 lb assist",
			"50 lb assist",
			"Body weight",
			"+50 lb",
		]);
		const zero = Number(
			card.region.element().querySelector("[data-zero]")?.getAttribute("y1"),
		);
		const marks = [
			card.markAt("2026-01-05", BAND),
			card.markAt("2026-02-04", BAND),
			card.markAt("2026-03-06", PULL_UP),
			card.markAt("2026-03-16", PULL_UP),
		];
		expect(marks[2].y).toBe(zero);
		expect(marks[0].y).toBeGreaterThan(marks[1].y);
		expect(marks[1].y).toBeGreaterThan(zero);
		expect(marks[3].y).toBeLessThan(zero);
		// Elapsed time spaces them: 30, 30, then 10 days.
		expect(marks[1].x - marks[0].x).toBeCloseTo(marks[2].x - marks[1].x, 1);
		expect((marks[3].x - marks[2].x) * 3).toBeCloseTo(
			marks[1].x - marks[0].x,
			1,
		);
	});

	it("lists every set in a keyboard disclosure, and shows the latest one", async () => {
		const card = await renderCard(STORY);

		await expect
			.element(card.region.getByText("Latest set · Mar 16, 2026"))
			.toBeVisible();
		await expect
			.element(card.region.getByText("+25 lb × 5", { exact: true }).first())
			.toBeVisible();
		await expect(openValues(card)).resolves.toEqual([
			["Mar 16, 2026", "Pull-up", "+25 lb × 5"],
			["Mar 6, 2026", "Pull-up", "8 reps"],
			["Feb 4, 2026", "Band pull-up", "30 lb assist × 8"],
			["Jan 5, 2026", "Band pull-up", "60 lb assist × 8"],
		]);
	});

	it("draws a line of its own for each exercise, told apart without color", async () => {
		const { region } = await renderCard(
			progress(
				[
					point("2026-01-05", OLD_MACHINE, 90),
					point("2026-01-12", OLD_MACHINE, 80),
					point("2026-01-12", BAND, 60),
					point("2026-01-12", PULL_UP, 0, 2),
					point("2026-01-19", BAND, 50),
					point("2026-01-26", PULL_UP, 0, 4),
				],
				[PULL_UP, BAND, OLD_MACHINE],
			),
		);

		const lines = [...region.element().querySelectorAll("[data-line]")];
		expect(lines.map((line) => line.getAttribute("data-line"))).toEqual([
			"machine",
			"band",
			"pullup",
		]);
		for (const line of lines) {
			expect(line.getAttribute("points")?.split(" ")).toHaveLength(2);
		}
		expect(
			new Set(lines.map((line) => line.getAttribute("stroke-dasharray"))).size,
		).toBe(3);
		const legend = region.getByRole("list", { name: "Exercises charted" });
		expect(
			legend
				.getByRole("listitem")
				.elements()
				.map((item) => item.textContent),
		).toEqual(["Pull-up", "Band pull-up", "Machine pull-up (archived)"]);
		expect(
			new Set(
				[...legend.element().querySelectorAll("path:last-child")].map((mark) =>
					mark.getAttribute("d"),
				),
			).size,
		).toBe(3);
	});

	it("gives up to eighteen assisted versions a mark and line that no other has", async () => {
		const versions = Array.from({ length: 18 }, (_, index) => ({
			...BAND,
			id: `band-${index}`,
			name: `Band ${index}`,
		}));
		const { region } = await renderCard(
			progress(
				versions.map((version, index) =>
					point("2026-01-05", version, 10 + index),
				),
				versions,
			),
		);

		const swatches = region
			.getByRole("listitem")
			.elements()
			.map((item) => {
				const mark = item.querySelector("path:last-child");
				return [
					mark?.getAttribute("d"),
					mark?.getAttribute("class"),
					item.querySelector("line")?.getAttribute("stroke-dasharray"),
				].join();
			});
		expect(new Set(swatches).size).toBe(18);
		// Lines that share a color never share a dash until the marks repeat.
		const lines = [...region.element().querySelectorAll("li line")]
			.slice(0, 6)
			.map((line) =>
				[
					line.closest("svg")?.getAttribute("class"),
					line.getAttribute("stroke-dasharray"),
				].join(),
			);
		expect(new Set(lines).size).toBe(6);
	});

	it("keeps the line flat when only the reps go up", async () => {
		const card = await renderCard(
			progress(
				[
					point("2026-03-06", PULL_UP, 0, 8),
					point("2026-03-16", PULL_UP, 0, 12),
				],
				[PULL_UP],
			),
		);

		expect(card.markAt("2026-03-06", PULL_UP).y).toBe(
			card.markAt("2026-03-16", PULL_UP).y,
		);
		await expect
			.element(card.region.getByText("12 reps", { exact: true }).first())
			.toBeVisible();
		await expect(openValues(card)).resolves.toEqual([
			["Mar 16, 2026", "Pull-up", "12 reps"],
			["Mar 6, 2026", "Pull-up", "8 reps"],
		]);
	});

	it("plots both exercises of one session, and headlines the unassisted one", async () => {
		const card = await renderCard(
			progress([
				point("2026-03-06", BAND, 40),
				point("2026-03-06", PULL_UP, 0, 3),
			]),
		);

		expect(card.markAt("2026-03-06", BAND).x).toBe(
			card.markAt("2026-03-06", PULL_UP).x,
		);
		await expect
			.element(card.region.getByText("3 reps", { exact: true }).first())
			.toBeVisible();
		expect(card.texts("[data-date]")).toEqual(["Mar 6"]);
	});

	it.each([
		{ first: "2026-01-05", dates: ["Jan 5", "Feb 5"], last: "2026-02-05" },
		{
			first: "2025-12-05",
			dates: ["Dec 5, 2025", "Jan 5, 2026"],
			last: "2026-01-05",
		},
	])("dates the plot $dates", async ({ first, last, dates }) => {
		const card = await renderCard(
			progress([point(first, BAND, 60), point(last, BAND, 50)], [BAND]),
		);

		expect(card.texts("[data-date]")).toEqual(dates);
	});

	it("shows one set without a plot, and asks for another session", async () => {
		const { region } = await renderCard(
			progress([point("2026-03-06", BAND, 40)], [BAND]),
		);

		await expect
			.element(region.getByText("40 lb assist × 8", { exact: true }).first())
			.toBeVisible();
		await expect
			.element(
				region.getByText("One set so far. Log another session to see a trend."),
			)
			.toBeVisible();
		await expect.element(region.getByRole("img")).not.toBeInTheDocument();
	});

	it("fits long names and many sessions at 320px, with labels that don't touch", async () => {
		await page.viewport(320, 800);
		try {
			const wordy = {
				...BAND,
				name: `Assisted${"Pull".repeat(20)} with the thick purple band`,
			};
			const card = await renderCard(
				progress(
					Array.from({ length: 40 }, (_, index) =>
						point(
							new Date(Date.UTC(2025, 10, 20 + index * 3))
								.toISOString()
								.slice(0, 10),
							index < 30 ? wordy : PULL_UP,
							index < 30 ? 137.5 - index * 2.5 : 0,
						),
					),
					[PULL_UP, wordy],
				),
			);
			const plot = card.region.getByRole("img").element();
			const edge = card.region.element().getBoundingClientRect();
			await expect
				.poll(() => plot.getBoundingClientRect().right)
				.toBeLessThanOrEqual(edge.right);
			await openValues(card);

			expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(320);
			expect(
				card.region.getByRole("table").element().getBoundingClientRect().right,
			).toBeLessThanOrEqual(edge.right);
			for (const text of plot.querySelectorAll("text")) {
				expect(getComputedStyle(text).fontSize).toBe("12px");
				const box = text.getBoundingClientRect();
				expect(box.left).toBeGreaterThanOrEqual(edge.left);
				expect(box.right).toBeLessThanOrEqual(edge.right);
			}
			const [first, last] = [...plot.querySelectorAll("[data-date]")].map(
				(date) => date.getBoundingClientRect(),
			);
			expect(first.right).toBeLessThan(last.left);
			expect(
				card.region
					.getByText("Session values", { exact: true })
					.element()
					.getBoundingClientRect().height,
			).toBeGreaterThanOrEqual(44);
		} finally {
			await page.viewport(1280, 800);
		}
	});
});
