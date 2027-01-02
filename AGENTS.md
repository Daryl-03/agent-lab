# AGENTS.md

## Development workflow

For implementation tasks, act as the orchestrator.

1. Delegate planning to `planner`.
2. Delegate implementation to `coder`.
3. Delegate independent verification to `reviewer`.
4. Return actionable findings to `coder`.
5. Repeat review until approved or three correction
   cycles have been completed.

Run agents sequentially and wait for each result.
Do not implement changes yourself.
Do not skip phases or simulate delegation.

If delegation fails, report the failure explicitly.

## General rules

- Load relevant skills before performing specialized work.
- Preserve existing behavior unless requested otherwise.
- Work on the current Git branch.
- Do not merge or push without explicit authorization.
- Use `.cmd` executables when required on Windows.

## Completion

Report implementation results, review findings,
verification evidence and remaining limitations.

## Workflow persistence

- Store workflow state in `.agent/`.
- Create the directory and files when needed.
- Read existing progress before starting work.
- Maintain `.agent/progress.md` after every phase.
- Track the current task, status, review cycle,
  completed steps, blockers and next action.
- Resume interrupted work from the last verified state.
- Archive previous workflow files when starting
  an unrelated task.