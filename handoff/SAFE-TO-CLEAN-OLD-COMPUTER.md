# SAFE TO CLEAN

A brand-new GitHub clone of canonical `main` at `4abd85fb18ea9af80aa10a1c6f64485e4793f3cf` downloaded all 29,115 distinct LFS objects from an empty, dedicated LFS cache. Local and remote `main` contain the complete product and evidence. This receipt adds verification metadata to the tested payload. The historical `reference-convergence` branch remains at `46d4f7de12f2dcf643a9760627dfc624cb0e2d0d`.

| Verification | Result |
| --- | --- |
| Complete handoff archive | All 13 parts verified. Reconstructed 13,415,656,157 bytes with SHA-256 `039c1417cce0b2639c7e87d695f54bbcb8eb0e11695a76e994025a5a5fb582ad` |
| Archive extraction | All 84,322 entries passed their checksums |
| Canonical screenshots | All 29,102 hashes matched in both the source and the fresh main clone |
| Original screenshot locations | All 44,031 locations reconciled, including 14,929 exact duplicate mappings |
| Reference images | All 18 committed images passed hash verification, and the five root copies restored as untracked files |
| Historical IDE-shell bundle | Restored and verified with `git bundle verify` |
| Product sanity | Application and reference typechecks, lint, and production build passed in the fresh main clone |
| Production build output | Evidence and archive directories excluded |
| Main integration | Fast-forwarded from the original main checkpoint and pushed each batch normally |

The [remote-verification manifest](../evidence/screenshots/manifests/REMOTE-VERIFICATION.json) records each evidence batch. See the [new-computer instructions](NEW-COMPUTER.md) for recovery. The [historical archive-only receipt](https://github.com/EthanChenHyland/GGJavaEZ/blob/46d4f7de12f2dcf643a9760627dfc624cb0e2d0d/handoff/SAFE-TO-CLEAN-OLD-COMPUTER.md) remains available. The old computer's files were preserved.

Cleanup readiness is separate from the engineering verdict, which remains **NOT READY**.

New Mac setup is automated by [bootstrap-new-mac.sh](../bootstrap-new-mac.sh) and the Finder launcher [SETUP-GGJAVAEZ.command](../SETUP-GGJAVAEZ.command). The [one-command setup instructions](ONE-COMMAND-SETUP.md) cover both entry points and optional archive extraction.

Native Windows setup uses [bootstrap-windows.ps1](../bootstrap-windows.ps1) and [SETUP-GGJAVAEZ-WINDOWS.cmd](../SETUP-GGJAVAEZ-WINDOWS.cmd). The default target is `$env:USERPROFILE\Developer\GGJavaEZ`. On native Windows, PowerShell 5.1 and 7 each downloaded and verified all 18 references and the longest screenshot from GitHub. Both hosts passed checkout and recovery fixtures, and the actual project passed both typechecks, lint, and build on Windows. The full empty-cache preservation proof above used the macOS clone. [Windows setup guide](ONE-COMMAND-SETUP-WINDOWS.md) · [Windows workflow runs](https://github.com/EthanChenHyland/GGJavaEZ/actions/workflows/windows-bootstrap.yml)

```powershell
irm https://raw.githubusercontent.com/EthanChenHyland/GGJavaEZ/main/bootstrap-windows.ps1 | iex
```

## Local files from the final Mac check

A fresh GitHub clone of `main` at `bc7fd999114ca9b6aca7bc7d9d8160a81133fcdf` downloaded the four local addendum payloads into an empty LFS cache. All payload hashes matched, and all 55,743 regular files, 26,336 directories, and two symlinks in the three tar snapshots verified against their inventory. The original September ZIP matched byte for byte. The addendum preserves the full managed-project tree, the full local QA checkout, and both September originals. [Local addendum and recovery instructions](local-addendum/README.md)

## Remaining Mac QA files and worktrees

A fresh clone of GitHub `main` at `14f94393a356fa83e6d7e2ec35387c0ed77ae2fb` recovered all 12 final Mac backup payloads from an empty Git LFS cache. The recovered archives verified 31,352 distinct file contents, and the historical Git bundle verified against the fresh clone. The final index covers 162,648 local entries, including 104,854 file locations whose exact bytes were verified in earlier backups. Three archives are encrypted and verified with the recovery key fetched from the account's private GitHub recovery repository. [Final Mac backup and recovery instructions](final-mac/README.md)
