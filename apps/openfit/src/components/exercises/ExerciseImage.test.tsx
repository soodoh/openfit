import type { ComponentProps } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { ExerciseImage } from "./ExerciseImage";
import "@/styles/globals.css";

// Requests no file, so that only a test decides whether one fails to load
vi.mock("@unpic/react", () => ({
	Image: ({ src, ...props }: ComponentProps<"img">) => (
		<img {...props} alt={props.alt} data-src={src} />
	),
}));

const CATALOG_THUMBNAIL = "/catalog-images/pull-up/thumb.webp?v=cc";
const UPLOAD = "/api/uploads/pull-up.webp";
const LIGHT_WELL = "rgb(236, 231, 245)";
const DARK_WELL = "rgb(61, 52, 83)";

function renderImage(src: string | null, builtIn: boolean) {
	return render(
		<div className="size-12">
			<ExerciseImage
				src={src}
				builtIn={builtIn}
				alt="Pull-Up"
				width={48}
				height={48}
				layout="fixed"
				fallback={<span>No photo</span>}
			/>
		</div>,
	);
}

const background = (element: Element) =>
	getComputedStyle(element).backgroundColor;

describe("ExerciseImage", () => {
	afterEach(() => {
		document.documentElement.classList.remove("dark");
	});

	it("puts the lifted well behind a catalog illustration, in Light and Dark", async () => {
		const screen = await renderImage(CATALOG_THUMBNAIL, true);
		const image = screen.getByRole("img", { name: "Pull-Up" });
		await expect.element(image).toHaveAttribute("data-src", CATALOG_THUMBNAIL);

		expect(background(image.element())).toBe(LIGHT_WELL);
		document.documentElement.classList.add("dark");
		expect(background(image.element())).toBe(DARK_WELL);
	});

	it("loads lazily", async () => {
		const screen = await renderImage(UPLOAD, false);

		await expect
			.element(screen.getByRole("img", { name: "Pull-Up" }))
			.toHaveAttribute("loading", "lazy");
	});

	it("adds no well behind an upload", async () => {
		const screen = await renderImage(UPLOAD, true);
		const image = screen.getByRole("img", { name: "Pull-Up" });
		await expect.element(image).toBeInTheDocument();

		expect(background(image.element())).toBe("rgba(0, 0, 0, 0)");
	});

	it.for([
		["without an image", null],
		["whose file fails to load", CATALOG_THUMBNAIL],
	] as const)(
		"shows a built-in exercise %s the placeholder",
		async ([, src]) => {
			const screen = await renderImage(src, true);
			if (src) {
				screen
					.getByRole("img", { name: "Pull-Up" })
					.element()
					.dispatchEvent(new Event("error"));
			}

			const placeholder = screen.getByTestId("exercise-placeholder");
			await expect.element(placeholder).toBeVisible();
			expect(background(placeholder.element())).toBe(LIGHT_WELL);
			await expect.element(screen.getByRole("img")).not.toBeInTheDocument();
			await expect
				.element(screen.getByText("No photo"))
				.not.toBeInTheDocument();
		},
	);

	it("leaves any other exercise the caller's fallback", async () => {
		const screen = await renderImage(null, false);

		await expect.element(screen.getByText("No photo")).toBeVisible();
		await expect
			.element(screen.getByTestId("exercise-placeholder"))
			.not.toBeInTheDocument();
	});
});
