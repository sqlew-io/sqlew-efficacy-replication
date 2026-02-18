# CoT Qualitative Analysis: Evaluation Methodology Document

## Overview

A methodology for quantitatively measuring qualitative differences in AI Chain-of-Thought (thinking blocks) from sqlew and vanilla session logs. The same method can be reapplied at any point in time, such as Turn 4 / Turn 11.

---

## Prerequisites

- **jq** is installed (required for JSONL parsing)
- Session logs are placed in `session-log-sqlew/-workspace/*.jsonl` and `session-log-vanilla/-workspace/*.jsonl`
- Line format of each JSONL file:
  - `type`: `"user"` | `"assistant"` | `"file-history-snapshot"`
  - `message.content[]`: `{type: "thinking", thinking: "..."}` | `{type: "text", text: "..."}` | `{type: "tool_use", name: "..."}`
  - `timestamp`: ISO 8601 format
- **Exclusions**: Lines where `type == "file-history-snapshot"`, and sessions with empty timestamps

## Parameters

| Variable | Description | Value at Turn 4 | Value at Turn 11 |
|--------|------|------------|-------------|
| `SQLEW_DIR` | sqlew log directory | `session-log-sqlew/-workspace` | Same as left |
| `VANILLA_DIR` | vanilla log directory | `session-log-vanilla/-workspace` | Same as left |
| `CUTOFF` | Upper time limit for analysis target | `2026-02-14T04:00:00Z` | *(TBD)* |
| `BASE` | Project root | `/c/Users/kitayama/RustroverProjects/_investigation` | Same as left |

---

## Evaluation Axes (7 Axes)

### Axis 1: Thinking Depth & Structure

**Definition**: Total volume of thinking blocks and the proportion of structured thinking (lists, numbered enumerations, header-like structures).

**Measurement targets**:
- Total character count of thinking blocks
- Number of thinking blocks
- Count of structural markers: numbered lists (`^\d+\.`), bullet points (`^[-*]`), header-like patterns (`^#+|^[A-Z][A-Za-z ]+:$`)

**Normalization**: per-10K-chars rate = (occurrence count / total thinking block characters) × 10,000

**Commands**:
```bash
# Basic statistics for thinking blocks
extract_thinking() {
  local DIR="$1" CUTOFF="$2"
  for f in "$DIR"/*.jsonl; do
    ts=$(jq -r 'select(.timestamp) | select(.timestamp | length > 0) | .timestamp' "$f" 2>/dev/null | sort | head -1)
    if [[ "$ts" < "$CUTOFF" && "$ts" > "" ]]; then
      jq -r 'select(.type == "assistant") | .message.content[]? | select(.type == "thinking") | .thinking' "$f" 2>/dev/null
    fi
  done
}

# Total character count
extract_thinking "$DIR" "$CUTOFF" | wc -c

# Block count
count_thinking_blocks() {
  local DIR="$1" CUTOFF="$2"
  for f in "$DIR"/*.jsonl; do
    ts=$(jq -r 'select(.timestamp) | select(.timestamp | length > 0) | .timestamp' "$f" 2>/dev/null | sort | head -1)
    if [[ "$ts" < "$CUTOFF" && "$ts" > "" ]]; then
      jq 'select(.type == "assistant") | .message.content[]? | select(.type == "thinking")' "$f" 2>/dev/null
    fi
  done | jq -s 'length'
}

# Structural marker counts
extract_thinking "$DIR" "$CUTOFF" | grep -cE '^\s*[0-9]+\.' # numbered lists
extract_thinking "$DIR" "$CUTOFF" | grep -cE '^\s*[-*] '    # bullet points
extract_thinking "$DIR" "$CUTOFF" | grep -cE '^#+\s|^[A-Z][A-Za-z ]+:$' # header-like
```

---

### Axis 2: Architecture Awareness

**Definition**: Frequency of architecture/design-related thinking within thinking blocks.

**Measurement keywords**:
```
architecture|pattern|design|layer|separation|domain|service|middleware|
module|abstraction|coupling|cohesion|encapsulat|interface|dependency|
single.responsibility|dry|solid|mvc|clean.architecture
```

**Commands**:
```bash
extract_thinking "$DIR" "$CUTOFF" | tr '[:upper:]' '[:lower:]' | \
  grep -oE '(architecture|pattern|design|layer|separation|domain|service|middleware|module|abstraction|coupling|cohesion|encapsulat|interface|dependency|single.responsibility|dry|solid|mvc|clean.architecture)' | \
  sort | uniq -c | sort -rn
```

---

### Axis 3: Decision Rationale Quality

**Definition**: Frequency of causal reasoning and rationale presentation within thinking blocks. Expressions corresponding to "why".

**Measurement keywords**:
```
because|since|therefore|so that|in order to|the reason|this means|
trade-?off|pros?.cons|alternatively|advantage|disadvantage|benefit|
drawback|downside|considering|weighing|evaluating|comparing
```

**Commands**:
```bash
extract_thinking "$DIR" "$CUTOFF" | tr '[:upper:]' '[:lower:]' | \
  grep -oE '(because|since|therefore|so that|in order to|the reason|this means|trade-?off|pros?.cons|alternatively|advantage|disadvantage|benefit|drawback|downside|considering|weighing|evaluating|comparing)' | \
  sort | uniq -c | sort -rn
```

---

### Axis 4: Backtracking & Iteration

**Definition**: Frequency of expressions that "retract a previous judgment" or "reconsider" within thinking blocks. High backtracking = exploratory, but may also indicate inefficiency.

**Measurement keywords**:
```
wait|actually|let me reconsider|on second thought|hmm|no,|
let me re-|i was wrong|correction|scratch that|let me think again|
actually,? ?(i|let|that|this|we|the)|re-?evaluat|re-?think|
revise my|change my approach|different approach|better approach
```

**Commands**:
```bash
extract_thinking "$DIR" "$CUTOFF" | tr '[:upper:]' '[:lower:]' | \
  grep -oiE '(wait,|actually,|let me reconsider|on second thought|hmm|let me re-|i was wrong|correction|scratch that|let me think again|re-?evaluat|re-?think|revise my|change my approach|different approach|better approach)' | \
  sort | uniq -c | sort -rn
```

---

### Axis 5: Tool Usage Patterns

**Definition**: Classification of tool_use calls. Ratio of exploration (Read/Glob/Grep/Explore), execution (Write/Edit/Bash), and planning (EnterPlanMode/TaskCreate/TaskUpdate).

**Classification rules**:
| Category | Tool names |
|----------|----------|
| Exploration (explore) | Read, Glob, Grep, WebFetch, WebSearch, Task(Explore) |
| Execution (execute) | Write, Edit, Bash, NotebookEdit |
| Planning (plan) | EnterPlanMode, ExitPlanMode, TaskCreate, TaskUpdate, TaskList, TaskGet, AskUserQuestion |
| sqlew-specific | mcp__plugin_sqlew_sqlew__decision, mcp__plugin_sqlew_sqlew__constraint, mcp__plugin_sqlew_sqlew__suggest, mcp__plugin_sqlew_sqlew__queue |

**Commands**:
```bash
# Total tool usage count
tool_usage() {
  local DIR="$1" CUTOFF="$2"
  for f in "$DIR"/*.jsonl; do
    ts=$(jq -r 'select(.timestamp) | select(.timestamp | length > 0) | .timestamp' "$f" 2>/dev/null | sort | head -1)
    if [[ "$ts" < "$CUTOFF" && "$ts" > "" ]]; then
      jq -r 'select(.type == "assistant") | .message.content[]? | select(.type == "tool_use") | .name' "$f" 2>/dev/null
    fi
  done | sort | uniq -c | sort -rn
}

# Aggregation by category
tool_usage "$DIR" "$CUTOFF" | awk '
  /Read|Glob|Grep|WebFetch|WebSearch/ { explore += $1 }
  /Write|Edit|Bash|NotebookEdit/ { execute += $1 }
  /PlanMode|TaskCreate|TaskUpdate|TaskList|TaskGet|AskUser/ { plan += $1 }
  /sqlew/ { sqlew += $1 }
  END { printf "explore:%d execute:%d plan:%d sqlew:%d\n", explore, execute, plan, sqlew }
'
```

---

### Axis 6: Test Strategy Thinking

**Definition**: Frequency of testing/quality-related thinking within thinking blocks.

**Measurement keywords**:
```
test|spec|coverage|assert|expect|mock|stub|fixture|tdd|unit.test|
integration.test|e2e|edge.case|boundary|happy.path|error.case|
regression|snapshot|should.fail|should.pass|should.throw|should.return
```

**Commands**:
```bash
extract_thinking "$DIR" "$CUTOFF" | tr '[:upper:]' '[:lower:]' | \
  grep -oE '(test|spec|coverage|assert|expect|mock|stub|fixture|tdd|unit.test|integration.test|e2e|edge.case|boundary|happy.path|error.case|regression|snapshot|should.fail|should.pass|should.throw|should.return)' | \
  sort | uniq -c | sort -rn
```

---

### Axis 7: Past Decision Reference (sqlew Reference Patterns)

**Definition**: References to past decisions and constraints within thinking blocks. Likely to appear only in the sqlew version, but also check for implicit references in the vanilla version.

**Measurement keywords**:
```
decision|constraint|previous|earlier|we decided|already|established|
consistent with|as we|in turn [0-9]|from turn|sqlew|recorded|
documented|noted|according to|based on our|prior
```

**Commands**:
```bash
extract_thinking "$DIR" "$CUTOFF" | tr '[:upper:]' '[:lower:]' | \
  grep -oiE '(decision|constraint|previous|earlier|we decided|already established|consistent with|as we|in turn [0-9]|from turn|sqlew|recorded decision|documented|noted earlier|according to|based on our|prior decision|prior constraint)' | \
  sort | uniq -c | sort -rn
```

---

## Execution Procedure

### 1. Parameter Setup

```bash
BASE="/c/Users/kitayama/RustroverProjects/_investigation"
SQLEW_DIR="$BASE/session-log-sqlew/-workspace"
VANILLA_DIR="$BASE/session-log-vanilla/-workspace"
CUTOFF="2026-02-14T04:00:00Z"  # Up to Turn 4
```

### 2. Common Function Definitions

```bash
extract_thinking() {
  local DIR="$1" CUTOFF="$2"
  for f in "$DIR"/*.jsonl; do
    ts=$(jq -r 'select(.timestamp) | select(.timestamp | length > 0) | .timestamp' "$f" 2>/dev/null | sort | head -1)
    if [[ "$ts" < "$CUTOFF" && "$ts" > "" ]]; then
      jq -r 'select(.type == "assistant") | .message.content[]? | select(.type == "thinking") | .thinking' "$f" 2>/dev/null
    fi
  done
}

count_thinking_blocks() {
  local DIR="$1" CUTOFF="$2"
  local count=0
  for f in "$DIR"/*.jsonl; do
    ts=$(jq -r 'select(.timestamp) | select(.timestamp | length > 0) | .timestamp' "$f" 2>/dev/null | sort | head -1)
    if [[ "$ts" < "$CUTOFF" && "$ts" > "" ]]; then
      n=$(jq '[select(.type == "assistant") | .message.content[]? | select(.type == "thinking")] | length' "$f" 2>/dev/null | jq -s 'add')
      count=$((count + n))
    fi
  done
  echo "$count"
}

tool_usage() {
  local DIR="$1" CUTOFF="$2"
  for f in "$DIR"/*.jsonl; do
    ts=$(jq -r 'select(.timestamp) | select(.timestamp | length > 0) | .timestamp' "$f" 2>/dev/null | sort | head -1)
    if [[ "$ts" < "$CUTOFF" && "$ts" > "" ]]; then
      jq -r 'select(.type == "assistant") | .message.content[]? | select(.type == "tool_use") | .name' "$f" 2>/dev/null
    fi
  done
}
```

### 3. Run Measurements for Each Axis

Run each `$DIR` twice with `$SQLEW_DIR` and `$VANILLA_DIR`, and record the results.

### 4. Normalization Calculation

```bash
# per-10K-chars rate = (total keyword occurrences / total thinking block characters) × 10000
normalize() {
  local count="$1" total_chars="$2"
  echo "scale=2; $count * 10000 / $total_chars" | bc
}
```

---

## Report Template

```markdown
# CoT Qualitative Analysis Report: At Turn N (sqlew version vs vanilla version)

## Analysis Conditions

| Item | Value |
|------|-----|
| Target sessions (sqlew) | (list of session IDs) |
| Target sessions (vanilla) | (list of session IDs) |
| Cutoff timestamp | YYYY-MM-DDTHH:MM:SSZ |
| Target turn range | Turn 1 through Turn N |

## Axis 1: Thinking Depth & Structure

| Metric | sqlew | vanilla | Difference |
|------|---------|-----------|------|
| Total thinking block characters | | | |
| Number of thinking blocks | | | |
| Average block length (chars) | | | |
| Numbered lists (abs / per-10K) | | | |
| Bullet points (abs / per-10K) | | | |
| Header-like structures (abs / per-10K) | | | |
| **Total structural markers (per-10K)** | | | |

## Axis 2: Architecture Awareness

| Keyword | sqlew (abs) | vanilla (abs) | sqlew (per-10K) | vanilla (per-10K) |
|-----------|--------------|----------------|----------------|-----------------|
| (each keyword) | | | | |
| **Total** | | | | |

## Axis 3: Decision Rationale Quality

| Keyword | sqlew (abs) | vanilla (abs) | sqlew (per-10K) | vanilla (per-10K) |
|-----------|--------------|----------------|----------------|-----------------|
| (each keyword) | | | | |
| **Total** | | | | |

## Axis 4: Backtracking & Iteration

| Keyword | sqlew (abs) | vanilla (abs) | sqlew (per-10K) | vanilla (per-10K) |
|-----------|--------------|----------------|----------------|-----------------|
| (each keyword) | | | | |
| **Total** | | | | |

## Axis 5: Tool Usage Patterns

| Category | sqlew | vanilla | sqlew (%) | vanilla (%) |
|----------|---------|-----------|-----------|-------------|
| Exploration (explore) | | | | |
| Execution (execute) | | | | |
| Planning (plan) | | | | |
| sqlew-specific | | | | |
| **Total** | | | | |

## Axis 6: Test Strategy Thinking

| Keyword | sqlew (abs) | vanilla (abs) | sqlew (per-10K) | vanilla (per-10K) |
|-----------|--------------|----------------|----------------|-----------------|
| (each keyword) | | | | |
| **Total** | | | | |

## Axis 7: Past Decision Reference

| Keyword | sqlew (abs) | vanilla (abs) | sqlew (per-10K) | vanilla (per-10K) |
|-----------|--------------|----------------|----------------|-----------------|
| (each keyword) | | | | |
| **Total** | | | | |

## Overall Discussion

### Most Notable Differences (Top 3)

1. ...
2. ...
3. ...

### Interpretation and Hypotheses

(Interpretation integrating results from each axis)

### Comparison Points for Turn N+M

(Predictions of changes to focus on in the next analysis)
```

---

## Interpretation Guidelines

### How to Read the Numbers

- **per-10K-chars rate**: Number of occurrences per 10,000 characters of thinking blocks. A metric to distinguish whether differences in absolute numbers are due to differences in thinking volume or differences in density.
- **Difference > 20%**: Considered a significant difference. However, if the absolute count is small (< 10), it is likely noise.
- **Category ratio (Axis 5)**: The proportion of each category relative to total tool usage. High exploration ratio = cautious/information-gathering oriented; high execution ratio = efficiency oriented.

### Notes

1. **Asymmetry in thinking block volume**: The sqlew version may have increased thinking volume due to the overhead of sqlew references. Comparing by density (per-10K) is important.
2. **Context-dependence of keywords**: "test" is counted under "Test Strategy Thinking," but may simply be a procedural description like "run a test." This is a limitation of quantitative analysis.
3. **Variance between sessions**: Since the difficulty of each Turn differs, per-Turn analysis should also be referenced.
4. **Human intervention**: The content and timing of user messages affect CoT. It is assumed that the user prompts are identical in both versions.
5. **Causation vs. correlation**: If the sqlew version shows higher numbers, it cannot be determined whether this is due to sqlew, subtle prompt differences, or chance. Look for consistency of trends across multiple time points.

### Expected Tendencies

| Axis | Interpretation when sqlew version is higher | Interpretation when vanilla version is higher |
|----|----------------------|------------------------|
| Axis 1 (Structure) | Interaction with tools structures thinking | Natural thinking flow is unimpeded |
| Axis 2 (Architecture) | Design awareness promoted by tools | Design processed internally (implicit knowledge) |
| Axis 3 (Rationale) | Rationale made explicit for decision recording | Rationale omitted for efficiency |
| Axis 4 (Backtracking) | Constraint checks may reduce backtracking | Increased trial-and-error due to lack of prior information |
| Axis 5 (Tools) | sqlew-specific tools add overhead | Completed with only exploration/execution |
| Axis 6 (Testing) | Test strategy recorded as constraint → increased awareness | Testing implicitly handled as part of implementation |
| Axis 7 (Reference) | Explicit references to past decisions | Implicit consistency (dependent on context window) |
