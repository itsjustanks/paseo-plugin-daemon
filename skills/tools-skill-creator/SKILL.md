---
name: tools-skill-creator
description: Create or revise a reusable agent skill in Superpowers for Paseo.
---

Ask what task the skill should perform, who should use it, and how to recognise success.
Check Tools → Skills for an existing skill that already owns the task.

Use /create-skill in the target chat to open the editor. Give the skill a short
kebab-case name and a description with a concrete trigger. Write the workflow in
SKILL.md. Include required inputs, commands, expected outputs, and the point at
which a human must decide. Keep long examples alongside the file and link to them
with relative paths. Keep credentials in the configured secret store.

Preview the skill in the intended scope. Read it from a new representative chat
and run a harmless example before publishing it to a broader audience.
