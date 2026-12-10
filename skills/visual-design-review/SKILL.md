---
name: visual-design-review
description: Compare the current UI with a proposed redesign using matched captures and a Paseo Gen-UI review card.
---

Use this workflow when the owner asks for a visual redesign, an AS-IS / TO-BE review, a comparison with
another screen, or pictures before choosing a design.

1. Name the screen, user task and decision. For an existing product, record the actions, data and states the
   redesign must preserve. Use the project's design system and any relevant interaction or typography skills
   available on the host.
2. Capture AS-IS from the current screen or a pinned baseline build before editing. Capture TO-BE from the
   proposed implementation at the same viewport, theme, fixture data, scroll position and interaction state.
   Start with the viewport where the problem occurs. Include phone and desktop when both change. A reference
   from a different screen is a separately labelled reference. A mockup is labelled “Proposal · mockup”. If
   the baseline or implementation cannot be captured, say which is missing.
3. With Paseo Gen-UI enabled, place sanitized PNG or JPEG captures for this review under
   $PASEO_THREAD_STORAGE/reviews/<round>/ using new filenames for each capture. Never overwrite a previously
   shared frame. Keep each file within Gen-UI's 5 MiB limit. Only include the current chat's captures by
   default.
4. Put the main pair in the chat. Use a ui fence with the installed Gen-UI Compare component. For example,
   after saving these real files, replace ROUND and use:

```ui
Card("Header · 390 px", [Compare([
  {src: "$PASEO_THREAD_STORAGE/reviews/ROUND/as-is-phone.png", label: "AS-IS · Current"},
  {src: "$PASEO_THREAD_STORAGE/reviews/ROUND/to-be-phone.png", label: "TO-BE · Proposed"}
])])
```

Use one pair per state. Gen-UI pairs sit beside each other on desktop and stack on compact screens. If Gen-UI
is unavailable, use two captioned Markdown images with verified local paths. For a larger review, follow the
tools-chat-page skill to make a per-chat review page. Keep full-size images accessible from the conversation
and label the decision for each disputed change. Keep one representative pair in the reply.
5. Explain the observable change and why it helps in one or two sentences. Mark whether the proposal is a
   mockup, implemented preview, or deployed result. If the owner asked to choose, show the options and wait
   before shipping. If they already asked for implementation, verify the result and report it.
