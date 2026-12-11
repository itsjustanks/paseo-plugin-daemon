---
name: visual-design-review
description: Compare UI changes or PDF page captures with matched before/after screenshots in the current chat.
---

Capture the same screen, state, viewport and theme before and after the change. Use synthetic or redacted
data. Label a mockup as a proposal. If a capture is missing, say which one.

With Superpowers 0.35+ and Gen-UI chat storage, save both images under
`$PASEO_THREAD_STORAGE/reviews/<round>/` in the current chat. Use unique PNG or JPEG filenames.
Keep each image within 512 KiB, 8 megapixels and 8192 pixels per edge. Match dimensions for Difference mode.
For a PDF review, capture the same page at the same scale on each side. Keep image bytes out of the message.

Put the pair directly in the reply using this fence. Replace the example paths with the actual files.

````markdown
```paseo-compare
{
  "title": "Navigation · 390 px",
  "before": "reviews/round-1/before.png",
  "after": "reviews/round-1/after.png",
  "review": {
    "asIs": "The project name takes two lines and pushes the action below it.",
    "toBe": "The project name and action share one row.",
    "evidence": ["Matched captures at 390 px in light mode.", "Keyboard activation remains unverified."]
  }
}
```
````

The card opens in Wipe mode. The reader can also select Side by side, Overlay or Difference. Use the optional
review fields for the observed baseline, proposed or implemented change and verified evidence. Include missing
checks.
The reader can save the exact pair to Chat page and record an approval or request changes under /pages.
Read a saved verdict with tools_chat_page action reviews when resuming a review. Only report approval after it
has been recorded. Keep other interactive blocks in a separate
message. Use captioned images on clients without an HTML frame. Read other design skills only when
needed for the review.
