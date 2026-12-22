# Desktop releases

Nightly must always include every change in the latest stable release. The
`nightly` tag must point to the stable commit or a descendant, and its published
app version must sort at least as high as stable under SemVer.

- Before publishing a stable release, ensure its tagged commit is on `main`.
  Keep the stable release in draft until Nightly includes that commit.
- If Nightly is behind, run `gh workflow run desktop.yml --ref main -f tag=nightly`
  and wait for **Desktop packages** to succeed. Do not rely on the daily schedule.
- Fetch the current remote tags and verify ancestry with `git merge-base --is-ancestor`
  using the stable commit first and the Nightly commit second. Verify all three
  Nightly installers, their checksums and updater manifests against the release.
  Moving the tag alone does not update installed apps.
- Publish stable only after those checks pass. Keep Nightly marked as a
  prerelease and confirm that GitHub's latest stable release remains correct.
