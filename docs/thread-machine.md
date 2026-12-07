# Running work on another machine

Choose **Machine** beside the composer. You can choose it while drafting your first message.
The first chat keeps that choice. Other chats have their own selection.

Open **Review machine setup** in the Command Center or type `/machine-setup` in the chat.
Refresh to read its folder, branch, commit and working changes again.

- **This machine** uses the chat’s current folder, including saved edits and untracked files.
- **Paired computer** runs commands in the selected workspace on that computer. The panel compares
  its checkout with the source. The worker receives the source commit and whether working changes
  exist. Matching commits alone cannot establish that uncommitted or ignored files match.
- **Modal worker** stages the required inputs for a requested job. Size and image can be set beside
  the composer. Selecting a worker or viewing the panel does not start billing.

If a project is missing on a paired computer, choose **Copy a project**. Share the committed
project from the source, then preview and receive it in Tools on the destination. Open the received
folder as a Paseo workspace and select it in the chat. Local edits, dependencies, ignored files,
submodule contents and Git LFS objects need separate preparation.
