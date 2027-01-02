// What `describe()` adds to the OpenAPI document: a response schema with an id
// is written once, in `components.schemas`, and every route points to it; the
// query of a route that reads it itself is listed like a checked one, and so is
// its body, with its own content type.
import { expect, test } from "bun:test";
import { HUB_FACETS } from "@hype/contracts/contracts-hub-view";
import { HubQuerySchema } from "@hype/contracts/contracts-hub-view-schema";
import { Hono } from "hono";
import { z } from "zod";

import { API_INFO, generateOpenApi } from "./openapi";
import { describe } from "./route-meta";

test("a schema with an id is shared by the routes that answer it", () => {
	const look = z.object({ page: z.string() }).meta({ id: "TestLook" });
	const worn = z.object({ look }).meta({ id: "TestWorn" });
	const app = new Hono()
		.get("/api/one", describe({ response: worn }), (c) => c.json({}))
		.get("/api/two", describe({ response: z.array(look) }), (c) => c.json([]));

	const doc = generateOpenApi(app, API_INFO);
	const text = JSON.stringify(doc);

	expect(doc.components.schemas).toMatchObject({
		TestLook: { properties: { page: { type: "string" } }, type: "object" },
		TestWorn: {
			properties: { look: { $ref: "#/components/schemas/TestLook" } },
		},
	});
	expect(doc.components.schemas.Error).toMatchObject({
		properties: { error: { properties: { requestId: { type: "string" } } } },
	});
	expect(JSON.stringify(doc.paths)).toContain(
		'"items":{"$ref":"#/components/schemas/TestLook"}'
	);
	expect(text).not.toContain("$defs");
});

test("the query of a route that reads it itself is listed", () => {
	const app = new Hono().get(
		"/api/hub",
		describe({ query: HubQuerySchema }),
		(c) => c.json({})
	);
	const operation = generateOpenApi(app, API_INFO).paths["/api/hub"]?.get as {
		parameters: { in: string; name: string; required: boolean }[];
	};
	const { parameters } = operation;
	expect(parameters.map(({ name }) => name).sort()).toEqual(
		[...HUB_FACETS, "layout", "q", "sort", "use"].sort()
	);
	for (const field of parameters) {
		expect(field).toMatchObject({ in: "query", required: false });
	}
});

test("the body of a route that reads it itself is listed as what it is", () => {
	const form = z.object({ note: z.string(), picture: z.instanceof(File) });
	const app = new Hono()
		.post(
			"/api/form",
			describe({ request: form, requestType: "multipart/form-data" }),
			(c) => c.json({})
		)
		.post("/api/json", describe({ request: z.object({}) }), (c) => c.json({}))
		.post("/api/none", describe({ summary: "No body" }), (c) => c.json({}))
		.put("/api/raw", describe({ requestType: "image/*" }), (c) => c.json({}));
	const { paths } = generateOpenApi(app, API_INFO);
	const file = { contentEncoding: "binary", format: "binary", type: "string" };

	expect(paths["/api/form"]?.post).toMatchObject({
		requestBody: {
			content: {
				"multipart/form-data": {
					schema: {
						properties: { note: { type: "string" }, picture: file },
						required: ["note", "picture"],
					},
				},
			},
			required: true,
		},
	});
	expect(paths["/api/json"]?.post).toMatchObject({
		requestBody: { content: { "application/json": {} } },
	});
	expect(paths["/api/none"]?.post).not.toHaveProperty("requestBody");
	expect(paths["/api/raw"]?.put).toMatchObject({
		requestBody: { content: { "image/*": { schema: file } } },
	});
});
