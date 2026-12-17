import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as applicationErrors from "../../../../document-models/grant-application/v1/errors.js";
import * as callErrors from "../../../../document-models/grant-call/v1/errors.js";
import * as companyErrors from "../../../../document-models/grant-company/v1/errors.js";
import * as evidenceErrors from "../../../../document-models/grant-evidence/v1/errors.js";
import * as settingsErrors from "../../../../document-models/grant-settings/v1/errors.js";
import * as sourceErrors from "../../../../document-models/grant-source/v1/errors.js";
import { strings } from "../../ui/strings.js";
import {
  formatDispatchError,
  formatDispatchErrors,
  formatRefusals,
  recogniseRefusal,
  refusalSentence,
} from "../errors.js";

function withCode(
  message: string,
  extra: { errorCode?: string; errorName?: string },
): Error {
  return Object.assign(new Error(message), extra);
}

describe("errors", () => {
  it("explains unsigned actions as sign-in required", () => {
    expect(
      formatDispatchError(
        withCode("Sign in to confirm a fact.", { errorCode: "NO_SIGNER" }),
      ),
    ).toBe("Sign in to do this.");
    expect(
      formatDispatchError(
        new Error("Only a person who may decide can do this."),
        { signedIn: false },
      ),
    ).toBe("Sign in to do this.");
    expect(
      formatDispatchError(withCode("denied", { errorName: "NotAllowed" }), {
        signedIn: false,
      }),
    ).toBe("Sign in to do this.");
  });

  it("distinguishes decider and listed-person rejections when signed in", () => {
    expect(
      formatDispatchError(
        new Error("Only a person who may decide can do this."),
        { signedIn: true },
      ),
    ).toBe("Only a person who may decide can do this.");
    expect(
      formatDispatchError(
        new Error("Only a person on the people list can do this."),
        { signedIn: true },
      ),
    ).toBe("Only a person on the people list can do this.");
  });

  it("formats other known reducer errors and deduplicates lists", () => {
    expect(
      formatDispatchError(
        withCode("Nobody left", { errorCode: "NOBODY_MAY_DECIDE" }),
      ),
    ).toBe(
      "At least one person must have an address and be allowed to decide.",
    );
    expect(
      formatDispatchError(
        new Error(
          "The file can't expire on 2026-01-01T00:00:00.000Z, before it was issued on 2026-06-01T00:00:00.000Z.",
        ),
      ),
    ).toBe("Expiry date cannot be earlier than the issue date.");
    expect(
      formatDispatchErrors([
        new Error("Only a person who may decide can do this."),
        new Error("Only a person who may decide can do this."),
      ]),
    ).toBe("Only a person who may decide can do this.");
    expect(formatDispatchErrors([])).toBe("The change was not saved.");
  });
});

const MODELS_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../../../document-models",
);

/** Every reducer source file of a model, without generated code or tests. */
function sourcesOf(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return entry.name === "gen" || entry.name === "tests"
        ? []
        : sourcesOf(path);
    }
    return path.endsWith(".ts") && !path.endsWith(".test.ts") ? [path] : [];
  });
}

/** The text inside the parentheses that open at `from`. */
function argumentsAt(source: string, from: number): string {
  let depth = 1;
  let at = from;
  while (depth > 0 && at < source.length) {
    if (source[at] === "(") depth += 1;
    else if (source[at] === ")") depth -= 1;
    at += 1;
  }
  return source.slice(from, at - 1);
}

/** Each string or template literal in `text`, with every `${…}` filled by a sample. */
function messagesIn(text: string): string[] {
  const literals = text.match(/"(?:[^"\\]|\\.)*"|`(?:[^`\\]|\\.)*`/g) ?? [];
  return literals
    .map((literal) => literal.slice(1, -1).replace(/\$\{[^}]*\}/g, "x7"))
    .filter((message) => !/^[A-Z_]+$/.test(message));
}

type Thrown = { model: string; name: string; message: string };

/** Every message a reducer of a model throws, with the error it throws. */
function thrownMessages(): { thrown: Thrown[]; unread: string[] } {
  const thrown: Thrown[] = [];
  const unread: string[] = [];
  for (const model of readdirSync(MODELS_DIR)) {
    const v1 = join(MODELS_DIR, model, "v1");
    let files: string[];
    try {
      files = sourcesOf(v1);
    } catch {
      continue;
    }
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      for (const match of source.matchAll(
        /throw new (?:errors\.)?(\w+)\(\s*/g,
      )) {
        const args = argumentsAt(source, match.index + match[0].length);
        const messages = messagesIn(args);
        if (messages.length === 0) unread.push(`${model} ${match[1]} ${args}`);
        for (const message of messages) {
          thrown.push({ model, name: match[1], message });
        }
      }
      // requireStage(state, stages, message) throws WrongStage with its message.
      for (const match of source.matchAll(/requireStage\(\s*/g)) {
        if (source.slice(match.index - 16, match.index).includes("function")) {
          continue;
        }
        const args = argumentsAt(source, match.index + match[0].length);
        for (const message of messagesIn(args)) {
          thrown.push({ model, name: "WrongStage", message });
        }
      }
    }
  }
  return { thrown, unread };
}

describe("every model error has a sentence", () => {
  const declared = {
    application: applicationErrors,
    call: callErrors,
    company: companyErrors,
    evidence: evidenceErrors,
    settings: settingsErrors,
    source: sourceErrors,
  };

  it("names a sentence for every error each model declares", () => {
    const refusals: Record<string, string> = strings.errors.refusals;
    for (const [model, errors] of Object.entries(declared)) {
      for (const name of Object.keys(errors)) {
        expect(refusals[name], `${model} ${name}`).toBeTruthy();
      }
    }
  });

  it("recognises every message a reducer throws as the error it throws", () => {
    const { thrown, unread } = thrownMessages();
    // Only requireStage passes its message on; its callers are read above.
    expect(unread).toEqual(["grant-application WrongStage message"]);
    expect(thrown.length).toBeGreaterThan(100);
    for (const { model, name, message } of thrown) {
      const recognised = recogniseRefusal(message);
      const shared =
        message === "An amount can't be negative." &&
        (name === "InvalidRange" || name === "InvalidAmount");
      expect(
        shared ? "InvalidAmount" : name,
        `${model}: "${message}"`,
      ).toBe(recognised?.name);
      const sentence = refusalSentence(message, { signedIn: true });
      expect(sentence).toBeTruthy();
      expect(sentence).not.toContain("x7");
    }
  });

  it("turns server refusals into sentences without ids", () => {
    expect(
      formatRefusals(["No person has id abc-123.", "No person has id 9."]),
    ).toBe(strings.errors.refusals.PersonNotFound);
    expect(formatRefusals(["Something the models never say (id 42)"])).toBe(
      strings.errors.rejectedFallback,
    );
    expect(formatRefusals([])).toBe(strings.errors.rejectedFallback);
    expect(
      formatRefusals(["Only a person on the people list can do this."], {
        signedIn: false,
      }),
    ).toBe(strings.errors.signInRequired);
  });

  it("uses the name or code Connect hands over before the message", () => {
    expect(
      formatDispatchError(withCode("whatever", { errorName: "RowNotFound" })),
    ).toBe(strings.errors.refusals.RowNotFound);
    expect(
      formatDispatchError(withCode("whatever", { errorCode: "ROW_NOT_FOUND" })),
    ).toBe(strings.errors.refusals.RowNotFound);
    const rejected = Object.assign(new Error("Refused for doc 42"), {
      name: "OperationRejectedError",
    });
    expect(formatDispatchError(rejected)).toBe(strings.errors.rejectedFallback);
  });
});
