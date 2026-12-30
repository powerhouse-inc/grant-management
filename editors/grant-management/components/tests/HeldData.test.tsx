import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { GrantCall } from "document-models/grant-call";
import { CallScreen } from "../call/CallScreen.js";
import { keepAnswer, keptAnswer } from "../../lib/use-grants.js";
import type { ServerResult } from "../../lib/server.js";

const [TITLE, CALL, REASON] = ["Example Fund 2030", "call-1", "No."];
const [OFFLINE, FORBIDDEN] = ["OFFLINE", "FORBIDDEN"] as const;
const held = vi.hoisted(() => [undefined as unknown]);

vi.mock("@powerhousedao/reactor-browser", async (original) => ({
  ...(await original<object>()),
  useRenownAuth: () => ({}),
}));
vi.mock("../data/driveData.js", async (original) => ({
  ...(await original<object>()),
  useHeldCall: () => held[0],
  useRecordRevision: () => undefined,
}));

it("names the call the open drive holds while the server is asked about it", () => {
  const props = { callId: CALL, driveId: CALL, onBack: () => undefined };
  const show = () =>
    renderToStaticMarkup(
      <CallScreen {...(props as ComponentProps<typeof CallScreen>)} />,
    );
  expect(show()).not.toContain(TITLE);
  const { state } = GrantCall.utils.createDocument();
  held[0] = { ...state.global, title: TITLE };
  expect(show()).toContain(TITLE);
});

it("keeps the last answer while offline, and forgets it when the server refuses", () => {
  const failed = (kind: typeof OFFLINE | typeof FORBIDDEN) =>
    ({ ok: false, problem: { kind, message: REASON } }) as ServerResult<string>;
  keepAnswer(CALL, { ok: true, value: TITLE });
  keepAnswer(CALL, failed(OFFLINE));
  expect(keptAnswer(CALL)).toBe(TITLE);
  keepAnswer(CALL, failed(FORBIDDEN));
  expect(keptAnswer(CALL)).toBeUndefined();
});
