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
{"title":"Navigation · 390 px","before":"reviews/round-1/before.png","after":"reviews/round-1/after.png"}
```
````

The card opens in Wipe mode. The reader can also select Side by side, Overlay or Difference. Put any
caption or decision in plain Markdown alongside the fence. Keep other interactive blocks in a separate
message.

For a single screenshot in Gen-UI, use
`Image("$PASEO_THREAD_STORAGE/reviews/<round>/<name>.jpg", "Caption")`.
For native Markdown, link to the capture using its absolute path or a path relative to the chat
workspace. Verify it with the host file reader before posting. Use captioned native images on clients
without an HTML frame. Read other design skills only when needed for the review.
