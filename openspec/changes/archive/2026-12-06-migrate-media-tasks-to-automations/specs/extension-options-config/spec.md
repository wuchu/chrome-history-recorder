## MODIFIED Requirements

### Requirement: Console section grouping of configuration sections
The Options page SHALL group its existing configuration and management sections under the console navigation.

#### Scenario: Tags section hosts tag governance
- **WHEN** the user opens the Tags section
- **THEN** the page SHALL show the AI tag vocabulary, system tags, and tag governance actions
- **AND** renaming, merging, deleting, and pinning tags SHALL keep their existing behavior

#### Scenario: Tasks section hosts the archive card
- **WHEN** the user opens the Tasks section
- **THEN** the page SHALL show the media archive card with its own enabled switch, concurrency control, and manual run action
- **AND** it SHALL NOT show AI 分类 or AI 重命名 task cards
- **AND** it SHALL NOT show a classify/rename queue, prompt-template, or scheduler control

#### Scenario: Settings section hosts program configuration
- **WHEN** the user opens the Settings section
- **THEN** the page SHALL show VFS service status, video capture settings, the dedicated Ollama card, media index maintenance, and theme controls
- **AND** the Ollama card SHALL contain Ollama availability, endpoint, vision model, output language, and chat concurrency controls
- **AND** each existing setting SHALL keep its current persistence and feedback behavior

#### Scenario: Existing configuration behavior is preserved
- **WHEN** a configuration action runs from its new section
- **THEN** the Options page SHALL continue to read and write configuration through the app RPC path
- **AND** it SHALL continue to report save failures without presenting them as successful

## REMOVED Requirements

### Requirement: AI prompt template editors

**Reason**: Per-queue prompt-template editors are removed with the special AI task cards.

**Migration**: The built-in classify/rename prompts remain inside `process_media`; no user editing UI is provided in this change.

### Requirement: Queue maintenance section

**Reason**: Queue visibility and maintenance actions are removed with the AI queue.

**Migration**: Pending work is marked `skipped`; automation task threads show processing results.

### Requirement: Live queue updates

**Reason**: The Options page no longer displays queue counts or scheduler state.

**Migration**: Automation activity is visible in the desktop 自动任务 module.

### Requirement: Per-type queue breakdown

**Reason**: There is no per-type AI queue to display.

**Migration**: None; legacy counts remain in storage only.

### Requirement: Per-task controls section

**Reason**: Independent run/pause and concurrency controls for AI task types are removed.

**Migration**: Use the enabled switch on the seeded 自动打标签 and 自动重命名 automation tasks.
