## ADDED Requirements

### Requirement: Headerless section pages

Each non-Home section surface SHALL delegate its destination title to the title band, SHALL NOT render a duplicate page-level title or subtitle header, and SHALL keep the functional controls that previously lived in that header reachable from the page.

#### Scenario: No duplicate title

- **WHEN** the user opens 媒体库, 下载, 标签, 任务, or 设置
- **THEN** the page SHALL NOT render its own title and subtitle header
- **AND** the destination title SHALL remain visible in the title band

#### Scenario: Media library controls remain

- **WHEN** the 媒体库 page renders without its title header
- **THEN** the 媒体库 / 回收站 view switch, the item total, the trash size, and the VFS connection state SHALL be shown in the title band
- **AND** the trash bulk actions SHALL remain reachable inside the page
- **AND** switching to 回收站 SHALL remain possible without a page-level title

#### Scenario: Tags refresh remains

- **WHEN** the 标签 page renders without its title header
- **THEN** the refresh-tag action SHALL remain reachable from the AI tag vocabulary card

#### Scenario: Downloads actions remain

- **WHEN** the 下载 page renders without its title header
- **THEN** the download count and the clear-completed action SHALL remain reachable in a top action row

### Requirement: Uniform section page inset

Every non-Home section page SHALL inset its content by a uniform 6px from the content region edges while continuing to fill the content region. Padding inside cards, search rows, and other controls SHALL remain governed by those controls.

#### Scenario: Consistent inset across sections

- **WHEN** any of 媒体库, 下载, 标签, 任务, or 设置 is active
- **THEN** the page content SHALL be inset 6px from the top, right, bottom, and left content edges
- **AND** the first row of cards or controls SHALL align on that inset

#### Scenario: Media library fills the inset region

- **WHEN** the 媒体库 page renders
- **THEN** the masonry library surface SHALL fill the content region inside the 6px inset
- **AND** search, filtering, selection, and the media grid SHALL continue to work

#### Scenario: Downloads scrolls within the page

- **WHEN** the 下载 list grows past the visible height
- **THEN** the list SHALL scroll inside the page without clipping the top action row
- **AND** the page SHALL NOT produce a second outer scrollbar
