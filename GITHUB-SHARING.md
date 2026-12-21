# Private project collaboration in Castrum WS

Approved strategy. One project per private GitHub repository. Standard Git working trees, optional local versioning, manual publishing and no Castrum server.

## Everyday workflow

1. **Enable Git** initializes the project root on main with a portable initial commit. Check for existing repositories first and never take over a parent repository. Leave unversioned projects unchanged.
2. **Save** (Ctrl/Cmd+S) saves all pending project changes and creates one local commit with a generated musical summary. Include track, pattern and sample operations already written to disk. Avoid empty commits. Keep recovery snapshots and track undo independent. Use configured Git author details or offer offline identity setup. Explain that names and emails travel with history.
3. **Share → Publish** shows owner, editable repository name, private visibility, track and sample counts, size and outgoing history. Create the private repository, configure origin, push history and offer invitations and a copyable link. Also accept empty private repositories or valid Castrum repositories. For unrelated histories offer a separate checkout without overwriting work.
4. **Add from GitHub** replaces Import Legacy JSON in the launcher. Accept a GitHub link or let users browse accessible Castrum repositories. Check permissions, clone to a fresh folder, validate and open. Links never grant access.
5. **Fetch** runs in the background without touching playback or files. **Pull** and **Publish** are manual. Offer Save & Pull or Cancel for unsaved work. Before publishing, offer to save pending changes and recheck for edits. Show outgoing commits. On a stale push offer Pull & Resolve and require a fresh Publish. Never force-push.
6. **Disconnect GitHub** preserves local history and the remote repository. Remote deletion stays on GitHub. Editing, committing, history and restoration work offline.

## Access and implementation

Use [browser device authorization](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps#device-flow). Register a desktop client and verify minimum permissions for repository creation, discovery, transport and invitations. Store credentials in the OS credential store or use session-only access when unavailable. Keep tokens out of project files, URLs, logs and renderer state.

Owners invite by username and manage access through Share. Editors can push. Viewers can clone, play and edit locally. Display effective access and recent published activity without implying live presence.

[GitHub personal private repositories](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/repository-access-and-collaboration/permission-levels-for-a-personal-account-repository) only grant collaborators write access. Offer Editor on personal repositories and Viewer or Editor on organization repositories where [GitHub permissions](https://docs.github.com/en/rest/collaborators/collaborators) allow it. Never silently upgrade a Viewer invitation. Check inherited access and repository visibility before sharing. Respect branch protection and organization restrictions.

Bundle Git for supported desktop platforms. Run operations in Electron's main process behind narrow IPC calls. Serialize repository writes. Preserve external staging, detect outside changes and offer reload while protecting unsaved work. Pause conflicting operations during external merges or rebases. If a commit fails after saving, show saved but uncommitted state and allow retry.

## Portable projects

- Stage an explicit allowlist of project metadata, tracks including layers and master settings, pattern library, sample manifest, imported audio, README and .gitignore. Generate project name, description, tracks, BPM, keys and opening instructions inside a managed README section. Preserve manual content.
- Exclude exports, recovery files, bundled instruments, unrelated files, preferences, window state and absolute export paths. Move machine-specific settings out of shared data before initialization. Check outgoing history for unexpected files too.
- Store samples inside the project as regular Git files. Deduplicate identical bytes by hash while preserving display names. Check references before deletion and retain bytes used by other aliases. Preserve previous versions in history. Warn above 10 MB per sample. Block publishing any blob above [100 MiB](https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github), including earlier commits. Warn before committing oversized files. No LFS in v1.
- Record format and minimum compatible app versions. Require an upgrade before incompatible edits. Strictly validate downloaded, merged and historical documents, paths, references and values interpolated into Strudel code before use. Reject escaping symlinks and malformed manifests. Never autoplay downloads.

## Merge and recovery

Fast-forward when possible. For diverged histories compare the common ancestor and both tips by stable identity and property. Combine independent changes and accept matching edits. Treat pattern expressions as atomic. Match layers within their track and merge ordering separately. Flag competing edits, incompatible reorderings, edit/delete pairs, independently created records sharing an ID and conflicting sample bytes.

Show **Mine** and **Incoming** by track, layer and property with audible previews where safe. **Keep Both** allocates new IDs, names and paths for tracks, layers, patterns or samples and remaps references from the appropriate side. Require a choice for scalar values. Validate the whole result before writing. Cancel preserves the pre-merge state. Finish records both parents for divergent histories. Undo Merge creates a compensating commit relative to the local parent and checks for later conflicts.

## Interface

- Shared title bar shows branch, incoming and outgoing counts, and Share. Hide Git indicators until enabled. Recent projects show connectivity and counts.
- Right-side **Source Control** drawer with Changes, History and Collaborators. Lead with musical changes and expand to file details. Keep the drawer accessible during playback.
- **Version History** follows the supplied Git graph reference. Use compact rows, colored lanes, curved forks and joins, commit nodes, branch badges, tags and remote markers. Selecting a row shows author, avatar, time, short hash, musical changes, preview and restore actions.
- Restore an individual track with dependencies or the entire project as a new commit. Preview affected files and resolve collisions. Support named tags and advanced branch creation, switching, merging and deletion. Default to direct pushes on main. Protect unmerged work.
- Ctrl/Cmd+Shift+G opens Source Control, Ctrl/Cmd+Shift+P publishes and Ctrl/Cmd+Shift+L pulls. Use a brief save indicator, incoming counter, publish toast, offline icon, actionable authentication notices and a conflict dialog.

## Delivery and acceptance

| Phase | Deliverable | Acceptance check |
| --- | --- | --- |
| 1 | Bundled Git, portability, automatic local commits | Save offline, inspect with external Git, verify the allowlist, failed commit recovery and unchanged non-Git behavior. |
| 2 | Graph, previews, restoration and tags | Render branches and merges. Restore a track with a deleted sample while preserving later history. |
| 3 | GitHub sign-in, initial publication, invitations and Add from GitHub | Test two accounts, denied access, expired credentials and playback on a clean machine. |
| 4 | Fetch, pull, push and semantic merging | Diverge two offline clones. Test independent edits, collisions, cancel, undo, stale pushes and manual republish. |
| 5 | Branch management, external Git and polish | Exercise external staging, checkout, interrupted operations and packaged builds across supported platforms. |

Keep each phase usable. Treat phase 3 as initial sharing until phase 4 passes two-user synchronization tests.
