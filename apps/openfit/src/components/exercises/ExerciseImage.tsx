import { Image, type ImageProps } from "@unpic/react";
import type { ReactNode } from "react";
import { useFailedImageUrls } from "./use-failed-image-urls";

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown
	? Omit<T, K>
	: never;

export type ExerciseImageProps = DistributiveOmit<
	ImageProps,
	"src" | "onError" | "fallback"
> & {
	src: string | null | undefined;
	fallback: ReactNode;
};

export function ExerciseImage({
	src,
	fallback,
	...imageProps
}: ExerciseImageProps): ReactNode {
	const { hasFailed, markFailed } = useFailedImageUrls();
	if (!src || hasFailed(src)) {
		return fallback;
	}
	const props = {
		...imageProps,
		src,
		onError: () => markFailed(src),
	} as ImageProps;
	return <Image {...props} />;
}
