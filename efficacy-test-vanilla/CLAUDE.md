# CLAUDE.md

## Code Style
- Follow DRY (Don't Repeat Yourself) principle
- Use early returns for error handling — avoid deep nesting
- All comments and documentation must be written in English

## Testing
- Follow TDD (Test-Driven Development) — write tests before implementation
- Tests should cover both happy paths and error cases

## Git
- Commit message format: `Turn N: Short Description` (e.g., `Turn 1: Scaffolding`)
- Do not add description body or Claude sign into commit message.


## Metrics Tracking

**MUST**: Use `session-analyzer` skill output as the single source of truth.
Do NOT estimate tokens or time manually — always run the analyzer and use its output directly.

### Calculation Method
- **Time**: Session log timestamps (first to last message). Round to nearest minute.
- **Tokens**: `input + output + cache_creation + cache_read` (all 4 API usage fields)
- **Scope**: Main session + subagent logs (both included)

### Format

- After completing each turn, run session-analyzer and append to `time-and-token-cost.md`:

```markdown
## Turn N: Short Description

- **Total Time**: Xmin
  - **Plan**: Xmin
  - **Impl**: Xmin
- **Total Tokens**: X,XXXK (Opus XK, Haiku XK, Sonnet XK)
  - Plan: XK (Opus XK, Haiku XK, Sonnet XK)
  - Impl: XK (Opus XK)
- **Summary**:
  - Step 1: description of what was done
  - Step 2: description of what was done
  - Bug fix: any issues encountered and resolved
```

- Token values in K (thousands), rounded to nearest K
- Include model breakdown per phase
- Summary should list each step/phase with concise technical details

## General
- Do not modify this file
