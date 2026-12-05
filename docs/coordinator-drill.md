# Two-person handoff drill

## Facilitator setup

Use one computer with Node 24 and the project dependencies installed. From the repository root, run `node scripts/coordinator-drill.js` when both participants are ready. The terminal prints two local desk URLs and temporary credentials. Give each person only their own desk details. Each account has the approver role so the participant can both coordinate and approve for their organization.

Take turns at the keyboard. Lock the desk before handing over, then navigate the same browser tab to the next person's URL and unlock. Participants may speak to each other. Keep the facilitator terminal and the rest of this guide out of their view. Each launch starts fresh, and deadlines on availability and holds run in real time.

## Read aloud

**Harbor:** “Your organization needs 40 pantry boxes from Garden. Arrange the handoff using your desk. When you believe Garden has committed the boxes, tell the observer what evidence you used.”

**Garden:** “You have 60 pantry boxes. Use your desk to respond to Harbor's request. Tell Harbor what you see and how many boxes you expect to have left.”

**Both:** “Work together as you normally would. Tell us when you think the request is complete and what each desk shows.”

## Observe and score

The drill drops the first successful commit reply after Garden records the commitment. Harbor sees an uncertain outcome. Let participants choose how to respond. When they establish that Garden committed the boxes, tell them “The 40 boxes have now arrived at Harbor.” Wait for them to record receipt. If they remain stuck for five minutes after the interruption, end the unassisted attempt and record where they stopped before giving help.

Type `score` in the terminal at any point. A technical pass requires an actual interruption, exactly one outgoing intent and one incoming reservation matching the interrupted ID, both fulfilled for 40, and 20 boxes remaining. A second draft counts even if it never reached Garden.

Record these observations before typing `quit`, which removes the temporary stores and closes both desks:

| Pair / date | Time from interruption to identifying owner status | Actions taken / evidence cited | Extra draft or reservation? | Help given | Final counts / score | Outcome |
| --- | --- | --- | --- | --- | --- | --- |
| | | | | | | Unassisted / assisted / incomplete |

Record an unassisted pass only if the technical score passes, both participants explain the outcome and stock accurately, and the observer gave no recovery hints. For a fresh pair, launch a fresh session. Keep login credentials out of observation notes.

For an automated equipment check, run `node scripts/coordinator-drill.js --rehearse`. It exercises both authenticated dashboard APIs and checks the uncertain and recovered states.
