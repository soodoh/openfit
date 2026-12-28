import { Image, type ImageProps } from "@unpic/react";
import { Dumbbell } from "lucide-react";
import { type ReactNode, useState } from "react";
import { CATALOG_IMAGE_URL_PREFIX } from "@/db/catalog/image-url";
import { cn } from "@/lib/utils";

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown
	? Omit<T, K>
	: never;

export type ExerciseImageProps = DistributiveOmit<
	ImageProps,
	"src" | "onError" | "fallback"
> & {
	src: string | null | undefined;
	/** Shown without a picture, except for a built-in exercise. */
	fallback: ReactNode;
	/** A built-in exercise without a picture shows the placeholder. */
	builtIn?: boolean;
	onImageError?: (src: string) => void;
};

/**
 * Catalog illustrations are transparent, so they go on the lifted well. Matches
 * the addresses the server builds; its `isCatalogImageUrl` judges any spelling
 * a request can send.
 */
export function isCatalogIllustration(url: string): boolean {
	return url.startsWith(CATALOG_IMAGE_URL_PREFIX);
}

/** Stands in for a built-in exercise's picture, filling the space it would. */
export function ExercisePlaceholder(): ReactNode {
	return (
		<span
			data-testid="exercise-placeholder"
			className="flex size-full items-center justify-center bg-illustration-well"
		>
			<Dumbbell
				aria-hidden="true"
				className="size-2/5 max-h-12 max-w-12 text-muted-foreground"
			/>
		</span>
	);
}

/** An exercise's thumbnail, or what stands in for it. It fills its container. */
export function ExerciseImage({
	src,
	fallback,
	builtIn,
	onImageError,
	...imageProps
}: ExerciseImageProps): ReactNode {
	const [failedSrc, setFailedSrc] = useState<string>();
	if (!src || failedSrc === src) {
		return builtIn ? <ExercisePlaceholder /> : fallback;
	}
	const props = {
		...imageProps,
		src,
		loading: "lazy",
		// The thumbnail is fitted to the figure, so a smaller container must not crop it
		className: isCatalogIllustration(src)
			? cn(imageProps.className, "size-full! bg-illustration-well")
			: imageProps.className,
		onError: () => {
			setFailedSrc(src);
			onImageError?.(src);
		},
	} as ImageProps;
	return <Image key={src} {...props} />;
}
