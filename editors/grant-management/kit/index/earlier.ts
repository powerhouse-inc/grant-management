/**
 * What earlier applications tell about a call: our decisions on the same
 * programme, and the lessons from results of the same funder. Also the one
 * place a call's fit loses its score before it reaches a screen.
 */

const same = (a: string | null | undefined, b: string | null | undefined) =>
  a != null && b != null && a.trim().toLowerCase() === b.trim().toLowerCase();

export type EarlierCall = {
  id: string;
  title?: string | null;
  funder?: string | null;
  programme?: string | null;
  requirements?: { id: string; number: string; text: string; kind: string }[];
  criteria?: { id: string; number: string; name: string }[];
};

export type EarlierApplication = {
  id: string;
  callId?: string | null;
  companyId?: string | null;
  stage: string;
  decision?: { go: boolean; reason: string; at: string } | null;
  missedWhy?: string | null;
  submission?: { at: string } | null;
  result?: {
    funded: boolean;
    reason?: string | null;
    decidedOn: string;
  } | null;
  lessons?: {
    id: string;
    text: string;
    requirementId?: string | null;
    criterionId?: string | null;
  }[];
};

export type EarlierDecision = {
  applicationId: string;
  callId: string | null;
  callTitle: string | null;
  companyId: string | null;
  stage: string;
  go: boolean | null;
  reason: string | null;
  decidedAt: string | null;
  missedWhy: string | null;
  submittedAt: string | null;
  funded: boolean | null;
  resultReason: string | null;
  resultOn: string | null;
};

/**
 * Our applications to this call, or to calls of its programme, that got as
 * far as a decision, a missed deadline or a result. The newest first. A call
 * without a programme still shows what we decided on it before.
 */
export function earlierDecisions(input: {
  callId?: string | null;
  programme: string | null | undefined;
  applications: EarlierApplication[];
  calls: EarlierCall[];
}): EarlierDecision[] {
  const calls = new Map(input.calls.map((call) => [call.id, call]));
  const found: EarlierDecision[] = [];
  for (const application of input.applications) {
    const call = calls.get(application.callId ?? "");
    if (call === undefined) continue;
    if (call.id !== input.callId && !same(call.programme, input.programme))
      continue;
    const decision = application.decision ?? null;
    const result = application.result ?? null;
    const missedWhy = application.missedWhy ?? null;
    if (decision === null && result === null && application.stage !== "MISSED")
      continue;
    found.push({
      applicationId: application.id,
      callId: call.id,
      callTitle: call.title ?? null,
      companyId: application.companyId ?? null,
      stage: application.stage,
      go: decision?.go ?? null,
      reason: decision?.reason ?? null,
      decidedAt: decision?.at ?? null,
      missedWhy,
      submittedAt: application.submission?.at ?? null,
      funded: result?.funded ?? null,
      resultReason: result?.reason ?? null,
      resultOn: result?.decidedOn ?? null,
    });
  }
  const when = (each: EarlierDecision) =>
    each.resultOn ?? each.submittedAt ?? each.decidedAt ?? "";
  return found.sort(
    (a, b) =>
      when(b).localeCompare(when(a)) ||
      a.applicationId.localeCompare(b.applicationId),
  );
}

export type Lesson = {
  id: string;
  text: string;
  applicationId: string;
  callId: string | null;
  callTitle: string | null;
  funder: string | null;
  programme: string | null;
  requirementId: string | null;
  requirementNumber: string | null;
  requirementText: string | null;
  requirementKind: string | null;
  criterionId: string | null;
  criterionNumber: string | null;
  criterionName: string | null;
  funded: boolean | null;
  decidedOn: string | null;
};

/**
 * The lessons of our applications, with the item of the call each one is
 * about. With a funder, only that funder's. The newest result first.
 */
export function lessonsOf(input: {
  funder?: string | null;
  applications: EarlierApplication[];
  calls: EarlierCall[];
}): Lesson[] {
  const calls = new Map(input.calls.map((call) => [call.id, call]));
  const wanted = (input.funder ?? "").trim();
  const found: Lesson[] = [];
  for (const application of input.applications) {
    const call = calls.get(application.callId ?? "");
    if (wanted !== "" && !same(call?.funder, wanted)) continue;
    for (const lesson of application.lessons ?? []) {
      const requirement = call?.requirements?.find(
        (each) => each.id === lesson.requirementId,
      );
      const criterion = call?.criteria?.find(
        (each) => each.id === lesson.criterionId,
      );
      found.push({
        id: lesson.id,
        text: lesson.text,
        applicationId: application.id,
        callId: call?.id ?? application.callId ?? null,
        callTitle: call?.title ?? null,
        funder: call?.funder ?? null,
        programme: call?.programme ?? null,
        requirementId: lesson.requirementId ?? null,
        requirementNumber: requirement?.number ?? null,
        requirementText: requirement?.text ?? null,
        requirementKind: requirement?.kind ?? null,
        criterionId: lesson.criterionId ?? null,
        criterionNumber: criterion?.number ?? null,
        criterionName: criterion?.name ?? null,
        funded: application.result?.funded ?? null,
        decidedOn: application.result?.decidedOn ?? null,
      });
    }
  }
  return found.sort(
    (a, b) =>
      (b.decidedOn ?? "").localeCompare(a.decidedOn ?? "") ||
      a.id.localeCompare(b.id),
  );
}

export type ShownFit = {
  companyId: string;
  fits: boolean;
  because: string;
  callVersion: number;
};

/** A call's fits as a screen may see them: the score is gone. */
export function shownFits(
  fits:
    | {
        companyId: string;
        fits: boolean;
        because: string;
        callVersion: number;
      }[]
    | null
    | undefined,
): ShownFit[] {
  return (fits ?? []).map((fit) => ({
    companyId: fit.companyId,
    fits: fit.fits,
    because: fit.because,
    callVersion: fit.callVersion,
  }));
}

/** A call's state as a screen may see it: every fit without its score. */
export function withoutScores<State extends { fits?: unknown }>(
  state: State,
): Omit<State, "fits"> & { fits: ShownFit[] } {
  return {
    ...state,
    fits: shownFits(state.fits as Parameters<typeof shownFits>[0]),
  };
}
