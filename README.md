# Have You Tried Restarting?

A browser-based help-desk investigation game.

The player works a live shift where tickets, phone calls, chat messages, monitoring alerts, and walk-up requests arrive over time. Each incident follows a help-desk loop:

1. Ticket arrives.
2. Review user, device, department, symptoms, and history.
3. Ask questions or run diagnostic tools.
4. Assign priority and category.
5. Choose troubleshooting steps.
6. Resolve, escalate, dispatch, deny, close it as monitored, or postpone it.
7. Receive consequences and follow-up tickets.

Each choice spends shift time, consumes limited resources, and affects trust, security posture, SLA health, and budget.

The shift ends automatically at 12:00. Every open ticket has a response target based on its SLA risk (Critical 30m, Rising 60m, Low 90m); letting it wait past that target costs SLA health and user trust. Extra troubleshooting steps that do not address the cause are marked down in the close review. Postponing puts a ticket on hold for 30 minutes (once per ticket): it stays open, its SLA clock pauses, and it returns to the queue on its own or when resumed. Each postpone costs a little user trust, and parking Critical or security-sensitive work costs SLA and security posture too. Classification unlocks after the first investigation step, and a correct diagnosis or priority only earns full credit when the gathered evidence backs it (diagnostics or follow-up questions for diagnosis, records or diagnostics for priority).

The layout keeps feedback in view while you work: shift health meters sit in a sticky header, the supervisor feed stays pinned beside the workbench, and a single sticky bar shows the current stage, requirements, and next action. The workbench follows the order of the job (report and evidence, investigation, classification, then troubleshoot and close), and the live queue lists open work by soonest SLA deadline (shown as a colour-coded SLA chip that turns amber under 10 minutes and red when breached) with closed tickets folded away. On phones the game shows one view at a time (ticket, queue, or feed) with a bottom tab bar. Close reviews lead with the score, lesson, and a checked/missed assessment, and the shift summary leads with the grade and four key numbers; decisions, audit trails, and full shift details are one click away.

Gameplay readability features include queue signal tags, active-ticket risk lens, evidence progress, requirement status chips, clearer disabled-control hints, and richer investigation feedback.

Consequence features include close-review audits, quality and severity ratings, severity-weighted metric fallout, specific follow-up tickets linked to original decisions, and a shift summary that reports clean closes, risky closes, policy violations, major consequences, and best/worst triage calls.

Polish and responsive UX features include a sticky next-action bar, jump-to-section guidance, active-stage panel highlights, classification controls before the risk lens, container-query workbench layouts, earlier sidebar collapse, and reduced nested scrolling on narrower screens.

Guidance and policy features include exact next-control jumps for diagnosis, category, priority, troubleshooting, and closing, plus contextual rule highlighting that calls out the policy most relevant to the selected incident and cites broken rules in close reviews.

Decision-readiness features include close-readiness chips, final-action risk hints, pre-close warnings for dangerous decisions, and close reviews that repeat the warnings the player saw before committing.

Shift-memory features include compact case memory, tagged supervisor feed events, clearer follow-up provenance, queue-level pattern hints, consequence reason lines, and a final summary that reports warnings, risky follow-ups, and repeated risk patterns.

Learning and replay features include one-line supervisor debrief lessons, derived skill tracking, end-of-shift strengths and weak spots, and replay modifiers for security-heavy, outage-heavy, or lean-staffing shifts. Every shift is a fixed, repeatable scenario identified by a scenario code; there is no randomness.

Open `index.html` in a browser with an internet connection to load Phaser 3.90. The shift starts in a fixed 960 × 720 IT department. Use WASD or the arrow keys to walk and press E near an object.

- **Workstation** sits you down at the desk (see below). Open the queue on the monitor and choose **Start shift** to receive the first incident.
- **Help-desk phone** can start the shift and takes the next waiting phone ticket to the desk.
- **Printer** reports its queue status. **Equipment cabinet** shows the shift’s remaining dispatch and escalation resources.
- **Department exit** ends the shift and opens the existing summary.

### The desk

Working a ticket happens at a close-up of the desk (`desk.js`), a second Phaser scene drawn over `assets/desk-view.webp`. Every ticket follows four steps, shown as a tracker in the top bar: **Gather → Diagnose → Fix → Close**. The current step is highlighted, finished steps are ticked, and locked steps say what they are waiting for; clicking a step jumps to the place where it is done. A how-to-play card appears the first time the desk opens and is always available from the ☰ menu or the H key.

Each desk object carries a label with its key. Click an object or use the keys:

- **Monitor** (M) zooms in on the screen. Its apps are the ticket report, the live queue, and three investigation mini-games: **Diagnostics** (find the log line that explains the ticket), **Identity** (flag every detail where the caller's claim and the directory disagree) and **Records** (pull the requester's file). **Resolve** has two tabs: **Fix**, the troubleshooting steps with what each one does, and **Close**, the final actions grouped by intent (fix it yourself, hand it off, refuse, watch it).
- **Phone** (C) calls the requester. They open with their side of the story and you choose one of three questions (keys 1–3); only one gets the useful answer, which is pinned to the board. Requesters with a portrait in `assets/portraits/` (calm, stressed and uneasy expressions) show it in the call; anyone else gets their initials.
- **Notepad** (B) opens the evidence board: evidence cards are pinned as they are found (red pin risk, green good, blue neutral, white the initial report), and a picker beside the board asks three questions in turn: the cause (a shortlist of three suspects taken from the case's `suspects`), the owning team, and the urgency (P1 to P4, each with what it means). Every option carries a one-line explanation; keys 1–6 pick. Once a cause is pinned, every card found so far is tagged **✓ Fits**, **? Doesn't fit** or **No bearing**, and the diagnosis card counts them. The classic view shows the same tags in its evidence log.
- **Inbox tray** opens the queue; **outbox tray** opens Resolve, and a closed ticket is filed into it.

Mini-games change only the time an action costs: a clean first attempt saves 2 minutes and each mistake adds 1. They never change what is revealed. Each case describes its identity check in `minigames.verify`: the rows of what the requester claims against what the records say, and optional column labels. Mismatches appear only where the case's directory check really finds a problem (the CEO MFA call and the payroll walk-up); everywhere else the right answer is to submit with no flags. Follow-up tickets get a check against their original ticket, and a case without data falls back to a plain check. Evidence entries may list the suspects they support in `fits` and those they contradict in `against`; the correct diagnosis is never contradicted, every wrong suspect is contradicted by at least one card, and wrong suspects may still fit a card or two. Follow-up tickets point back to the original cause. Calls are described in `minigames.call`: an opener, three questions with their answers and the requester's mood, one marked `useful`, and an optional `portrait` and `callee`. **Classic view** in the ☰ menu opens the original workstation interface, which drives the same engine.

`engine.js` owns the shift state and publishes updates used by both `department.js` and the workstation in `script.js`. Walking does not advance the clock. Ticket actions and waiting still spend shift time.

Characters are drawn at 0.29 scale (about 96 px tall) so they stand in proportion with the room's furniture.

Press E near a coworker to talk. The senior technician walks between her desk and the printer, the manager checks the office and approaches for urgent tickets, and the warehouse liaison stays in the office. Coworkers pause their routes during dialogue and let the player pass through.

When an existing Walk-up ticket arrives, its requester enters from the south doorway and waits near the help desk. **Investigate ticket** opens that incident in the workstation. A held ticket keeps the requester waiting. After the ticket closes, return to the department to see the requester react and leave.

The five character sheets use four 256 × 384 frames per row, ordered down, left, right, and up. Each actor is anchored at its feet, with a ground shadow and depth ordered by floor position.
