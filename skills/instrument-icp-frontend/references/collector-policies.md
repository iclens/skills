# Review collector policies

Read the intended site number, current build and current revision for each
policy. Use a fresh output directory for each distinct base revision.

```bash
npm exec --no -- iclens-rum catalog build --policy policy --app APP --revision N
```

N is the **current** revision. For example, 2 generates 3. Use only the
matching file for each revision. Under **The exact rules** review the diff.

| File | Control | Effect |
| --- | --- | --- |
| `collection.json` | **Names from your build** | Adds names. Retain accounting and existing codes. |
| `events.json` | **Errors and events** | Replaces the policy. Preserve approved error detail and restrictions. |
| `traces.json` | **Requests** | Replaces the policy. Preserve span attributes, methods and approved downstream targets. |

Compare sampling and accepted builds too. The raw configuration method can
replace more than the console's name import. Leave saving to the owner.
If a revision moved, reload and recompute the smallest change. Never just
increment the revision on a stale replacement. Test one approved event
and one rejected code before treating delivery as confirmed.
