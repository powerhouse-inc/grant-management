# 0040. Ranking compares calls in English

Status: accepted
Date: 2026-12-18

## Context

Suggest ranks calls for each company by code first: the words a call's title, summary and programme share with what the company does and the projects it has done. A model then adjusts the best forty for each company. The calls come from sources in many languages. A call in Slovenian, German or French shares no words with a company described in English, so code scored it at the bottom, it rarely reached the model, and once ranked it was never ranked again unless its dates or items changed. Feedback 02 asks that a call in any language that fits be found as readily as one in English (FR-27).

## Decision

A new job, Translate, runs in the morning workflow between fetching files and Suggest. For each drive where suggesting is on:

- It sends a model the title and summary of each live call that doesn't read as English, ten calls to a request, soonest deadline first, at most sixty a run. A call kept from models is never sent. The model names the language and translates; it doesn't summarise.
- It sends what each company does and the projects it has done, when they don't read as English, through the same rule as every other request: only facts and projects resting on sources a model may read.
- The English is stored on the call (`english`, by `SET_CALL_ENGLISH`) and on the company (`english`, by `SET_COMPANY_ENGLISH`), with a fingerprint of the words it translates. When those words change, the translation no longer counts, and the next run asks again. A model's answer that a text is English already is stored too, so a text is asked about once.

Code decides only the clear case: a text of six words or more, of which at least a tenth are English words that carry no meaning of their own and at most half as many are such words of another language or carry accents, reads as English and isn't sent. Anything else goes to the model.

Ranking compares the words of both sides in their own language and in English, so two texts in one language still match each other. A fit records whether it used the call's English. A call whose English arrived after it was ranked is ranked again.

The English is for code alone. No screen shows it and no model is sent it. The chat reads a company's English as withheld, since it can keep the words of a fact that was later kept from models. Spending is recorded as for any request; a translation is not AI in an application, so nothing is logged on one.

## Consequences

- Calls in other languages compete for the same forty places on equal words. The cost is one request for every ten new calls that aren't in English, and one for each company described in another language, once.
- A text the check can't tell, such as a short title, costs one request the first time.
- A call kept from models keeps its old ranking.
- The model's draft of an application still writes in the call's language. Translate doesn't touch the call's own fields, so the screens show the call as the funder wrote it.
