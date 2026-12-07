# Known ROM images: part numbers, sizes, CRC32 and SHA-1

Retrieved 2026-12-06.

## Sources

- The ROM dumps that VICE ships: https://github.com/VICE-Team/svn-mirror/tree/main/vice/data/C64 and `.../vice/data/DRIVES`. Hashes below were computed here (SHA-1 with `sha1sum`, CRC32 with Python `zlib.crc32`) over the files downloaded at repository head `72b2ec50a890083ab94f228015bf18904d01298d` (2026-12-06). `kernal-901227-03.bin` was last changed in commit `ef0debabd190f1f29892fad624dfd16f55755950`; per-file pins for the other files are UNCONFIRMED.
- Independent check available in VICE source: `vice/src/c64/c64rom.h` defines SHA-1 constants and an additive 16-bit checksum for the KERNAL revisions; our computed SHA-1 values match those constants exactly for all seven KERNALs listed there (marked "matches VICE c64rom.h" below). No primary table was found for BASIC, character or drive ROM hashes: the hashes for those are "VICE-shipped file" values only, with no independent confirmation (UNCONFIRMED against a second source such as zimmers.net or the MAME/Redump sets).
- Part-number labels come from VICE's file names and `c64rom.h` comments.

## Licence

The C64 ROMs are Commodore-copyrighted (now Cloanto-owned) and are redistributed by VICE with permission (VICE `COPYING` is GPLv2 for VICE's own code; the ROM redistribution terms are UNCONFIRMED). The project must not commit ROM binaries; reference them by hash only (user-supplied, or fetch in tooling), and decide separately about bundling a free replacement ROM.

## What the emulator uses it for

Validating user-supplied ROMs at load time (identify the KERNAL revision, warn on unknown dumps), selecting revision-specific behaviour (e.g. KERNAL R3 vs R1/R2), and pinning ROM inputs for the test suites.

## C64 ROMs

| Part | Description | Size | SHA-1 | CRC32 | Note |
|---|---|---|---|---|---|
| 901227-01 | KERNAL rev 1 | 8192 | `87cc04d61fc748b82df09856847bb5c2754a2033` | `dce782fa` | matches VICE c64rom.h; VICE additive checksum 54525 |
| 901227-02 | KERNAL rev 2 | 8192 | `0e2e4ee3f2d41f00bed72f9ab588b83e306fdb13` | `a5c687b3` | matches c64rom.h; checksum 50955 |
| 901227-03 | KERNAL rev 3 (most common) | 8192 | `1d503e56df85a62fee696e7618dc5b4e781df1bb` | `dbe3e7c7` | matches c64rom.h; checksum 50954 |
| 906145-02 | KERNAL Japanese | 8192 | `4ff0f11e80f4b57430d8f0c3799ed0f0e0f4565d` | `3a9ef6f1` | matches c64rom.h; checksum 53635 |
| 251104-04 | KERNAL SX-64 | 8192 | `aa136e91ecf3c5ac64f696b3dbcbfc5ba0871c98` | `2c5965d4` | matches c64rom.h; checksum 50955 (same as rev 2: the checksum alone is ambiguous; use SHA-1) |
| 390852-01 | KERNAL C64 Games System | 8192 | `3ad6cc1837c679a11f551ad1cf1a32dd84ace719` | `505365d4` | matches c64rom.h; checksum 46538 |
| 901246-01 | KERNAL "educator" / 4064 | 8192 | `6c4fa9465f6091b174df27dfe679499df447503c` | `789c8cc5` | matches c64rom.h; checksum 49680 |
| 901226-01 | BASIC V2 | 8192 | `79015323128650c742a3694c9429aa91f355905e` | `f833d117` | VICE-shipped file; no independent source: UNCONFIRMED |
| 901225-01 | Character ROM | 4096 | `adc7c31e18c7c7413d54802ef2f4193da14711aa` | `ec4272ee` | VICE-shipped file; UNCONFIRMED |
| 906143-02 | Character ROM (Japanese) | 4096 | `0fad19dbcdb12461c99657b2979dbb5c2e47b527` | `1604f6c1` | VICE-shipped file; UNCONFIRMED |

CRC32 values were computed from the VICE files only; no published CRC32 table was fetched, so every CRC32 above is UNCONFIRMED against a second source (the SHA-1 values of the KERNALs are confirmed by `c64rom.h`).

## 1541 drive ROMs (16 KiB each as VICE ships them)

| Part | Description | Size | SHA-1 | CRC32 |
|---|---|---|---|---|
| 325302-01 + 901229-05 | 1541 (VICE `dos1541-325302-01+901229-05.bin`: two 8 KiB ROMs concatenated, $C000-$DFFF then $E000-$FFFF) | 16384 | `ab16f56989b27d89babe5f89c5a8cb3da71a82f0` | `57224cde` |
| 251968-03 | 1541-II (`dos1541ii-251968-03.bin`) | 16384 | `d3b78c3dbac55f5199f33f3fe0036439811f7fb3` | `899fa3c5` |
| 325302+3-01 | 1540 (`dos1540-325302+3-01.bin`) | 16384 | `3477c14e0c79faa445224dad16534f04ed143e44` | `718d42b1` |

All drive hashes are VICE-shipped-file values; no independent confirmation was found: UNCONFIRMED. Whether the 1541 file's halves correspond to 325302-01 ($C000) and 901229-05 ($E000) is implied by the file name only (UNCONFIRMED).

## Other C64-family ROMs in the same folder (not hashed here)

`dos1001-901887+8-01`, `dos1551-318008-01`, `dos1570-315090-01`, `dos1571-310654-05`, `dos1571cr-318047-01`, `dos1581-318045-02`, `dos2031-901484-03+05`, `dos2040-901468-06+07`, `dos3040-901468-11-13`, `dos4040-901468-14-16`, `dos9000-300516+7-revC`.

## Recipe to reproduce

```
sha1sum <file>
python -c "import zlib,sys;print('%08x'%zlib.crc32(open(sys.argv[1],'rb').read()))" <file>
```
