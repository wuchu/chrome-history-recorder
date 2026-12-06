## ADDED Requirements

### Requirement: Media model capability warning

The 自动任务 task editor SHALL warn when the selected provider model does not appear to accept image input, using a normalized model-name heuristic. The warning SHALL be advisory and SHALL NOT block saving or running the task. When an image action fails for a model that appears text-only, the run result SHALL include an actionable reason.

#### Scenario: Warn for a text-only model

- **WHEN** the user selects or edits a task whose model name lacks any vision marker
- **THEN** the editor SHALL show an advisory warning that tagging and renaming may fail
- **AND** the user SHALL still be able to save and run the task

#### Scenario: Normalize separators before matching

- **WHEN** a model name uses separators such as `Gemma-4` or `qwen2.5-vl`
- **THEN** the warning heuristic SHALL normalize the name and its markers before matching
- **AND** a model that matches after normalization SHALL NOT be flagged

#### Scenario: Actionable run failure

- **WHEN** `process_media` fails to classify or rename with a model that appears text-only
- **THEN** the tool result SHALL include a reason that points to choosing an image-capable model
- **AND** the task SHALL remain enabled for later runs
