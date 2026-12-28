import { expect, it, vi } from "vitest";
import {
	findCatalogIllustration,
	isCatalogImageUrl,
} from "./catalog-illustrations";

vi.mock("@/db/catalog/illustrations.generated.json", () => ({
	default: {
		running: {
			slides: ["/catalog-images/running/1.webp?v=aa"],
			thumbnail: "/catalog-images/running/thumb.webp?v=bb",
		},
	},
}));

it("finds an illustration by catalogKey", () => {
	expect(findCatalogIllustration("running")).toEqual({
		slides: ["/catalog-images/running/1.webp?v=aa"],
		thumbnail: "/catalog-images/running/thumb.webp?v=bb",
	});
});

it.each([
	["an exercise without a key", null],
	["a key without an illustration", "pull-up"],
	["a key that every object has", "constructor"],
])("finds none for %s", (_, catalogKey) => {
	expect(findCatalogIllustration(catalogKey)).toBeUndefined();
});

it.each([
	"/catalog-images/running/1.webp?v=aa",
	"catalog-images/running/1.webp",
	"//openfit.example/catalog-images/running/1.webp",
	"https://openfit.example/catalog-images/running/1.webp",
	"/api/../catalog-images/running/1.webp",
	"/catalog%2Dimages/running/1.webp",
])("recognises the catalog address %s", (url) => {
	expect(isCatalogImageUrl(url)).toBe(true);
});

it.each([
	"/api/uploads/catalog-images.webp",
	"https://images.example/bench.webp",
	"/100%/bench.webp",
	"http://",
])("lets %s through", (url) => {
	expect(isCatalogImageUrl(url)).toBe(false);
});
