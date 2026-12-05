## MODIFIED Requirements

### Requirement: Approval card

When a pending approval exists for a turn, the chat SHALL render an approval card. The card SHALL always show its title, its source, and the tool name, SHALL place the full arguments inside a `details` element that is closed by default, and SHALL provide allow and deny actions. The allow action SHALL use a solid green treatment and the deny action SHALL use a red treatment. The actions SHALL resolve the pending approval through the desktop bridge and SHALL be disabled while a resolution is in flight.

#### Scenario: Pending approval

- **WHEN** a pending approval is present
- **THEN** the card SHALL show the title, source, and tool name without expanding
- **AND** the arguments `details` SHALL be closed by default
- **AND** the allow action SHALL be solid green and the deny action red

#### Scenario: Allow the call

- **WHEN** the user activates the allow action
- **THEN** the chat SHALL resolve the approval as allowed through the bridge
- **AND** the card SHALL clear when the approval is no longer pending

#### Scenario: Deny the call

- **WHEN** the user activates the deny action
- **THEN** the chat SHALL resolve the approval as denied through the bridge
- **AND** the card SHALL clear when the approval is no longer pending

#### Scenario: Resolution in flight

- **WHEN** an allow or deny resolution has been sent and the state has not updated
- **THEN** both actions SHALL be disabled to prevent duplicate resolutions

#### Scenario: Expand arguments

- **WHEN** the user opens the arguments disclosure
- **THEN** the full arguments SHALL be readable
- **AND** closing it SHALL restore the compact card

#### Scenario: No pending approval

- **WHEN** no approval is pending
- **THEN** no approval card SHALL render
