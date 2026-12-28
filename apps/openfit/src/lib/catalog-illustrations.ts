// The manifest is for the server only: it would cost every visitor its download.
// This import makes a build fail if browser code comes to import this module.
import "@tanstack/react-start/server-only";
import type {
	CatalogIllustration,
	IllustrationManifest,
} from "@/db/catalog/format";
import manifest from "@/db/catalog/illustrations.generated.json";
import { CATALOG_IMAGE_URL_PREFIX } from "@/db/catalog/image-url";

const illustrations = new Map(
	Object.entries<CatalogIllustration>(manifest satisfies IllustrationManifest),
);

/** The illustration OpenFit ships for a built-in exercise, if it has one. */
export function findCatalogIllustration(
	catalogKey: string | null,
): CatalogIllustration | undefined {
	return catalogKey === null ? undefined : illustrations.get(catalogKey);
}

/**
 * Whether an image URL is a catalog illustration's address, however it is
 * written. Those are never stored: they change with each new version of a file.
 */
export function isCatalogImageUrl(url: string): boolean {
	// The base only stands in for the origin of an address without one.
	const { pathname } = URL.parse(url, "http://openfit.invalid") ?? {
		pathname: "",
	};
	let path = pathname;
	try {
		path = decodeURIComponent(pathname);
	} catch {
		// Not valid percent-encoding, so compare it as it is.
	}
	return path.startsWith(CATALOG_IMAGE_URL_PREFIX);
}
