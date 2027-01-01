// Follow ups that wait stay in both activity lists until somebody deals with
// them: their age and a busy week do not matter (#4263).
import { describe, expect, test } from "bun:test";
import { ServerLogModel, type ServerLogStatus, UserModel } from "@hype/db";

import { makeUser, setupAdminDatabase } from "./admin.fixtures";
import { listMyActivity, listTeamActivity, reviewFollowup } from "./logs";

setupAdminDatabase();

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);
const messages = (rows: { message: string }[]) => rows.map((r) => r.message);

describe("waiting follow ups (#4263)", () => {
	test("are listed however old, with the newest first", async () => {
		const mod = await makeUser("mod");
		const row = (message: string, status: ServerLogStatus, days: number) => ({
			actorId: mod.id,
			createdAt: daysAgo(days),
			message,
			status,
		});
		await ServerLogModel.create([
			row("sent in", "submitted", 9),
			row("asked for", "required", 40),
			row("sent back", "rejected", 20),
			row("not accepted", "not_accepted", 30),
			row("settled", "accepted", 9),
			row("x<[U:1:1]><> rated map 5", "submitted", 9),
			row("y<[U:1:1]><> rated map 6", "optional", 1),
		]);

		const team = await listTeamActivity();
		expect(messages(team.queue)).toEqual(["sent in", "asked for"]);
		expect(messages(team.past)).toEqual(["y<[U:1:1]><> rated map 6"]);
		const mine = await listMyActivity(mod.id);
		expect(messages(mine.actionRequired)).toEqual([
			"sent back",
			"not accepted",
			"asked for",
		]);
		expect(messages(mine.past)).toEqual(["y<[U:1:1]><> rated map 6"]);
	});

	test("are not pushed out by more than 500 newer actions", async () => {
		const mod = await makeUser("mod");
		const { insertedCount } = await ServerLogModel.collection.insertMany([
			...["submitted", "required"].map((status) => ({
				actorId: mod.id,
				createdAt: daysAgo(3),
				message: `busy ${status}`,
				status,
			})),
			...Array.from({ length: 520 }, (_, n) => ({
				actorId: mod.id,
				createdAt: new Date(Date.now() - n * 1000),
				message: `action ${n}`,
				status: "optional",
			})),
		]);
		expect(insertedCount).toBe(522);

		const team = await listTeamActivity();
		expect(messages(team.queue)).toContain("busy submitted");
		expect(messages(team.queue)).toContain("busy required");
		expect(team.past).toHaveLength(500);
		const mine = await listMyActivity(mod.id);
		expect(messages(mine.actionRequired)).toEqual(["busy required"]);
		expect(mine.past).toHaveLength(500);
	});

	test("nobody waits for somebody who left the staff", async () => {
		const root = await makeUser("root");
		const left = await makeUser("mod");
		const row = (message: string, status: ServerLogStatus, days: number) => ({
			actorId: left.id,
			createdAt: daysAgo(days),
			message,
			status,
		});
		const [old, recent, sent, plain] = await ServerLogModel.create([
			row("left: asked long ago", "required", 40),
			row("left: asked this week", "required", 2),
			row("left: sent in", "submitted", 40),
			// The newest: the test before this one left more than 500 rows.
			row("left: not asked", "optional", 0),
		]);
		const ids = [old, recent, sent, plain].map((r) => String(r?._id));
		const team = async (entry?: string) => {
			const { past, queue } = await listTeamActivity(entry);
			const mine = (rows: { message: string }[]) =>
				messages(rows).filter((m) => m.startsWith("left: "));
			return { past: mine(past), queue: mine(queue) };
		};
		expect((await team()).queue).toEqual([
			"left: asked this week",
			"left: sent in",
			"left: asked long ago",
		]);

		await UserModel.updateOne({ _id: left.id }, { $set: { role: "user" } });
		expect(await team()).toEqual({
			past: ["left: not asked", "left: asked this week"],
			queue: ["left: sent in"],
		});
		// Its own address still opens the old one.
		expect((await team(ids[0])).past).toContain("left: asked long ago");
		await expect(
			reviewFollowup(ids[3] ?? "", "request", root.id)
		).rejects.toMatchObject({ code: "NO_STAFF_MEMBER", status: 409 });
		// What they sent in before can still be settled.
		const settled = await reviewFollowup(ids[2] ?? "", "accept", root.id);
		expect(settled.status).toBe("accepted");
	});

	test("old text is read without its slashes before quotes (#5299)", async () => {
		const mod = await makeUser("mod");
		await ServerLogModel.create({
			actorId: mod.id,
			explanation: "He didn\\'t stop",
			message: 'said \\"no\\" in C:\\new',
			status: "required",
		});
		expect((await listMyActivity(mod.id)).actionRequired[0]).toMatchObject({
			explanation: "He didn't stop",
			message: 'said "no" in C:\\new',
		});
	});
});
