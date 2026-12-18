# 0035. A morning job fails one thing at a time, and keeps track of what it deleted

Status: accepted
Date: 2026-12-18

## Context

Clean up, Suggest, Remind and Results run every morning over every grants drive. Review found four ways they damaged stored data or stopped short.

- Clean up deleted a personal file, then asked the server to erase it, and wrote the admin's reminder only when the ask failed. A step cut off between the delete and the answer, or a reminder that couldn't be written, left a deleted file that nobody would ever erase.
- Suggest created an application and then tied it to its call. A failure between the two left an empty application. The next run didn't see it as taken and made another, every day.
- Any server error in Remind, Suggest or Results ended the whole job: one bad document meant no mail, no suggestions or no results for any drive. Remind also kept no record of a mail, so a run repeated the same day mailed twice.
- Remind marked an application missed by the deadline the application held. That deadline moves only when the application is refreshed. When the call moved its cut-off later and the morning refresh failed, the application was marked missed, and reopening it empties the decider's go.

## Decision

- **Each document is worked on its own.** A server error stops only the drive, file, call, application or source it touches. The job goes on and lists what failed (`failed` in Clean up, Remind and Results, `failures` in Suggest). A refusal by the reducer, which means a person acted a moment ago, is not a failure. A drive list that can't be read still fails the step, before anything is written.
- **Clean up writes the reminder first.** It records the pending erasure with `asking: true`, then deletes, then asks the server. Only the server's confirmation takes the record back, with the job operation `finishErasureAsk`, which removes a record only while it is still asking. A failed ask turns it into an admin's reminder with the reason. A delete whose answer was lost keeps it unless the file is still there. The next run drops a reminder whose file was never deleted, and keeps one whose file is gone: nobody knows whether it was erased. A reminder the job turned over to an admin goes only by a decider's `confirmErasure`.
- **Suggest finishes what it started.** Before creating an application it reuses one with no call, no company and no people whose name is the one Suggest gives (the call's title). A person's application also names the company, so it is never taken over.
- **Remind prepares one mail a day for a drive.** After all mails are prepared, it records the day on the drive's settings with `recordReminder` (`remindedOn`, midnight UTC of the day in our zone). A run that finds today's day prepares none. If the day can't be recorded the mail still goes.
- **Remind marks missed only when the call agrees.** It reads the call and picks its cut-off the way a refresh does. Both the application's and the call's deadline must have passed. A call with no cut-off left marks nothing. When the call is gone, the application's own deadline decides, as before.
- **Results keeps a fuller list.** Past awards aren't replaced on a day when one of the drive's lists of winners that the job can read failed. What a list gave is used even when its check can't be recorded.

## Consequences

- Grant Settings gains two optional fields, `PendingErasure.asking` and `remindedOn`, an optional `asking` input on `recordErasureNeeded`, and two job operations. Stored operations replay as before: a record without `asking` is unchanged, and a second record still changes nothing unless the first was asking.
- A day's mail is lost if the step fails after recording the day and before the mail step sends it. Mailing twice is the worse failure.
- A missed deadline is marked a day late when the call moved its cut-off earlier and the application wasn't refreshed yet.
- Remind still mails a draft or review request left open on a closed application every day (`needsPerson` counts it whatever the stage). That is the Now screen's rule, not Remind's, and is left to it.
