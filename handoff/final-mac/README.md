# Final Mac checkout backup

This backup captures the remaining local project files from the final Mac checkout and its four linked GGJavaEZ worktrees. It includes the original QA trace ZIPs, reports, scripts, local snapshots, and generated files.

The [compressed file index](MAC-FILES.jsonl.gz) records the original location, permission bits, nanosecond modification time, and type for each inventoried file, link, and empty directory. File records also contain byte size, SHA-256, and an earlier archive location where identical content was already backed up. Link records contain the original target. Tracked main checkout files are in Git and Git LFS.

## Download and verify

Download the payloads and verify every stored file from the repository root. Archives containing credential-like data are encrypted. The recovery key is stored in the account's [private recovery repository](https://github.com/EthanChenHyland/GGJavaEZ-final-mac-recovery).

```bash
git lfs pull --include="handoff/final-mac/archives/**" --exclude="" origin
git clone https://github.com/EthanChenHyland/GGJavaEZ-final-mac-recovery.git ../GGJavaEZ-final-mac-recovery
python3 handoff/final-mac/verify.py --key-file ../GGJavaEZ-final-mac-recovery/archive-key.txt
```

The tar archives store each new file under its SHA-256. To locate an archived file, find its original path in the index and use the digest in the matching archive. The first component of each recorded path is the checkout name. `checkout` was the main Mac checkout. The other names are the four linked worktrees below `~/.codex/worktrees`.

To open an encrypted archive, run `openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass file:../GGJavaEZ-final-mac-recovery/archive-key.txt -in <archive>.enc -out <archive>` and then use `tar` on the decrypted file.

If a file record points to `handoff`, its path is relative to the extracted [original handoff](../NEW-COMPUTER.md). If it points to a named tar archive, use the path inside that [local addendum](../local-addendum/README.md) archive.

To list the records for an original filename:

```bash
gzip -cd handoff/final-mac/MAC-FILES.jsonl.gz | rg -F 'p5-home-geometry.json'
```

The [Git reference list](GIT-REFS.txt) identifies the original worktree commits. The historical branch bundle can be verified with `git bundle verify handoff/final-mac/archives/historical-branches.bundle` after fetching `main`.
