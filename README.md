# Document Review Delta

Carry forward section approvals when a new draft moves sections without editing them, but reopen review when a section or any inherited clause changes. This offline CLI works on revision manifests, not the document text. It never opens documents, connects to a service, or updates approvals.

## Try it

Requires Node.js 20 or newer. No install or package downloads.

```sh
node delta.mjs fixtures/demo.json --strict
node --test
```

The synthetic demo carries the index approval despite reordering, reopens handling because its handoff clause inherits revised storage, and lists a removed obsolete section. It exits 1 intentionally.

## Input

A UTF-8 JSON object (up to 2 MB) has three arrays:

- `baseline`: the previously reviewed manifest. Each section specifies `id` (stable across edits and moves), `rev` (an opaque, immutable revision key), and `inherits` (an array of section IDs it depends on).
- `candidate`: the new manifest in the same shape. Use new revision keys for meaningful content changes. Array order has no significance, including within inheritance lists.
- `approvals`: unique `{ "id": "storage", "rev": "v1" }` records from baseline review. Approval revisions that do not match that baseline section are flagged rather than carried forward.

IDs and revision keys are 1–64 ASCII letters, digits, dots, underscores or hyphens and must start with a letter or digit. Each manifest is limited to 500 unique sections, and its inheritance graph must be acyclic and reference existing sections. The input is metadata only; the tool cannot detect text edits behind an unchanged revision key, infer missing dependencies, or authenticate approvals.

## Output

JSON groups candidate sections by sorted ID with the review status, direct reasons and a shortest deterministic dependency path for each changed inherited clause. New sections, changed revision keys or inheritance sets, and missing/stale approvals require review. Removed sections are reported separately; a removed dependency must be dropped or replaced explicitly to make the candidate graph valid.

Exit 0: report written. Exit 1: `--strict` found a required review or removed section; the JSON report is still written. Exit 2: invalid input or invocation; see stderr.
