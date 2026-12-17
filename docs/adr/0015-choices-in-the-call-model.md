# 0015. Choices in the Call model where the specification is silent

Status: accepted
Date: 2026-12-17

## Context

The specification gives the Call model's state, operations and rules. Building it showed places where it says nothing, or where two of its rules pull apart. Its open points went to the product owner, who took the recommended option on each. This record now states every choice as decided.

## Decision

**The rule on AI**

- **A job's ban always wins.** A person's rule holds against a job's allowed, must-disclose and not-stated, as every field a person set does. A ban is the one exception: when a job reads one, it replaces a person's weaker rule. Why: the promise that a funder's ban can't be bypassed weighs more than "a person's work wins". A ban that waits for a person to notice it can be missed.
- **The rule is then the job's.** The ban is stored with the job's quote, the call's version goes up, and `aiRule` leaves `setByPerson`. The mark keeps meaning "a person set this value".
- **A person's ban stays the person's.** A job that reads any rule, a ban too, changes nothing, so the person's quote stays.
- **A person can set the rule back** with `correctDetails`, because a reading can be wrong. It holds until a job reads a ban again. Setting the call's rule back opens no application: an application's own rule stays banned until a decider changes it, and `askModel` reads both.

**Dates**

- **A person can add a date** with `addDate`: an id, the kind, the time, whether the time of day is known, the time zone and an optional quote. It is marked `corrected`, so no reading overwrites it, and it raises the call's version. An id a date already has is refused. Why: a call added by hand whose reading fails would otherwise have no way to get a deadline.
- **`addDate` takes no `gone`.** A date starts as given by the call. A person marks it gone with `correctDate`.
- **Correcting a date the call lacks is refused** with `DateNotFound`. Why: a silent no-op hid a wrong id from the screen that sent it.

**Files**

- **An unchanged file asks for no new reading,** but its copy time, pages and problem are still recorded, because an uploaded file gets its pages later than its copy. A file's first copy on a call already read does ask for a new reading.
- **A fetch leaves a trace until it is done.** `requestFetch` stores its time in `fetchAskedAt` and the ids of the files that have a link in `fetchWaitsFor`. Each `setFileCopy` takes its file off that list, whether it brings a copy, a problem or nothing new. When the list is empty, `fetchAskedAt` is emptied.
  - A file added after the request isn't waited for. Asking again starts the wait over with every file that has a link.
  - A screen reads it so: `fetchAskedAt` set means a fetch is running. Older than an hour, it didn't finish, and `fetchWaitsFor` names the files that never answered.
  - Why a list and not "the first answer closes it": a fetch that stalls on its second file would look finished.
  - Why not compare times: the request's time comes from a person's clock and the answer's from the server's.
  - The files processor must therefore report every file that has a link when a fetch is asked for, changed or not.

**Readings**

- **A reading closes only the request it answers.** `recordReading` and `failReading` take an optional `askedAt`: the `readAskedAt` the job saw when it started. If the call's `readAskedAt` is another time by then, a newer request replaced it, and it stays, so the call is read again. Without `askedAt`, any request is closed, as before.
- **The two times are compared for a difference, not for order.** A request made later can carry an earlier time, because a person's clock and the server's differ.

**Items and details**

- **Ids are unique across conditions, requirements and criteria,** because a person corrects an item by id alone. A repeated id is refused.
- **A person can't give two items of one list the same number,** and can't store an item without quoted words. The specification lists these errors only for a reading.
- **Null empties a field and a field left out is unchanged** in a person's corrections. A job's missing field is left alone, so a job can't empty a field.
- **A range is refused** when the minimum is above the maximum or an amount is negative. The funding rate is a percentage: 70 means 70%.
- **Any difference in an item counts as a change,** its quoted words and page included. A re-reading that quotes slightly different words reopens the rows that depend on the item.
- **A condition can test the balance sheet total.** The company keeps `BALANCE_SHEET_TOTAL` as a fact, and calls set limits on it, such as the EU's small-company ceiling. The specification's `TestedFact` leaves it out, so a condition on it could only be judged by a person or a model. It is added as a number tested by year, like turnover. A call stored before has no such test, so nothing changes for it. The company's other facts left out (name, tax and registration numbers, the PIC, the address and `OTHER`) identify the company and are no condition's test.

## Consequences

- If a person corrects an item's number and a later reading returns the old number, the reading adds it as a new item.
- A person who sets back a ban that was read wrongly sees it return when the next reading finds the ban again. The reducer can't tell a repeated wrong reading from a new ban, and it errs towards the ban.
- The reading job must pass `askedAt`. A job that leaves it out can still close a request made while it was reading.
- A different copy that arrives during a call's first reading asks for no new reading, because the call isn't read yet. The reading job starts only once every file has arrived or failed, so this is rare.
- The reducer checks nobody on a call (ADR 0005). `addDate` is a person's operation, so it must stay off the piece's list of job operations.
