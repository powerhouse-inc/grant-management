# 0031. A call can set its funding rate by company size

Status: accepted
Date: 2026-12-18

## Context

Many calls, state-aid calls above all, don't have one funding rate. They set the most the funder pays by company size, such as "large companies up to 25%, medium-sized up to 35%, micro and small up to 45% of eligible costs". A reading asked for one `fundingRate`, found none, and the Call screen showed our own share as "Not known yet" with nothing to say why.

## Decision

- **The model.** Grant Call keeps an optional `fundingRatesBySize`: a list of `{ size, rate, source }`, one per size. `size` is `MICRO`, `SMALL`, `MEDIUM` or `LARGE`, the values of a company's `SIZE` fact; `rate` is a percentage; `source` is a quote, as for every proven detail. A rate must be from 0 to 100 (`InvalidRate`), a size may appear once (`DuplicateSize`), and the quote must have words (`MissingWords`). `fundingRate` stays for a call with one rate, and wins when both are set.
- **Who sets it.** `recordReading` replaces the rates on every reading, and `failReading` replaces them when it gives them, as for `conflicts`. A person sets them through `correctDetails`; the name goes in `setByPerson`, and a later reading leaves them alone, as for `fundingRate`. `correctDetails` takes unsigned actions, like every detail of a call (the call has no people list, ADR 0005), so no signature check was added.
- **The job.** Read call asks for `fundingRatesBySize`, one entry per size, and tells the model to give each size its own entry when one sentence covers several, with the same value and the same words. `fundingRate` is then null. Each quote must be on its page, as for the other quoted numbers. Across parts each size is merged as a detail of its own: the first proven rate wins, and a later different one is a conflict named `fundingRatesBySize.SMALL` (ADR 0030), worded "the funding rate for small companies" with "up to".
- **The rate that holds.** `fundingRateFor` (`kit/rules/funding-rate.ts`) gives the call's one rate, else the rate for the company's `SIZE` fact, else says the size isn't known or the call sets no rate for it. The Call screen's own share, the Application screen's budget sums and the application checks all use it, with the company the call or application is considered for.
- **The words.** These are maximum rates, so the screens say "up to", and our own share at that rate is the least we pay ("we pay at least the other 55%").

## UI: three layouts compared

- **Rates in the summary rail, under the sums** (chosen): the person looks at "Our own share" and finds the reason and the rates right below it. When the company's size isn't set, an amber notice says so in one sentence and offers "Set the company's size", which opens the Company screen, where the size is set and confirmed. The rates follow as a short list, smallest size first, each "up to 45%", with the company's own size in bold and marked "Our size".
- **A notice in step 1, Check the call**: near the other reading notices, but it parts the reason from the "Not known yet" it explains, and step 1 is about checking the call, not the company.
- **A size picker in the rail**: the quickest way to a figure, but it makes a second place to say a company's size, beside the fact on the Company screen that a person confirms.

The rail is a column beside the steps on a desktop and comes first, above them, on a phone, so the notice is seen before step 1; the list is one row per size with the rate at the end of the row, so it fits 320 px, and the badge wraps under the name when it must. It uses the amber callout, the slate badge and `--gm-*` tokens only, so it holds in light and dark. "Correct details" gets a fieldset with one field per size; the funder's words (file, page, exact words) appear only once a rate is new or changed, and an unchanged rate keeps its quote.

## Consequences

- No new model version: `fundingRatesBySize` and the new inputs are optional, so a call not read since reads as having no rates by size.
- The calls list, Now and the ranking still use `fundingRate` only.
- A call that gives rates by other measures, such as region or project type, still has no rate a screen can use; a person enters the one that holds as the funding rate.
