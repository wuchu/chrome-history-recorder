## MODIFIED Requirements

### Requirement: DevTools exposes Ollama model selection

The extension SHALL allow users to discover and select installed Ollama models from the dedicated Options page, queried through the app.

#### Scenario: Load available models

- **WHEN** the user opens the AI configuration area or clicks refresh models
- **THEN** the Options page SHALL request the model list via the Background relay from the app
- **AND** the app SHALL query the configured Ollama endpoint for installed models
- **AND** the Options page SHALL display returned model names as selectable options

#### Scenario: Save selected model

- **WHEN** the user selects an Ollama model
- **THEN** the Options page SHALL update app configuration with the selected model
- **AND** future `process_media` calls SHALL use that model

#### Scenario: Handle model discovery failure

- **WHEN** the configured Ollama endpoint is unavailable or returns an invalid model list
- **THEN** the Options page SHALL keep the current configured model value
- **AND** it SHALL show an actionable error or unavailable status

## REMOVED Requirements

### Requirement: DevTools exposes queue maintenance actions

**Reason**: The AI task queue and its maintenance controls are removed.

**Migration**: Pending work is marked `skipped`; new work is handled by triggered automation tasks.

### Requirement: Media quick actions requeue AI processing

**Reason**: Media quick actions that enqueue classify/rename work are removed.

**Migration**: Captured media is processed by the seeded automation tasks; manual reprocessing is not offered in this change.

### Requirement: Rename means AI filename metadata generation

**Reason**: Rename is now a `process_media` action rather than an extension task workflow.

**Migration**: See `ai-auto-rename` and `media-ai-processing`; display-only rename semantics are preserved.

### Requirement: DevTools exposes per-task scheduler controls

**Reason**: Per-type start/pause controls and scheduler state are removed with the scheduler.

**Migration**: Use the enabled switch on the seeded 自动打标签 and 自动重命名 automation tasks.
