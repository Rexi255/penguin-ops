# 0118. Ranks from content/progression.yaml, promotions at the end of a chapter and XP derived from the tickets

- Status: Accepted; partly superseded by
  [0132](0132-story-workshop-part-2-bernds-cafe-a-linux-career-ladder-and-rare-promotions.md) (the
  ranks and promotions of the prototype content)
- Date: 2026-12-03
- Supersedes: –

## Context

ADR 0018 keeps XP and ranks: every solved ticket gives its full XP, extra goals give bonus XP,
and promotions happen as small story moments at the end of a chapter. ADR 0020 shows the rank
and the XP in the top bar ("Intern [####------] 340 XP"), and ADR 0013 lists the rank among the
details of a save slot. ROADMAP M3.12 builds the ranks, XP and achievements framework. It is
split into three packages: M3.12a (XP and ranks), M3.12b (achievements) and M3.12c (promotions
as story moments).

M3.12a needs answers to four questions: what makes the rank rise, where the ranks are written,
what a save keeps of XP and ranks, and how the top bar shows them. The owner decided that the
rank rises at the end of a chapter, not at XP thresholds.

## Decision

- **A chapter promotes.** Completing a chapter, which means solving every one of its tickets,
  promotes the player to the rank the chapter names. The rank of a game is the highest rank that
  a completed chapter promotes to, or the first rank when none does. In Story mode the chapters
  are completed in order, so this is the promotion of the latest completed chapter; in Sandbox
  mode a later chapter completed first promotes at once. XP is a score of its own and never
  changes the rank.
- **Ranks in `content/progression.yaml`.** A new content file lists the rank IDs from the lowest
  to the highest (`format: 1`, `ranks: [intern, trainee, admin, senior-admin]`); a new game
  starts at the first. M3.12b adds the achievements to the same file. The chapters in
  `content/chapters.yaml` get the optional field `promotion` with a rank ID. The chapters format
  stays version 1 because the field is optional (ADR 0115).
- **Checks.** The content loader reports a broken or missing progression file, a promotion to a
  rank that does not exist, a promotion to the first rank (every game starts there), and a
  promotion that is not higher than the promotions of the chapters before it. Not every rank
  needs a chapter: the game may list ranks that later chapters reach.
- **Rank names in the UI catalogs.** Like the chapter titles (ADR 0099), the name of each rank
  is a UI text, `ranks.<rank-id>`, one paragraph without placeholders. The loader checks that
  every rank has a name in English and that every text in the group belongs to a rank; the
  completeness checks carry this over to German. `CONTENT_TEXT_GROUPS` names the groups of UI
  texts that belong to the content, so the test of the texts the UI uses leaves them out.
- **Derived, not saved.** The gameplay package computes XP and the rank from the tickets a save
  keeps (`ticketXp`, `gameXp`, `rankOf`, `chapterProgress`): a solved ticket gives its level's
  XP, and every reached extra goal gives its bonus XP, also before the ticket is solved. The
  save format does not change. A content update that changes a level's XP or a chapter's
  promotion changes the XP and rank of existing games with it.
- **Top bar.** At its end, the top bar shows the rank in caps on white label tape, the tickets of
  the open ticket's chapter as tape segments (yellow when solved, outlined while open, one per
  ticket, as DESIGN.md asks for progress), and the XP ("340 XP"). It is a group named "Rank and
  XP"; screen readers hear "Rank: Intern", "0 of 3 tickets of this chapter solved" and the XP,
  while the tape and the segments are hidden from them. The bar is not live: the ticket panel
  already announces the moments that change it.
- **Save slots.** A slot with a game shows "Rank: Trainee" before the solved tickets.
- **Prototype content.** The four provisional ranks of `docs/STORY.md`; `first-day` promotes to
  trainee, `left-behind` to admin and `tidying-up` to senior admin. The story workshop (M4)
  decides the real ranks and which chapters promote.

## Alternatives considered

- **XP thresholds per rank:** extra goals would speed up promotions, but promotions would no
  longer fall at the end of a chapter as ADR 0018 says, and a promotion could interrupt a ticket
  in the middle.
- **XP thresholds and the end of a chapter together:** a player without enough XP would be
  stuck at a chapter's end, which contradicts "no failure".
- **The ranks inside `content/chapters.yaml`:** a required new field would need a new format
  version of that file; a file of its own also gives the achievements of M3.12b a home.
- **XP and rank in the save:** both follow from the tickets, and stored copies could disagree
  with them after a content update.
- **The top bar's segments as XP towards the next rank:** with promotions at the end of a
  chapter, the chapter's tickets are what brings the next rank closer, so they are the progress
  worth drawing.

## Consequences

- Every content load needs `content/progression.yaml`; test fixtures that build whole content
  give it one rank.
- M3.12c can find a promotion by comparing `rankOf` before and after a change of the progress.
- The story workshop (M4.1) fills in the final ranks and promotions without code changes.
