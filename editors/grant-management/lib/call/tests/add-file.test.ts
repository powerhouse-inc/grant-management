import type { Action } from "document-model";
import { GrantCall } from "document-models/grant-call";
import { describe, expect, it } from "vitest";
import type { ServerResult } from "../../server.js";
import {
  addFiles,
  CALL_FILE_TYPES,
  fileStarted,
  nameOfLink,
  NO_FILE_PROGRESS,
} from "../add-file.js";
import type { AddFilePorts, AddFileStep } from "../add-file.js";

const NOW = "2027-03-01T09:00:00.000Z";
const LINK = "https://northwind.example/calls/open-tools/guide%20v2.pdf";
const REF = "attachment://v1:guide";

function standIn(failAt?: AddFileStep) {
  const sent: Action[] = [];
  const steps: AddFileStep[] = [];
  let uploads = 0;
  let ids = 0;
  const offline = { ok: false, problem: { kind: "OFFLINE", message: "Off." } };
  const ports: AddFilePorts = {
    upload: () => {
      uploads += 1;
      return Promise.resolve(
        failAt === "UPLOAD"
          ? (offline as ServerResult<never>)
          : { ok: true, value: { ref: REF, mimeType: "application/pdf" } },
      );
    },
    writeCall: (_callId, actions) => {
      const step = steps.at(-1);
      if (step === failAt) {
        return Promise.resolve(offline as ServerResult<never>);
      }
      sent.push(...actions);
      return Promise.resolve({ ok: true, value: undefined });
    },
    newId: () => `file-${(ids += 1)}`,
    onStep: (step) => steps.push(step),
  };
  return { ports, sent, steps, uploads: () => uploads };
}

const guide = () =>
  new File(["guide"], "guide.pdf", { type: "application/pdf" });

describe("adding a file to a call", () => {
  it("adds a linked file under its own name, without asking for a reading", async () => {
    const { ports, sent } = standIn();
    const result = await addFiles(
      "call-1",
      { link: LINK, files: [], askReading: false, now: NOW },
      ports,
      NO_FILE_PROGRESS,
      nameOfLink(LINK),
    );
    expect(result.ok).toBe(true);
    expect(sent).toHaveLength(1);
    expect(sent[0]?.input).toEqual({
      id: "file-1",
      name: "guide v2.pdf",
      url: LINK,
    });
  });

  it("uploads a file, adds it and asks for a reading the real call takes", async () => {
    const { ports, sent, steps } = standIn();
    const result = await addFiles(
      "call-1",
      { link: null, files: [guide()], askReading: true, now: NOW },
      ports,
    );
    expect(result).toEqual({
      ok: true,
      progress: {
        copies: { "guide.pdf|5": REF },
        added: ["guide.pdf|5"],
        linkAdded: false,
        readingAsked: true,
      },
    });
    expect(steps).toEqual(["UPLOAD", "ADD_FILE", "ASK_READING"]);
    let document = GrantCall.utils.createDocument();
    for (const action of sent) {
      document = GrantCall.reducer(document, action);
      expect(document.operations.global.at(-1)?.error).toBeFalsy();
    }
    expect(document.state.global.files[0]).toMatchObject({
      name: "guide.pdf",
      copy: REF,
    });
    expect(document.state.global.readAskedAt).toBe(NOW);
  });

  it("goes on from a failed step without sending the file twice", async () => {
    const first = standIn("ASK_READING");
    const failed = await addFiles(
      "call-1",
      { link: LINK, files: [guide()], askReading: true, now: NOW },
      first.ports,
    );
    expect(failed).toMatchObject({ ok: false, step: "ASK_READING" });
    if (failed.ok) return;

    const again = standIn();
    const result = await addFiles(
      "call-1",
      { link: LINK, files: [guide()], askReading: true, now: NOW },
      again.ports,
      failed.progress,
    );
    expect(result.ok).toBe(true);
    expect(again.uploads()).toBe(0);
    expect(again.sent.map((action) => action.type)).toEqual([
      "REQUEST_READING",
    ]);
  });

  it("stops at an upload that fails, with nothing added", async () => {
    const { ports, sent } = standIn("UPLOAD");
    const result = await addFiles(
      "call-1",
      { link: null, files: [guide()], askReading: true, now: NOW },
      ports,
    );
    expect(result).toMatchObject({ ok: false, step: "UPLOAD" });
    expect(sent).toEqual([]);
  });

  it("keeps a link it can't take apart as the name, and offers zip files", () => {
    expect(nameOfLink("not a link")).toBe("not a link");
    expect(nameOfLink("https://northwind.example/")).toBe(
      "https://northwind.example/",
    );
    expect(CALL_FILE_TYPES.split(",")).toEqual(
      expect.arrayContaining([".zip", ".md", ".csv"]),
    );
  });

  it("uploads and adds several files, reports each one's progress, and asks for one reading", async () => {
    const { ports, sent } = standIn();
    const heard: string[] = [];
    let uploads = 0;
    ports.upload = (_file, _callId, onProgress) => {
      uploads += 1;
      onProgress?.(50);
      return Promise.resolve({
        ok: true,
        value: { ref: `${REF}-${uploads}`, mimeType: "application/pdf" },
      });
    };
    ports.onProgress = (name, percent) => heard.push(`${name} ${percent}`);
    const annex = new File(["annex text"], "annex.md", {
      type: "text/markdown",
    });
    const result = await addFiles(
      "call-1",
      { link: null, files: [guide(), annex], askReading: true, now: NOW },
      ports,
    );
    expect(result.ok).toBe(true);
    expect(heard).toEqual([
      "guide.pdf 50",
      "guide.pdf 100",
      "annex.md 50",
      "annex.md 100",
    ]);
    expect(sent.map((action) => action.type)).toEqual([
      "ADD_CALL_FILE",
      "ADD_CALL_FILE",
      "REQUEST_READING",
    ]);
    expect(
      sent.map((action) => (action.input as { name?: string }).name),
    ).toEqual(["guide.pdf", "annex.md", undefined]);
  });

  it("goes on after the second of two uploads failed, without sending the first again", async () => {
    let calls = 0;
    const first = standIn();
    first.ports.upload = () => {
      calls += 1;
      return Promise.resolve(
        calls === 2
          ? {
              ok: false,
              problem: { kind: "OFFLINE", message: "Off." },
            }
          : { ok: true, value: { ref: REF, mimeType: "application/pdf" } },
      );
    };
    const two = [guide(), new File(["b"], "budget.csv", { type: "text/csv" })];
    const failed = await addFiles(
      "call-1",
      { link: null, files: two, askReading: false, now: NOW },
      first.ports,
    );
    expect(failed).toMatchObject({ ok: false, step: "UPLOAD" });
    if (failed.ok) return;
    expect(fileStarted(failed.progress)).toBe(true);

    const again = standIn();
    const result = await addFiles(
      "call-1",
      { link: null, files: two, askReading: false, now: NOW },
      again.ports,
      failed.progress,
    );
    expect(result.ok).toBe(true);
    expect(again.uploads()).toBe(1);
    expect(again.sent).toHaveLength(2);
    expect(fileStarted(NO_FILE_PROGRESS)).toBe(false);
  });
});
