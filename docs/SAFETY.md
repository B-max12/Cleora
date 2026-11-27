# Cleora Safety Policy

1. **No Blind Automated Deletion:** No file, folder, or package is deleted automatically based on age or heuristics.
2. **Reversible by Default:** Cleanup plans move items to OS Trash (`TrashProvider`) or a same-volume Recovery Vault (`RecoveryManager`) with conflict-safe restoration.
3. **Copy-Verify-Stage-Commit Relocation:** `DriveMover` copies data, verifies file counts and byte totals, stages the original directory, creates the symlink/junction, and only then moves the staged backup to Trash. Verification failures automatically roll back without touching the original.
4. **Honest Space Accounting:** Moving items to Trash or a same-volume vault does not claim freed disk space until Trash is actually emptied.
5. **Protected Locations (`R0`):** OS roots, boot partitions, registry hives, pagefiles, and `.git` repositories are blocked from modification or relocation.

