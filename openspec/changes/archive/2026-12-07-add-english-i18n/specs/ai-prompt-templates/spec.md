## ADDED Requirements

### Requirement: Prompt templates are independent of interface language

Selecting an interface language SHALL NOT change AI prompt templates, generated tags, or generated filenames.

#### Scenario: Switching to English leaves prompts alone

- **WHEN** the user changes the interface language to `English`
- **THEN** the classification and rename templates SHALL remain the values stored in configuration
- **AND** the built-in defaults SHALL remain the Chinese templates
- **AND** tags and filenames produced afterwards SHALL NOT be requested in a different language

#### Scenario: Template editor copy is localized

- **WHEN** the interface language is `English`
- **THEN** the labels, descriptions, and buttons around the prompt template editor SHALL be English
- **AND** the template body the user edits SHALL display their stored template unchanged

#### Scenario: Localized placeholder hints

- **WHEN** the editor lists the placeholders a template accepts
- **THEN** the explanatory text around each placeholder SHALL come from the active catalog
- **AND** the placeholder tokens themselves SHALL remain the literal `{{name}}` forms
