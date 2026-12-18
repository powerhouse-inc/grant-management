/**
 * Rules about which file may do what. They hold the promises together:
 * a job can only write through `write.ts`, which checks the list, and can
 * only reach a model through `ask-model.ts`, which checks what it may read.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { JOB_OPERATIONS } from "../write.js";

const ROOT = join(import.meta.dirname, "..", "..");

function sources(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return entry.name === "tests" ? [] : sources(path);
    return entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts")
      ? [path]
      : [];
  });
}

const FILES = sources(ROOT).map((path) => ({
  name: relative(ROOT, path),
  // Comments may name anything. Only code counts.
  code: readFileSync(path, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, ""),
}));

const filesWith = (pattern: RegExp) =>
  FILES.filter((file) => pattern.test(file.code)).map((file) => file.name);

describe("who may do what in the piece", () => {
  it("finds the piece's files", () => {
    expect(FILES.map((file) => file.name)).toEqual(
      expect.arrayContaining([
        "index.ts",
        "lib/ask-model.ts",
        "lib/write.ts",
        "lib/wire.ts",
        "lib/jobs/find-facts.ts",
        "lib/jobs/read-evidence.ts",
        "lib/jobs/watch.ts",
        "lib/jobs/read-call.ts",
        "lib/adapters/model-http.ts",
      ]),
    );
  });

  it("only write.ts uses the writer port", () => {
    expect(filesWith(/\.writer\b/)).toEqual(["lib/write.ts"]);
  });

  it("only ask-model.ts calls the model port", () => {
    expect(
      filesWith(/\bports\.model\b|\bmodel\s*\.\s*(complete|name)\s*\(/),
    ).toEqual(["lib/ask-model.ts"]);
  });

  it("only wire.ts builds the model's adapter", () => {
    expect(filesWith(/model-http/)).toEqual(["lib/wire.ts"]);
    expect(filesWith(/\bmodelPort\b/).toSorted()).toEqual([
      "lib/adapters/model-http.ts",
      "lib/wire.ts",
    ]);
  });

  it("no file imports an AI provider's client", () => {
    const clients =
      /from\s+["'](openai|@anthropic-ai\/[^"']*|@google\/(generative-ai|genai)|@mistralai\/[^"']*|cohere-ai|ollama|groq-sdk|ai|@ai-sdk\/[^"']*|langchain|@langchain\/[^"']*|llamaindex|replicate|@huggingface\/[^"']*|@aws-sdk\/client-bedrock[^"']*)["']/;
    expect(filesWith(clients)).toEqual([]);
  });

  it("only the adapters and wire.ts reach the network", () => {
    const reaching = filesWith(
      /\bfetch\s*\(|\bXMLHttpRequest\b|node:https?|httpClient/,
    );
    expect(
      reaching.every(
        (name) => name.startsWith("lib/adapters/") || name === "lib/wire.ts",
      ),
    ).toBe(true);
    expect(reaching).toContain("lib/wire.ts");
  });

  it("no job, source reader or helper imports an adapter or the wiring", () => {
    const importing = filesWith(
      /from\s+["'][^"']*(\/adapters\/|\/wire\.js)/,
    ).filter(
      (name) => !name.startsWith("lib/actions/") && name !== "lib/wire.ts",
    );
    expect(importing).toEqual([]);
  });

  it("the model is sent text only: no tools, no functions", () => {
    const adapter = FILES.find(
      (file) => file.name === "lib/adapters/model-http.ts",
    );
    expect(adapter?.code).toBeDefined();
    expect(adapter?.code).not.toMatch(
      /\btools?\b|tool_choice|functions?_call|\bfunctions\b/,
    );
  });

  it("the jobs only add sources to the vault, and only Give back does", () => {
    // One adapter knows the vault's intake, and it holds that one route.
    expect(filesWith(/knowledge-note\/sources/)).toEqual([
      "lib/adapters/vault-intake-http.ts",
    ]);
    const intake = FILES.find(
      (file) => file.name === "lib/adapters/vault-intake-http.ts",
    );
    expect(intake?.code.match(/method:\s*"(\w+)"/g)).toEqual([
      'method: "POST"',
    ]);
    expect(intake?.code).not.toMatch(/\bmutation\b|graphql/i);
    // The read adapter never writes.
    const reader = FILES.find(
      (file) => file.name === "lib/adapters/vault-graphql.ts",
    );
    expect(reader?.code).not.toMatch(/\bmutation\b/);
    expect(filesWith(/\.vaultIntake\b|vaultIntake:/).toSorted()).toEqual([
      "lib/jobs/write-back.ts",
      "lib/ports.ts",
      "lib/wire.ts",
    ]);
  });

  it("nothing undoes an operation", () => {
    // Two files name the kind, and neither can write: one reads the list of
    // undos for the reminder, the other gives the kind its words in the mail.
    const naming = ["lib/adapters/undos.ts", "lib/mail-text.ts"];
    expect(filesWith(/\.undo\b|\bUNDO\b/).toSorted()).toEqual(naming);
    for (const name of naming) {
      const code = FILES.find((file) => file.name === name)?.code ?? "";
      expect(code, name).not.toMatch(
        /\bmutation\b|\.execute\b|\bwrite\b|\bfetch\b|\bwriter\b/,
      );
    }
  });

  it("no file picks an operation from data", () => {
    // An action is built by naming a model's own action creator. A name that
    // is worked out, or an action written by hand, could come from a model's
    // answer or a document's text.
    expect(filesWith(/\.actions\s*\[|\bactions\s*\[\s*[^\]\s]/)).toEqual([]);
    const byHand = FILES.filter(
      (file) =>
        !file.name.startsWith("lib/adapters/") &&
        file.name !== "lib/workflows.ts" &&
        /\bscope:\s*["'`]global["'`]|\btimestampUtcMs\b/.test(file.code),
    ).map((file) => file.name);
    expect(byHand).toEqual([]);
    // Every operation a job names is one a job may write.
    const named = new Set(
      FILES.flatMap((file) =>
        [...file.code.matchAll(/\b[A-Z]\w*\.actions\s*\.\s*([A-Za-z]+)/g)].map(
          (match) =>
            match[1].replace(/[A-Z]/g, (letter) => `_${letter}`).toUpperCase(),
        ),
      ),
    );
    const allowed = new Set(Object.values(JOB_OPERATIONS).flat());
    expect([...named].filter((each) => !allowed.has(each))).toEqual([]);
    expect(named.size).toBeGreaterThan(20);
  });

  it("every action file belongs to the piece", () => {
    const index = FILES.find((file) => file.name === "index.ts")?.code ?? "";
    const actions = FILES.filter(
      (file) =>
        file.name.startsWith("lib/actions/") &&
        file.name !== "lib/actions/settings.ts",
    );
    expect(actions.length).toBeGreaterThan(0);
    for (const action of actions) {
      expect(index, action.name).toContain(
        action.name.replace(/^lib\//, "./lib/").replace(/\.ts$/, ".js"),
      );
    }
  });
});
