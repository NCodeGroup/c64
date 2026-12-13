// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The ROM manager's panel (docs/designs/emulator-design.md, section 9): the profile in use, with buttons that add a
// profile, delete the profile in use while another is left, and rename it; for each slot a button that chooses its
// image, the image's identity, its CRC32 and a button that empties the slot; the warnings about the profile; and a
// notice where the browser keeps nothing between visits.

import {
  Alert,
  Button,
  NativeSelect,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import { type ChangeEvent, type ReactElement, useRef } from 'react';
import type { RomKind } from '../lookups/roms.ts';
import { ROM_KIND_NAMES, ROM_SLOTS, romIdentity } from '../roms/identify.ts';
import type { RomBackend, RomIndex } from '../roms/store.ts';
import type { RomSlots, RomWarning } from '../roms/warnings.ts';

export interface RomPanelProps {
  readonly index: RomIndex;
  /** The images of the profile in use. */
  readonly slots: RomSlots;
  readonly warnings: readonly RomWarning[];
  /** Where the manager keeps the images. */
  readonly storage: RomBackend['kind'];
  readonly disabled: boolean;
  readonly onChoose: (slot: RomKind, file: File) => void;
  readonly onCreateProfile: () => void;
  readonly onSelectProfile: (id: string) => void;
  readonly onRenameProfile: (id: string, name: string) => void;
  readonly onDeleteProfile: (id: string) => void;
  readonly onRemove: (slot: RomKind) => void;
}

export function RomPanel(props: RomPanelProps): ReactElement {
  const { index, slots, warnings, storage, disabled, onChoose, onCreateProfile, onSelectProfile } = props;
  const { onRenameProfile, onDeleteProfile, onRemove } = props;
  const name = useRef<HTMLInputElement>(null);
  const active = index.profiles.find((profile) => profile.id === index.active);

  /** Passes on the file the input holds, emptying the input so that the same file can be chosen again. */
  const choose = (slot: RomKind) => (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file !== undefined) {
      onChoose(slot, file);
    }
  };

  return (
    <section aria-labelledby="roms-title">
      <Typography id="roms-title" variant="h6" component="h2">
        ROMs
      </Typography>
      <Stack spacing={1}>
        {storage === 'memory' && (
          <Alert id="rom-storage-session" severity="info">
            This browser keeps nothing for the page between visits, so the ROM images are kept for this session only.
          </Alert>
        )}
        <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
          <NativeSelect
            value={index.active}
            disabled={disabled}
            onChange={(event) => onSelectProfile(event.target.value)}
            inputProps={{ id: 'rom-profile', 'aria-label': 'ROM profile' }}
          >
            {index.profiles.map((profile) => (
              <option key={profile.id} value={profile.id}>
                {profile.name}
              </option>
            ))}
          </NativeSelect>
          <Button id="rom-new-profile" variant="outlined" disabled={disabled} onClick={onCreateProfile}>
            New profile
          </Button>
          <Button
            id="rom-delete-profile"
            variant="outlined"
            disabled={disabled || index.profiles.length === 1}
            onClick={() => onDeleteProfile(index.active)}
          >
            Delete profile
          </Button>
        </Stack>
        <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
          <TextField
            key={index.active}
            id="rom-profile-name"
            label="Profile name"
            size="small"
            defaultValue={active?.name}
            inputRef={name}
            disabled={disabled}
          />
          <Button
            id="rom-rename-profile"
            variant="outlined"
            disabled={disabled}
            onClick={() => onRenameProfile(index.active, name.current?.value ?? '')}
          >
            Rename
          </Button>
        </Stack>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Slot</TableCell>
              <TableCell>Image</TableCell>
              <TableCell>CRC32</TableCell>
              <TableCell />
            </TableRow>
          </TableHead>
          <TableBody>
            {ROM_SLOTS.map((slot) => (
              <TableRow key={slot}>
                <TableCell component="th" scope="row">
                  <Button component="label" variant="outlined" disabled={disabled}>
                    {ROM_KIND_NAMES[slot]}
                    <input id={`rom-${slot}`} type="file" hidden disabled={disabled} onChange={choose(slot)} />
                  </Button>
                </TableCell>
                <TableCell id={`rom-${slot}-identity`}>{romIdentity(slots[slot])}</TableCell>
                <TableCell id={`rom-${slot}-crc32`}>{slots[slot]?.crc32 ?? ''}</TableCell>
                <TableCell>
                  <Button
                    id={`rom-${slot}-remove`}
                    size="small"
                    aria-label={`Remove the ${ROM_KIND_NAMES[slot]} image`}
                    disabled={disabled || slots[slot] === undefined}
                    onClick={() => onRemove(slot)}
                  >
                    Remove
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {warnings.map((warning) => (
          <Alert
            key={`${warning.code}-${warning.slot}`}
            id={`rom-warning-${warning.code}-${warning.slot}`}
            severity="warning"
          >
            {warning.text}
          </Alert>
        ))}
      </Stack>
    </section>
  );
}
