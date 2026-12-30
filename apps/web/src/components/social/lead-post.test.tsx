/// <reference types="bun" />

// The post that leads a feed asks for its picture first (#1459).
import { afterAll, beforeAll, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import { LeadPost } from "@/components/social/lead-post";
import { ItemLink } from "@/components/social/post-items";
import { FeedPostBody } from "@/components/social/post-photos";
import type { FeedPost } from "@/components/social/types";
import {
	type ItemCardProps,
	type ItemSlots,
	type ItemTileProps,
	itemSlots,
	setItemSlots,
} from "@/lib/item-slots";

const siteSlots = itemSlots();
const Tile = ({ priority }: ItemTileProps) => (
	<i>{priority ? "first" : "later"}</i>
);
beforeAll(() => setItemSlots({ Tile } as unknown as ItemSlots));
afterAll(() => setItemSlots(siteSlots));

const tag: ItemCardProps = {
	fn: "",
	href: "/item/7",
	id: "65f0000000000000000000b1",
	image: "images/items/name_tag.png",
	name: "Name Tag",
	quality: "mythic",
	type: "Tag",
};

test("its item is the first picture, one of a later post is not", () => {
	const item = <ItemLink item={tag} size={96} />;
	expect(renderToStaticMarkup(<LeadPost value>{item}</LeadPost>)).toContain(
		"first"
	);
	expect(renderToStaticMarkup(item)).toContain("later");
});

test("its picture in the text loads at once, one of a later post waits", () => {
	const post = {
		html: '<p><img src="https://media.titan.tf/uploads/a/b.webp" alt="A map"></p>',
	} as unknown as FeedPost;
	const body = <FeedPostBody photos={false} post={post} />;
	expect(renderToStaticMarkup(<LeadPost value>{body}</LeadPost>)).toContain(
		'loading="eager"'
	);
	expect(renderToStaticMarkup(body)).toContain('loading="lazy"');
});
