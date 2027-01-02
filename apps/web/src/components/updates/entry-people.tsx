import { contributorsOfUpdate } from "@hype/contracts/contributors";
import type { Route } from "next";
import Link from "next/link";
import { Fragment } from "react";

/** The players whose work is in this update, each with their place on /contributors. */
export function EntryPeople({ slug }: { slug: string }) {
	const people = contributorsOfUpdate(slug);
	if (people.length === 0) {
		return null;
	}
	return (
		<p className="text-muted-foreground text-sm">
			With work by{" "}
			{people.map(({ github, name }, index) => (
				<Fragment key={github}>
					{index > 0 ? ", " : null}
					<Link
						className="font-semibold text-foreground underline underline-offset-4"
						href={`/contributors#${github}` as Route}
					>
						{name}
					</Link>
				</Fragment>
			))}
			. Thank you!
		</p>
	);
}
