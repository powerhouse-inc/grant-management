import { describe, expect, it } from "vitest";
import { formatDispatchError, formatDispatchErrors } from "../errors.js";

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
