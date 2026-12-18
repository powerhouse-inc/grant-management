/** Reads a case file and checks it against the proof's own shape. */
import { readFileSync } from "node:fs";
import type { z } from "zod";

export function readCases<T extends z.ZodType>(
  file: string,
  shape: T,
): z.infer<T> {
  return shape.parse(JSON.parse(readFileSync(file, "utf8")));
}
