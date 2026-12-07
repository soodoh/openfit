import type { AnyRoute, RouteComponent } from "@tanstack/react-router";

/** Returns a route's page component, failing the test if the route defines none. */
export function getRouteComponent(route: AnyRoute): RouteComponent {
	const component = route.options.component;
	if (!component) {
		throw new Error(`Route ${route.id} has no component`);
	}
	return component;
}
