# Design Philosophy

_These guidelines bias toward caution over speed. For trivial tasks, use judgment._

**Self documenting code**

- Code should be understandable over smart
- Don't comment unless it is something that is not obvious from reading the code.

**Simplicity**

- Build simple > Premature optimization. (Major optimization suggestions should be brought up in review and issue notes)
- No flexibility/configuration unless asked for
- YAGNI

> Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes, simplify.

**Fail loudly**

- Do not create rollbacks or backups. If something fails it should fail.
- Do not create any functionality based on mock data unless it is a test specifically for UI or similar. NEVER fall back on mock data or similar. FAIL LOUD. This is the most important commandment.

---

# Git

## General work

1. **Feature branches:** All development is performed on branches named `{username}/{short-description}`. Branch names should describe the work, regardless of whether an issue exists. Changes are merged into `main` through pull requests.
2. **Issues:** Create GitHub issues for defined features, significant bugs, and planned improvements when useful. Exploratory and trivial work does not require an issue. Issues should contain context, scope, and verifiable acceptance criteria.
3. **Commit messages:** Use concise, descriptive commit titles in imperative form, with an issue suffix when applicable (e.g., `Add profile editing (#142)`). Omit the suffix when no issue exists. Add a description when useful, explaining what changed and why. A `Before / After` format is encouraged where applicable, but not mandatory.
4. **Logical commits:** Commits should represent coherent units of work. Avoid mixing unrelated changes. Perfect atomicity is not required during development; prioritize productivity and meaningful checkpoints. Larger logical commits are acceptable.
5. **History cleanup:** Before merging, ensure the resulting history is clean and understandable. Use squash merges, fixups, or interactive rebase when appropriate. Avoid unnecessary history rewriting and prioritize productivity over perfect commit granularity.
6. **Pull requests:** When explicitly instructed to merge, open a GitHub pull request and enable automatic merging once all required pipeline checks pass. Never bypass branch protection or required checks.
## Pull requests

**Title:** Use the same descriptive naming convention as commits, including an issue suffix when applicable.

### Pull request structure

```
**Summary**  
Briefly describe what was implemented and any significant implementation decisions. Link the related issue using `Closes #N` if the PR fully resolves it.
**Notes (optional)**  
Important architectural decisions, known limitations, migrations, security considerations, manual verification, or anything worth knowing later.
```
## GitHub issues

1. **When to create:** Create issues for defined features, significant bugs, and planned improvements. Exploratory and trivial work does not require an issue.
2. **Avoid duplicates:** Check for existing related issues before creating new ones.
3. **Outcome-focused:** Describe the problem and desired behavior rather than prescribing implementation details, unless technically necessary.
4. **Acceptance criteria:** Define clear, verifiable conditions for completion. Do not invent requirements or assumptions.
5. **Keep updated:** Update the issue if the agreed scope or requirements change during development.
6. **Keep concise:** Issues should contain only the information needed to understand and implement the work.
### Issue structure

```
**Title:** `{Descriptive title}`
#### Context
Why is this change needed? What problem does it solve?

#### Scope
What should be implemented or changed? Describe the expected behavior.

#### Acceptance criteria
- [ ] Verifiable requirement
- [ ] Verifiable requirement

#### Notes (optional)
Relevant constraints, dependencies, references, or out-of-scope items.
```
