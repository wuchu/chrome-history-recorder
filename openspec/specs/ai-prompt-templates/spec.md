# AI Prompt Templates

## Purpose

Provide user-editable AI prompt templates for classification and renaming, with built-in defaults and safe fallback when a template is cleared.

## Requirements

### Requirement: Prompt template storage
The system SHALL store AI prompt templates as part of app configuration, with one template per prompt type (`classify`, `rename`).

#### Scenario: Templates are optional
- **WHEN** app configuration is loaded
- **THEN** the system SHALL treat an absent, empty, or whitespace-only template value as unset

#### Scenario: Templates persist across restarts
- **WHEN** the user saves a template
- **THEN** the system SHALL persist it with the rest of app configuration and apply it to future AI requests

### Requirement: Placeholder substitution
The system SHALL substitute `{{placeholder}}` variables into prompt templates before sending them to the model.

#### Scenario: Substitute classify placeholder
- **WHEN** the classify template contains `{{vocabulary}}`
- **THEN** the system SHALL replace it with the bounded tag vocabulary block

#### Scenario: Unknown placeholders are preserved
- **WHEN** a template contains a placeholder that has no matching value
- **THEN** the system SHALL leave the placeholder text unchanged rather than failing

### Requirement: Built-in defaults and fallback
The system SHALL provide a built-in default template for each prompt type and use it when a template is unset.

#### Scenario: Use default when unset
- **WHEN** a prompt type has no user template
- **THEN** the system SHALL use the built-in default template for that prompt type

#### Scenario: Defaults are recoverable
- **WHEN** the user restores a template to its default
- **THEN** the system SHALL clear the stored override so the built-in default applies

### Requirement: Template reset
The system SHALL allow the user to restore each prompt template to its built-in default from the Options page.

#### Scenario: Reset a template
- **WHEN** the user triggers reset for a template
- **THEN** the system SHALL clear the stored value and display the built-in default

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
