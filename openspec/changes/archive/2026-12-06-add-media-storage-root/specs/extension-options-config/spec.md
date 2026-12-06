## MODIFIED Requirements

### Requirement: Console section grouping of configuration sections
The Options page SHALL group its existing configuration and management sections under the console navigation.

#### Scenario: Tags section hosts tag governance
- **WHEN** the user opens the Tags section
- **THEN** the page SHALL show the AI tag vocabulary, system tags, and tag governance actions
- **AND** renaming, merging, deleting, and pinning tags SHALL keep their existing behavior

#### Scenario: No Tasks section
- **WHEN** the Options navigation renders
- **THEN** it SHALL NOT show a Tasks section
- **AND** it SHALL NOT show media archive cards, archive task progress, or archive controls

#### Scenario: Settings section hosts program configuration
- **WHEN** the user opens the Settings section
- **THEN** the page SHALL show VFS service status, workspace storage, media storage directory, video capture settings, the dedicated Ollama card, media index maintenance, and theme controls
- **AND** the Ollama card SHALL contain Ollama availability, endpoint, vision model, output language, and chat concurrency controls
- **AND** each existing setting SHALL keep its current persistence and feedback behavior

#### Scenario: Media storage directory card
- **WHEN** the media storage directory card renders
- **THEN** it SHALL show the configured path and the default `<workspace>/blobs`
- **AND** it SHALL validate absolute, existing, writable directories and reject invalid paths with a visible reason
- **AND** it SHALL warn that existing blobs are not moved automatically
- **AND** after saving a different path it SHALL show a restart prompt, because the new root takes effect only after the backend restarts

#### Scenario: Existing configuration behavior is preserved
- **WHEN** a configuration action runs from its new section
- **THEN** the Options page SHALL continue to read and write configuration through the app RPC path
- **AND** it SHALL continue to report save failures without presenting them as successful

## REMOVED Requirements

### Requirement: Media archive task card

**Reason**: The archive module and its Options card are removed; media storage is configured directly in Settings.

**Migration**: Use the Settings > 媒体存储目录 card and the `media-storage-root` capability.
