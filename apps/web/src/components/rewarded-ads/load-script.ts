/** Scripts asked for in this document, by address. */
const scripts = new Map<string, Promise<void>>();

/** Adds a script to the page once. A failed one may be asked for again. */
export function loadScript(src: string): Promise<void> {
	const known = scripts.get(src);
	if (known) {
		return known;
	}
	const loading = new Promise<void>((resolve, reject) => {
		const script = document.createElement("script");
		script.async = true;
		script.src = src;
		script.addEventListener("load", () => resolve());
		script.addEventListener("error", () => {
			scripts.delete(src);
			script.remove();
			reject(new Error(`${src} did not load`));
		});
		document.head.append(script);
	});
	scripts.set(src, loading);
	return loading;
}
