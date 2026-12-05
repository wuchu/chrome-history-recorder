## ADDED Requirements

### Requirement: Glass surface theme tokens

The shared desktop theme SHALL define glass surface tokens for both the light and dark themes in `src/theme/tokens.ts`, expose matching semantic CSS variables, and make the resolved glass availability available to every trusted renderer. Pages SHALL NOT hard-code glass colors or decide on their own whether native glass is enabled.

#### Scenario: Tokens exist in both themes

- **WHEN** developers inspect the desktop theme palette
- **THEN** glass chrome tint, chat tint, edge, and highlight values SHALL be defined for both light and dark themes
- **AND** the same values SHALL be exposed as semantic CSS variables used by the chrome and chat styles
- **AND** the theme consistency test SHALL assert every glass variable in both theme blocks

#### Scenario: Shared availability state

- **WHEN** a trusted chrome, section, capture, omnibox, or chat page loads
- **THEN** it SHALL obtain glass availability and backend from the desktop host
- **AND** it SHALL apply the shared glass-active class and tokens
- **AND** no page SHALL infer glass availability from the platform on its own

#### Scenario: Opaque equivalents

- **WHEN** glass is unavailable
- **THEN** pages SHALL render the existing opaque surface variables
- **AND** glass-specific variables SHALL NOT alter layout or text contrast

#### Scenario: Theme switching

- **WHEN** the resolved theme changes while glass is active
- **THEN** every trusted page SHALL apply the matching theme's glass variables
- **AND** Ant Design components SHALL continue to use the same resolved theme algorithm
