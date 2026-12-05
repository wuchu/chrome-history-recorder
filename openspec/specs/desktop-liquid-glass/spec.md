# desktop-liquid-glass Specification

## Purpose

Defines native macOS Liquid Glass for the desktop shell: region-scoped material behind the title band, navigation rail, and Copilot chat, with layout-driven geometry, dual-theme adaptation, readable content surfaces, and deterministic fallback.

## Requirements
### Requirement: Native macOS glass material

On macOS 26 or later, when glass is enabled, the trusted desktop application SHALL render the title band, Home toolbar row, navigation rail, docked chat column, and floating chat window over a native `NSGlassEffectView` material placed below the web content views. The material SHALL show the desktop backdrop through transparent renderer canvases, SHALL NOT intercept pointer input, and SHALL leave native traffic lights, drag regions, resize edges, window shadow, and window corners functional.

#### Scenario: Apply glass on launch
- **WHEN** the desktop app launches on macOS 26 or later with glass enabled
- **THEN** the title band and navigation rail SHALL render over native glass
- **AND** the native traffic lights SHALL remain visible and functional within the reserved area
- **AND** pressing and dragging a non-interactive part of the title band SHALL still move the window
- **AND** interactive controls in the band SHALL still receive clicks instead of starting a drag

#### Scenario: Floating chat glass
- **WHEN** the Copilot chat is floating as a sidecar window
- **THEN** the sidecar window SHALL render over a full-window glass region with rounded corners
- **AND** the chat renderer canvas SHALL be transparent so the material is visible

#### Scenario: Docked chat glass
- **WHEN** the Copilot chat is docked
- **THEN** the docked chat column SHALL render over a glass region that matches its layout rectangle
- **AND** browser and section content SHALL NOT be covered by that region

#### Scenario: Material does not intercept input
- **WHEN** any glass region is present
- **THEN** pointer input SHALL reach the chrome, chat, browser, or section view above it
- **AND** the glass layer SHALL NOT add a hit target of its own

### Requirement: Glass geometry follows layout

Glass regions SHALL be derived from the same layout model that positions the window chrome, and SHALL be updated whenever that layout changes.

#### Scenario: Window resize
- **WHEN** the window is resized, maximized, or restored
- **THEN** the title band, Home toolbar row, navigation rail, and docked chat regions SHALL match their new content rectangles
- **AND** no region SHALL overlap another region

#### Scenario: Navigation rail collapse or expand
- **WHEN** the user collapses or expands the navigation rail
- **THEN** the rail glass region SHALL match the collapsed or expanded rail width
- **AND** the Home toolbar region SHALL start at the new rail edge

#### Scenario: Chat presentation change
- **WHEN** the chat switches between floating, docked, and off
- **THEN** the docked chat region SHALL be added, updated, or removed to match the presentation
- **AND** the floating chat window SHALL keep its own full-window glass region

#### Scenario: Home-only toolbar region
- **WHEN** a non-Home destination is active
- **THEN** the Home toolbar glass region SHALL NOT be present
- **AND** the title band and navigation rail regions SHALL remain

### Requirement: Dual-theme glass adaptation

The glass material and every glass tint SHALL follow the resolved application theme, not only the operating system appearance.

#### Scenario: Forced dark theme
- **WHEN** the user selects the dark theme while the operating system is light
- **THEN** the native material appearance and the chrome and chat tints SHALL switch to dark
- **AND** text and controls SHALL keep the dark theme palette

#### Scenario: Forced light theme
- **WHEN** the user selects the light theme while the operating system is dark
- **THEN** the native material appearance and the chrome and chat tints SHALL switch to light
- **AND** text and controls SHALL keep the light theme palette

#### Scenario: System theme changes while running
- **WHEN** the theme mode is `system` and the operating system appearance changes
- **THEN** the material appearance and tints SHALL update without an app relaunch

### Requirement: Readable content over glass

Glass SHALL be limited to the chrome and canvas layer. Chat content surfaces SHALL retain a high-opacity content material so messages, approvals, the tool timeline, and the composer remain legible over any desktop backdrop.

#### Scenario: Busy wallpaper
- **WHEN** a high-contrast or detailed wallpaper is behind the window
- **THEN** chat messages, approval cards, tool timeline rows, and the composer SHALL keep a high-opacity background
- **AND** their text SHALL remain legible
- **AND** the glass canvas SHALL NOT reduce text contrast below the readable threshold of the active theme

#### Scenario: Surface distinction survives glass
- **WHEN** Home is active and glass is enabled
- **THEN** the tab-strip frame, toolbar, and active tab surfaces SHALL remain visually distinguishable through their translucent tints
- **AND** the active tab SHALL still read as attached to the toolbar row

### Requirement: Graceful degradation and diagnostics

Glass SHALL degrade deterministically, and the host SHALL report the active backend and reason to every trusted renderer.

#### Scenario: Non-macOS platforms
- **WHEN** the app runs on Windows or Linux
- **THEN** no native glass SHALL be requested or reported as enabled
- **AND** the chrome and chat surfaces SHALL render with the existing opaque backgrounds

#### Scenario: Unsupported macOS version
- **WHEN** the app runs on macOS without `NSGlassEffectView`
- **THEN** the app SHALL use the classic `NSVisualEffectView` blur material when glass is enabled
- **AND** the reported backend SHALL identify the classic material

#### Scenario: Reduce Transparency
- **WHEN** the macOS Reduce Transparency accessibility setting is enabled
- **THEN** glass SHALL be treated as unavailable
- **AND** the chrome and chat surfaces SHALL render opaque

#### Scenario: Fullscreen
- **WHEN** the main window enters native fullscreen
- **THEN** glass regions SHALL be removed and reported as disabled
- **WHEN** the window leaves fullscreen
- **THEN** glass regions SHALL be restored

#### Scenario: Disabled by diagnostics
- **WHEN** glass is disabled through the runtime diagnostic switch
- **THEN** no native glass region SHALL be created
- **AND** the UI SHALL render with the existing opaque surfaces
- **AND** the glass state SHALL report `enabled: false` with a reason
