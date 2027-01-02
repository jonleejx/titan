#!/usr/bin/env bun
// Writes CONTRIBUTORS.md from the list (./page.ts).
//   bun scripts/contributors/write.ts
import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { contributorsPage } from "./page";

const FILE = join(import.meta.dir, "..", "..", "CONTRIBUTORS.md");
writeFileSync(FILE, contributorsPage());
