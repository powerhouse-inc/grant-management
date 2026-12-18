# 0042. The EU portal as it really answers

Status: accepted
Date: 2026-12-18
Amends: [0018](0018-the-grants-piece.md) (the EU portal's answer), [0028](0028-a-call-page-brings-its-documents.md) (what a call's page is)

## Context

The EU portal reader was run against the live search API for the first time. It read 1,146 calls from 1,229 results in 8 seconds, and the answer showed three faults.

- **Cascade calls lost their identity.** A cascade funding call (type 8, 162 results) is a call an EU-funded project runs with money it got for that. Its `identifier`, `title` and `ccm2Id` are those of the EU topic the project was funded under: 86 values across 162 calls. The reader keyed calls on `identifier`, so calls of different projects became one, and Watch wrote one over another from day to day. The call's own number is `callccm2Id`: 162 values for 162 results, never missing, and the number in its `reference` (`<number>COMPETITIVE_CALLen`). Its own name is `caName`; `callTitle` and `summary` cut it short. `projectAcronym` and `projectName` name the project, and `description` and `furtherInformation` hold the call's text as HTML. Its `url` is either a portal link with its EU topic's number, which its sister calls share (93), or a data address that answers 404 (69).
- **Ranking saw only a title.** A topic's (type 1) `summary` repeats its title in 1,049 of 1,067 results. Its text is in `descriptionByte` (459 of them).
- **A topic couldn't be read.** Its only file is its portal page, an app shell with 289 characters of visible text, so the files processor stored "no text" and a person had to add files by hand. The page builds its text from `data/topicDetails/<topic id in lower case>.json`, which answers `{ TopicDetails: { title, identifier, callTitle, callIdentifier, frameworkProgramme, actions, budgetOverviewJSONItem, description, conditions, supportInfo, sepTemplate, links, ... } }`. For a cascade call there is no such file: the data address answers 404, the call details API wants a sign-in (401), and the search API refuses a GET (405).

## Decision

**A cascade call is known by its own number.**

- Its id is `CASCADE-<callccm2Id>`, or the number in its reference when the field is missing; without either it is left out. The prefix says what it is and keeps it apart from a topic id, which Results compares with CORDIS topics. The reference itself carries a language (`en`), which would give the call another id if the portal ever listed it in another language. `ccm2Id` is not the call's: it is its EU topic's.
- Its title is `caName`, else `callTitle`, else `summary`. Its link is the portal's page for its number, `competitive-calls-cs/<callccm2Id>`: a link that sister calls share can't be any one call's page. That page is an app shell too, so the link was not checked against what it shows.
- **Funder: the project** that runs the call and pays: its acronym, with its name in brackets when the name has at most 80 characters, such as "NH-XY (National Hub of Exampleland)". The project publishes the call and decides on it, which is what a funder is. Results reads only CORDIS, which lists the European Commission's winners and not a project's, so it leaves these calls alone; lessons are kept per project.
- **Programme: the EU topic's title.** It is the scheme the call belongs to: a project's later rounds share it, and so do other projects' calls under the same topic. So Now's last no-go and the Call screen's earlier decisions find sister calls. The framework programme (Horizon Europe, Digital Europe) is too wide: every no-go would follow every call. The call's own short title matches no other call.
- A topic keeps the European Commission as its funder, its `callTitle` as its programme and its topic id.

**One call, one listing.** Results with the same id are merged: the first one's details, every deadline, the earliest opening, and open when any of them says open. The live answer lists one topic twice with different deadlines.

**Every call gets a summary from its own text.** A topic's comes from `descriptionByte`, a cascade call's from `description`, else `furtherInformation`. The HTML is read as a web page is, put on one line, and cut at a word to at most 1,500 characters with "…": that is what Suggest sends a model, and Translate takes up to 3,000. Without that text, the result's own `summary` is used unless it repeats or cuts short the title; else there is none. `topicConditions` is not used: it is mostly the same general rules in every topic, and its words would make many calls share words with every company. A text field of an odd shape loses its text, never its call. A changed shape of the core fields still shows as a failed source.

**A call held under its old id moves.** The reader gives each cascade call `formerly`: the id, link and summary the reader before this decision gave it. Watch takes up a held call of the same source under that id when its link picks out one listed call, or, where several listed calls had that link, its summary does. It moves the call with `setCallDetails({ externalId })`, an operation it already sends, and then brings it in step, so the new title is recorded as a change and its applications are refreshed. A move that fails is tried again the next morning, and until then neither call is made or closed. A held call nothing picks out is closed once no longer listed, as before, and each listed call gets its own. No model change.

**A topic is read from its JSON.** When a call's file links to a topic's portal page, the files processor fetches the topic's JSON instead (`topicDataLink`), through the same address checks, size cap and timeout. The file keeps the page's link, for a person to open. The JSON is read as text (`topicText`): a head with the title, topic id, call, programme, type of action, opening day, deadlines and this topic's budget lines (not the call's other topics'), then the description, the conditions and the submission notes, each read as a web page is. The support links are left out: they are the same in every topic. The pages hold exactly the words the model is sent, so the quote check works as for any file. A JSON of any other shape is read as plain text, as before. No documents are added from it: the work programme and its annexes, which the conditions link to, are long and general. A person adds one when it matters.

**A cascade call can't be read automatically.** There is no public page or file with its text. Its summary now carries the start of it, for ranking. A person adds the project's own call page or documents, which its description usually links to.

## Consequences

- In the live answer of 18 December 2026: 1,228 calls, each with an id of its own (1,066 topics and 162 cascade calls), and 605 of them with a summary longer than their title (458 topics, 147 cascade calls). About 600 topics have no text in the search answer and so no summary; their reading still gets the JSON.
- The first run after this change moves each cascade call Watch made before that it can pick out, records its new title, and writes its new funder, programme, link and summary. Summaries change for about 600 calls, so Translate checks them again; English text is told by code, without a model.
- A call whose page was fetched as an app shell gets its text on its next fetch ("Fetch the files", or Watch for a call with an open application). On a call already read, that asks for a new reading (ADR 0033).
- A topic's reading now has about 5,000 to 45,000 characters to send, where it had none.
- A held cascade call whose summary a reading rewrote, and whose link it shared with sister calls, isn't picked out: it is closed and its calls are made anew, as before this change.
- Once a call is read, Watch keeps only its link and status in step with the listing. Its title, funder, programme and summary stay the reading's, so a morning's listing no longer replaces the reading's English summary or records a title change for words the reading wrote.
- `formerly` can go once no call made before this change is left open.
