---
name: session-analyzer
description: Per-task token usage analysis for Claude Code session logs
tools:
  - Bash
---

# session-analyzer Skill

Analyzes Claude Code session logs (JSONL) using DuckDB and aggregates token usage per task (plan/implementation pairs).

## Prerequisites

- DuckDB CLI must be globally installed (verify with `duckdb --version`)

## Usage

```bash
node "$SKILL_DIR/scripts/analyze-sessions.mjs" --date YYYY-MM-DD --dir "<sessions-dir>"
```

### Arguments

| Argument | Required | Description |
|----------|----------|-------------|
| `--date` | Yes | Target date for analysis (YYYY-MM-DD format) |
| `--dir` | Yes | Session log directory (where *.jsonl files are located) |

### Locating `--dir`

Session logs are stored at `~/.claude/projects/<project-path>/`.
The path is derived from the CWD using the conversion rule (`/` `\` `:` → `-`).

Example: If CWD is `C:\Users\kitayama\RustroverProjects\efficacy-test`
→ `~/.claude/projects/C--Users-kitayama-RustroverProjects-efficacy-test`

**Expanding $SKILL_DIR**:
- Windows: `C:\Users\kitayama\.claude\skills\session-analyzer`
- macOS/Linux: `~/.claude/skills/session-analyzer`

## Output

- Displays plan/implementation session pairs for each task
- Token breakdown per session: input/output/cache_creation/cache_read
- Task name (auto-extracted from the first line of user instruction messages)
- Overall summary (including plan/implementation ratio)

## Classification Logic

- **Plan session**: A session that uses the `EnterPlanMode` tool
- **Implementation session**: The session immediately following a plan (without `EnterPlanMode`)
- Pairs are automatically constructed in chronological order
