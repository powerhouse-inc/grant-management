# Remaining work

What is left before the team can run Grant Management on real
applications, as of version 0.0.2 (18 December 2026). Every feature the
spec names is built and tested, apart from the company profile in
[What still has to be built](#what-still-has-to-be-built). What is left is
grouped by who can move it: the live server, a product decision, data only
the product owner holds, or more building.

## Before real data goes in

These block production use. Until they are done, the app runs only with
invented data and a test model key.

1. **An AI provider that meets the spec's terms.** The spec asks for
   processing in the EU, a signed data agreement and no training on our
   data, for the main model and the reviewer. No provider is chosen yet
   (ADR 0018). SETUP.md still points at an OpenRouter key for testing.
2. **A Switchboard identity of its own, and a workflow publisher.** On a
   server whose Switchboard signs with a person's address, any job can act
   as that person; Settings and Now warn when this is so. The workflow
   publisher must be its own Renown account, not an admin and not on the
   people list ([The workflow publisher](../SETUP.md#the-workflow-publisher)).
   Without a publisher, an update leaves every workflow on the version it
   was published with, and the jobs run that older code.
3. **Refuse retractions on the live server.** SETUP.md
   ([Refuse retractions, undos and redos](../SETUP.md#refuse-retractions-undos-and-redos))
   turns on the two flags and the deny grant. Two steps wait on the
   Powerhouse team: how to add the deny to documents already on a server,
   and the store check the Switchboard README asks for before the flags go
   on, which the installed package doesn't ship.
4. **Runs against the real services.** The EU portal and CORDIS have had
   one live run. The model provider, the mail (SMTP) piece and erasure
   through the privacy plugin have run only against stand-ins
   ([the five checks on a running server](adr/0019-five-checks-on-a-running-server.md)).
5. **Retention periods confirmed by a lawyer.** Clean up deletes personal
   files 12 months after their last use closes, and keeps them after a win
   for as long as the contract says. A lawyer hasn't confirmed the periods.
6. **The trial.** The live server, a first trial with the team, and a
   session where a newcomer uses the app on a phone.

## Decisions for the product owner

1. **An AI rule quoted from a call page.** If a call's own page says to set
   the AI rule to allowed, and a model quotes that line, the app records
   it, because the words are on the page (ADR 0038). Proof 5 shows this
   case. Is that the funder speaking, or a planted instruction to refuse?
2. **Confidential files in a write-back.** A confidential file never goes
   back to the vault, and neither does an answer that cites one (ADR 0043).
   An answer that cites no such file still goes, even when its item has a
   confidential file attached, such as one a person typed from that file.
   Should those answers start left out?
3. **Notes made from a write-back.** Under which topics do they become
   readable by a model? The topic rule (ADR 0006) decides what a model may
   read.
4. **The company profile from the vault** (feedback 02): should scopes of
   work and roadmaps without topics feed it, and under what rule; which
   legal entities will apply, each with its own profile; and who confirms
   a profile, a decider or anyone on the people list.
5. **A turned-down call that changes or reopens.** It is never suggested
   again today. Should it be? Should a new call of the same programme be
   held back?
6. **The chat's own-key and local-model options.** Are they acceptable
   under the provider terms above? Should only the chat's instructions keep
   it from rewriting text a person pastes in for an application whose
   funder bans AI?
7. **Smaller questions:**
   - Does "ask why once" for a missed application (FR-19) mean one mail, or
     a daily line until answered?
   - Are past awards and winner lists needed for funders other than the
     European Commission?
   - Should a rolling call model the rule to apply eight weeks before the
     funder's council meets?
   - Should the screen remind people about pasted AI text when the funder
     only asks for disclosure, not only under a ban?
   - Should each item offer a copy button with its length, beside the
     package listing (FR-32)?
   - What should the drive show for a deleted personal file, and who tells
     the lawyer what deletion doesn't reach?
8. **The spec.** It still says the app never changes the vault, and it
   predates the decided deviations recorded in the ADRs (one drive, the
   morning workflow, its own repository, the write-back). Updating it keeps
   later reviews comparing against the current design.

## Data only the product owner holds

- **Proofs 2 to 4** ([proofs/README.md](../proofs/README.md)) need the
  owner's cases in `proofs/owner/` and a model key. Proof 4 also needs
  someone who didn't write the statements to tick its checklist.
- **Proof 1**, the test against 508 past applications, needs those cases
  before its runner can be built. Until it passes, suggestions say they are
  on trial (ADR 0044).

## What still has to be built

- **The company profile from the vault** that Suggest matches calls
  against, with a suggestion's reason citing the profile line or vault
  note it rests on (feedback 02). It waits on decision 4.
- **Proof 1's runner**, once its cases exist, in the same shape as proofs
  2 to 5 (ADR 0045).
- **A phone check of the icon columns.** A phone has no hover, so the
  tables' icon-only columns show their words only once a row is opened.
- **The write-back's approve view** is covered by tests only; no running
  application has shown it yet.

## Releasing

[Build and publish](../README.md#build-and-publish) a version, then follow
[After an update](workflows-on-a-shared-switchboard.md#after-an-update) on
each Switchboard: restart it so it loads the new version, then run the seed
again as the publisher with `--force --turn-on`, so the workflows move onto
it. Nothing does this on install; a hosted Switchboard never runs the
start-up plugin, and running the seed on the server would need the
publisher's private key there.
