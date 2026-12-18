import type { Action } from "document-model";
import { describe, expect, it } from "vitest";
import type { ServerProblem, ServerResult } from "../../server.js";
import {
  addCall,
  NO_PROGRESS,
  isCallLink,
  nameOfNewCall,
  type AddCallInput,
  type AddCallPorts,
  type AddCallStep,
} from "../add-call.js";

const NOW = "2026-12-17T09:00:00.000Z";
const LINK = "https://funder.example/calls/green-pilots-2027";
const REF = "attachment://v1:abc123";

const PEOPLE = [
  {
    address: "0x1111111111111111111111111111111111111111",
    name: "Mira Kovač",
    mayDecide: true,
  },
];

const offline: ServerProblem = { kind: "OFFLINE", message: "No connection." };

const ok = <T>(value: T): ServerResult<T> => ({ ok: true, value });

/** Stand-in ports that record every call and fail where the test says. */
function standIn(failAt?: { step: AddCallStep; nth?: number }) {
  const log: string[] = [];
  const steps: AddCallStep[] = [];
  const callWrites: Action[][] = [];
  const applicationWrites: Action[][] = [];
  let ids = 0;
  let callWriteCount = 0;
  const fails = (step: AddCallStep) =>
    failAt?.step === step && steps.at(-1) === step;

  const ports: AddCallPorts = {
    createCall: (name) => {
      log.push(`createCall:${name}`);
      return Promise.resolve(
        fails("CREATE_CALL")
          ? { ok: false, problem: offline }
          : ok({ id: "call-1" }),
      );
    },
    upload: (file, callId) => {
      log.push(`upload:${file.name}:${callId}`);
      return Promise.resolve(
        fails("UPLOAD")
          ? { ok: false, problem: offline }
          : ok({ ref: REF, mimeType: file.type }),
      );
    },
    writeCall: (callId, actions) => {
      callWriteCount += 1;
      log.push(
        `writeCall:${callId}:${actions.map((action) => action.type).join(",")}`,
      );
      const step = steps.at(-1);
      if (
        step !== undefined &&
        fails(step) &&
        (failAt?.nth === undefined || failAt.nth === callWriteCount)
      ) {
        return Promise.resolve({ ok: false, problem: offline });
      }
      callWrites.push(actions);
      return Promise.resolve(ok(undefined));
    },
    createApplication: (name, folderId) => {
      log.push(`createApplication:${name}:${folderId}`);
      return fails("CREATE_APPLICATION")
        ? Promise.reject(new Error("The drive is full."))
        : Promise.resolve("app-1");
    },
    writeApplication: (applicationId, actions) => {
      log.push(
        `writeApplication:${applicationId}:${actions.map((action) => action.type).join(",")}`,
      );
      if (fails("SET_CALL")) {
        return Promise.resolve("Only a listed person may do this.");
      }
      applicationWrites.push(actions);
      return Promise.resolve(null);
    },
    newId: () => `id-${(ids += 1)}`,
    onStep: (step) => steps.push(step),
  };
  return { ports, log, steps, callWrites, applicationWrites };
}

const input = (more: Partial<AddCallInput> = {}): AddCallInput => ({
  link: LINK,
  files: [],
  companyId: "company-1",
  folderId: "folder-1",
  people: PEOPLE,
  now: NOW,
  ...more,
});

const guide = () =>
  new File(["guide"], "Green Pilots guide.pdf", { type: "application/pdf" });

describe("addCall", () => {
  it("adds a call by link: call, file, reading, then the application", async () => {
    const { ports, log, steps, callWrites, applicationWrites } = standIn();
    const result = await addCall(input(), ports);

    expect(result).toEqual({
      ok: true,
      callId: "call-1",
      applicationId: "app-1",
    });
    expect(log).toEqual([
      "createCall:funder.example · green-pilots-2027",
      "writeCall:call-1:CORRECT_DETAILS",
      "writeCall:call-1:ADD_CALL_FILE",
      "writeCall:call-1:REQUEST_READING",
      "createApplication:funder.example · green-pilots-2027:folder-1",
      "writeApplication:app-1:SET_CALL",
    ]);
    expect(steps).toEqual([
      "CREATE_CALL",
      "ADD_FILE",
      "ASK_READING",
      "CREATE_APPLICATION",
      "SET_CALL",
    ]);
    expect(callWrites.map((actions) => actions[0]?.input)).toEqual([
      { url: LINK },
      { id: "id-1", name: LINK, url: LINK },
      { at: NOW },
    ]);
    expect(applicationWrites[0]?.[0]?.input).toEqual({
      callId: "call-1",
      companyId: "company-1",
      role: "ALONE",
      people: PEOPLE,
    });
  });

  it("adds a call by files: [the] file is sent before it is added", async () => {
    const { ports, log, steps, callWrites } = standIn();
    const result = await addCall(
      input({ link: null, files: [guide()] }),
      ports,
    );

    expect(result.ok).toBe(true);
    expect(log).toEqual([
      "createCall:Green Pilots guide",
      "upload:Green Pilots guide.pdf:call-1",
      "writeCall:call-1:ADD_CALL_FILE",
      "writeCall:call-1:REQUEST_READING",
      "createApplication:Green Pilots guide:folder-1",
      "writeApplication:app-1:SET_CALL",
    ]);
    expect(steps).toContain("UPLOAD");
    expect(callWrites[0]?.[0]?.input).toEqual({
      id: "id-1",
      name: "Green Pilots guide.pdf",
      copy: REF,
    });
  });

  it("adds both when a link and a file are given", async () => {
    const { ports, log } = standIn();
    await addCall(input({ files: [guide()] }), ports);
    expect(log.filter((line) => line.startsWith("writeCall"))).toEqual([
      "writeCall:call-1:CORRECT_DETAILS",
      "writeCall:call-1:ADD_CALL_FILE",
      "writeCall:call-1:ADD_CALL_FILE",
      "writeCall:call-1:REQUEST_READING",
    ]);
  });

  it("sends each action in a write of its own, so the server keeps their order", async () => {
    const { ports, callWrites } = standIn();
    await addCall(input({ files: [guide()] }), ports);
    expect(callWrites.every((actions) => actions.length === 1)).toBe(true);
  });

  it("puts the application at the top level when the company has no folder", async () => {
    const { ports, log } = standIn();
    await addCall(input({ folderId: null }), ports);
    expect(log).toContain(
      "createApplication:funder.example · green-pilots-2027:null",
    );
  });

  it("stops when the call can't be created, with nothing made", async () => {
    const { ports, log } = standIn({ step: "CREATE_CALL" });
    const result = await addCall(input(), ports);
    expect(result).toMatchObject({
      ok: false,
      step: "CREATE_CALL",
      problem: offline,
      callId: null,
      applicationId: null,
    });
    expect(log).toHaveLength(1);
  });

  it("stops when the file can't be sent, and says the call exists", async () => {
    const { ports, log } = standIn({ step: "UPLOAD" });
    const result = await addCall(
      input({ link: null, files: [guide()] }),
      ports,
    );
    expect(result).toMatchObject({
      ok: false,
      step: "UPLOAD",
      callId: "call-1",
      applicationId: null,
    });
    expect(log.some((line) => line.startsWith("writeCall"))).toBe(false);
  });

  it.each([1, 2])(
    "stops when write %i of adding the file is refused",
    async (nth) => {
      const { ports, log } = standIn({ step: "ADD_FILE", nth });
      const result = await addCall(input(), ports);
      expect(result).toMatchObject({
        ok: false,
        step: "ADD_FILE",
        callId: "call-1",
      });
      expect(log.some((line) => line.includes("REQUEST_READING"))).toBe(false);
      expect(log.some((line) => line.startsWith("createApplication"))).toBe(
        false,
      );
    },
  );

  it("stops when an uploaded file can't be added to the call", async () => {
    const { ports, log } = standIn({ step: "ADD_FILE" });
    const result = await addCall(
      input({ link: null, files: [guide()] }),
      ports,
    );
    expect(result).toMatchObject({ ok: false, step: "ADD_FILE" });
    expect(log.some((line) => line.includes("REQUEST_READING"))).toBe(false);
  });

  it("stops when the reading can't be asked for, before any application", async () => {
    const { ports, log } = standIn({ step: "ASK_READING" });
    const result = await addCall(input(), ports);
    expect(result).toMatchObject({
      ok: false,
      step: "ASK_READING",
      callId: "call-1",
      applicationId: null,
    });
    expect(log.some((line) => line.startsWith("createApplication"))).toBe(
      false,
    );
  });

  it("stops when the application can't be created, and gives the reason", async () => {
    const { ports } = standIn({ step: "CREATE_APPLICATION" });
    const result = await addCall(input(), ports);
    expect(result).toMatchObject({
      ok: false,
      step: "CREATE_APPLICATION",
      problem: { kind: "OTHER", message: "The drive is full." },
      callId: "call-1",
      applicationId: null,
    });
  });

  it("says both documents exist when tying them together is refused", async () => {
    const { ports } = standIn({ step: "SET_CALL" });
    const result = await addCall(input(), ports);
    expect(result).toMatchObject({
      ok: false,
      step: "SET_CALL",
      problem: {
        kind: "REJECTED",
        message: "Only a listed person may do this.",
      },
      callId: "call-1",
      applicationId: "app-1",
    });
  });

  it.each([
    [
      "UPLOAD",
      [
        "upload",
        "ADD_CALL_FILE",
        "ADD_CALL_FILE",
        "REQUEST_READING",
        "createApplication",
      ],
    ],
    [
      "ADD_FILE",
      [
        "ADD_CALL_FILE",
        "ADD_CALL_FILE",
        "REQUEST_READING",
        "createApplication",
      ],
    ],
    ["ASK_READING", ["REQUEST_READING", "createApplication"]],
    ["CREATE_APPLICATION", ["createApplication"]],
    ["SET_CALL", []],
  ] as const)(
    "goes on after a failed %s with the call already made, never a second call",
    async (step, again) => {
      const first = standIn({ step, nth: step === "ADD_FILE" ? 2 : undefined });
      const failed = await addCall(input({ files: [guide()] }), first.ports);
      if (failed.ok) throw new Error("It should have failed.");
      expect(failed.callId).toBe("call-1");

      const retry = standIn();
      const result = await addCall(
        input({ files: [guide()] }),
        retry.ports,
        failed.progress,
      );
      expect(result).toEqual({
        ok: true,
        callId: "call-1",
        applicationId: failed.applicationId ?? "app-1",
      });
      const sent = retry.log
        .filter((line) => !line.startsWith("writeApplication"))
        .map((line) =>
          line.startsWith("writeCall")
            ? (line.split(":").at(-1) ?? "")
            : (line.split(":")[0] ?? ""),
        );
      expect(sent).toEqual(again);
      expect(retry.log.some((line) => line.startsWith("createCall"))).toBe(
        false,
      );
      expect(retry.log.at(-1)).toBe("writeApplication:app-1:SET_CALL");
    },
  );

  it("starts from nothing when no progress is given", async () => {
    const { ports, log } = standIn();
    await addCall(input(), ports, NO_PROGRESS);
    expect(log[0]).toBe("createCall:funder.example · green-pilots-2027");
  });

  it("works without anyone listening to the steps", async () => {
    const { ports } = standIn();
    const result = await addCall(input(), { ...ports, onStep: undefined });
    expect(result.ok).toBe(true);
  });
});

describe("nameOfNewCall", () => {
  it("takes a file's name without its ending", () => {
    expect(nameOfNewCall({ link: LINK, files: [guide()] })).toBe(
      "Green Pilots guide",
    );
  });

  it("takes the host and the last part of a link", () => {
    expect(nameOfNewCall({ link: LINK, files: [] })).toBe(
      "funder.example · green-pilots-2027",
    );
    expect(nameOfNewCall({ link: "https://funder.example/", files: [] })).toBe(
      "funder.example",
    );
    expect(
      nameOfNewCall({ link: "https://funder.example/a%20call", files: [] }),
    ).toBe("funder.example · a call");
  });

  it("keeps what it can't read as it is", () => {
    expect(nameOfNewCall({ link: "not a link", files: [] })).toBe("not a link");
    expect(nameOfNewCall({ link: null, files: [] })).toBe("");
  });
});

describe("isCallLink", () => {
  it("takes web links and nothing else", () => {
    expect(isCallLink(LINK)).toBe(true);
    expect(isCallLink(" http://funder.example/call ")).toBe(true);
    expect(isCallLink("ftp://funder.example/call")).toBe(false);
    expect(isCallLink("javascript:alert(1)")).toBe(false);
    expect(isCallLink("funder.example/call")).toBe(false);
    expect(isCallLink("")).toBe(false);
  });
});
