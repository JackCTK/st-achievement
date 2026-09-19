import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.JWT_SECRET ??= "test-jwt-secret";
process.env.UPLOAD_DIR ??= mkdtempSync(join(tmpdir(), "st-achievement-test-"));
