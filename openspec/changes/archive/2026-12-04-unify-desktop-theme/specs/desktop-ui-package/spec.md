## MODIFIED Requirements

### Requirement: React and TypeScript UI stack

The `ui` package SHALL implement desktop UI with React 18, TypeScript, and Ant Design, compiled by Vite, and SHALL render every trusted desktop surface with one shared light/dark Ant Design theme supplied by the desktop theme system.

#### Scenario: Source conventions
- **WHEN** developers inspect `packages/ui/src/`
- **THEN** UI modules SHALL be `.ts`/`.tsx` files with React components
- **AND** the package SHALL compile with TypeScript strict mode
- **AND** it SHALL NOT contain frameworkless DOM page controllers written in plain JavaScript

#### Scenario: Ant Design theming
- **WHEN** a trusted page renders Ant Design components
- **THEN** the shell, section, capture, omnibox, and chat pages SHALL obtain their Ant Design theme from the shared desktop theme configuration
- **AND** no page SHALL declare its own inline `ConfigProvider` palette overrides
- **AND** the chat page SHALL use the same palette as the chrome instead of an independent theme
- **AND** the page SHALL load Ant Design and React from the local application bundle rather than a CDN

#### Scenario: Theme switching
- **WHEN** the resolved theme mode is light or dark
- **THEN** every trusted page SHALL apply the matching Ant Design algorithm and palette
- **AND** the page SHALL apply the matching semantic CSS variables so page-level styles agree with Ant Design components

#### Scenario: Single source of truth
- **WHEN** developers inspect palette values in the UI package
- **THEN** they SHALL be defined only in `src/theme/tokens.ts`
- **AND** no entry, component, or stylesheet SHALL hard-code a palette color that duplicates a token
