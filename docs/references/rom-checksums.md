# Known ROM images: part numbers, sizes, CRC32 and SHA-1

Retrieved 2026-12-06; MAME's tables read 2026-12-13.

## Sources

- The ROM dumps that VICE ships: https://github.com/VICE-Team/svn-mirror/tree/main/vice/data/C64 and `.../vice/data/DRIVES`. Hashes below were computed here (SHA-1 with `sha1sum`, CRC32 with Python `zlib.crc32`) over the files downloaded at repository head `72b2ec50a890083ab94f228015bf18904d01298d` (2026-12-06). `kernal-901227-03.bin` was last changed in commit `ef0debabd190f1f29892fad624dfd16f55755950`; per-file pins for the other files are UNCONFIRMED.
- Independent check available in VICE source: `vice/src/c64/c64rom.h` defines SHA-1 constants and an additive 16-bit checksum for the KERNAL revisions; our computed SHA-1 values match those constants exactly for all seven KERNALs listed there (marked "matches VICE c64rom.h" below).
- A second published table: MAME's ROM definitions, which give each ROM image's CRC32 and SHA-1, at tag `mame0289`, commit `f34f02505e32c1993c6a782b6814232cbfc74e36` of https://github.com/mamedev/mame, read 2026-12-13: `src/mame/commodore/c64.cpp`, whose sets `c64`, `c64_jp`, `pet64` and `sx64` hold the C64's ROMs, and `src/devices/bus/cbmiec/c1541.cpp`, whose sets `c1540`, `c1541` and `c1541ii` hold the drives'. Both files are BSD-3-Clause by their headers, copyright holder Curt Coder; only their hashes are used. The column "MAME" below says where MAME's table gives the same hash.
- Part-number labels come from VICE's file names and `c64rom.h` comments.

## Licence

The C64 ROMs are Commodore-copyrighted (now Cloanto-owned) and are redistributed by VICE with permission (VICE `COPYING` is GPLv2 for VICE's own code; the ROM redistribution terms are UNCONFIRMED). The project must not commit ROM binaries; reference them by hash only (user-supplied, or fetch in tooling), and decide separately about bundling a free replacement ROM.

## What the emulator uses it for

Validating user-supplied ROMs at load time (identify the KERNAL revision, warn on unknown dumps), selecting revision-specific behaviour (e.g. KERNAL R3 vs R1/R2), and pinning ROM inputs for the test suites.

## C64 ROMs

| Part | Description | Size | SHA-1 | CRC32 | Note | MAME |
|---|---|---|---|---|---|---|
| 901227-01 | KERNAL rev 1 | 8192 | `87cc04d61fc748b82df09856847bb5c2754a2033` | `dce782fa` | matches VICE c64rom.h; VICE additive checksum 54525 | Same SHA-1 and CRC32, `901227-01.u4` in `c64` |
| 901227-02 | KERNAL rev 2 | 8192 | `0e2e4ee3f2d41f00bed72f9ab588b83e306fdb13` | `a5c687b3` | matches c64rom.h; checksum 50955 | Same SHA-1 and CRC32, `901227-02.u4` in `c64` |
| 901227-03 | KERNAL rev 3 (most common) | 8192 | `1d503e56df85a62fee696e7618dc5b4e781df1bb` | `dbe3e7c7` | matches c64rom.h; checksum 50954 | Same SHA-1 and CRC32, `901227-03.u4` in `c64` |
| 906145-02 | KERNAL Japanese | 8192 | `4ff0f11e80f4b57430d8f0c3799ed0f0e0f4565d` | `3a9ef6f1` | matches c64rom.h; checksum 53635 | Same SHA-1 and CRC32, `906145-02.u4` in `c64_jp` |
| 251104-04 | KERNAL SX-64 | 8192 | `aa136e91ecf3c5ac64f696b3dbcbfc5ba0871c98` | `2c5965d4` | matches c64rom.h; checksum 50955 (same as rev 2: the checksum alone is ambiguous; use SHA-1) | Same SHA-1 and CRC32, `251104-04.ud3` in `sx64` |
| 390852-01 | KERNAL C64 Games System | 8192 | `3ad6cc1837c679a11f551ad1cf1a32dd84ace719` | `505365d4` | matches c64rom.h; checksum 46538 | Not this image: `c64gs` holds `390852-01.u4` as one 16,384-byte image, CRC32 `b0a9c2da`, SHA-1 `21940ef5f1bfe67d7537164f7ca130a1095b067a` |
| 901246-01 | KERNAL "educator" / 4064 | 8192 | `6c4fa9465f6091b174df27dfe679499df447503c` | `789c8cc5` | matches c64rom.h; checksum 49680 | Same SHA-1 and CRC32, `901246-01.u4` in `pet64` |
| 901226-01 | BASIC V2 | 8192 | `79015323128650c742a3694c9429aa91f355905e` | `f833d117` | VICE-shipped file | Same SHA-1 and CRC32, `901226-01.u3` in `c64` |
| 901225-01 | Character ROM | 4096 | `adc7c31e18c7c7413d54802ef2f4193da14711aa` | `ec4272ee` | VICE-shipped file | Same SHA-1 and CRC32, `901225-01.u5` in `c64` |
| 906143-02 | Character ROM (Japanese) | 4096 | `0fad19dbcdb12461c99657b2979dbb5c2e47b527` | `1604f6c1` | VICE-shipped file | Same SHA-1 and CRC32, `906143-02.u5` in `c64_jp` |

Every CRC32 above was computed from the VICE file. MAME's table gives the same CRC32 for every row but 390852-01, whose 8,192-byte image it does not list, so that row's SHA-1 has `c64rom.h` as its second source and its CRC32 none.

## 1541 drive ROMs (16 KiB each as VICE ships them)

| Part | Description | Size | SHA-1 | CRC32 | MAME |
|---|---|---|---|---|---|
| 325302-01 + 901229-05 | 1541 (VICE `dos1541-325302-01+901229-05.bin`: two 8 KiB ROMs concatenated, $C000-$DFFF then $E000-$FFFF) | 16384 | `ab16f56989b27d89babe5f89c5a8cb3da71a82f0` | `57224cde` | Same SHA-1 and CRC32 for one 16,384-byte image, which `c1541ii` names `355640-01.u4` and `fsd1` names `fsd1.bin`; `c1541` lists the halves, `325302-01.uab4` (CRC32 `29ae9752`, SHA-1 `8e0547430135ba462525c224e76356bd3d430f11`) and `901229-05 ae.uab5` (CRC32 `361c9f37`, SHA-1 `f5d60777440829e46dc91285e662ba072acd2d8b`) |
| 251968-03 | 1541-II (`dos1541ii-251968-03.bin`) | 16384 | `d3b78c3dbac55f5199f33f3fe0036439811f7fb3` | `899fa3c5` | Same SHA-1 and CRC32, `251968-03.u4` in `c1541ii` |
| 325302+3-01 | 1540 (`dos1540-325302+3-01.bin`) | 16384 | `3477c14e0c79faa445224dad16534f04ed143e44` | `718d42b1` | Only the halves: `325302-01.uab4`, as above, and `325303-01.uab5` (CRC32 `10b39158`, SHA-1 `56dfe79b26f50af4e83fd9604857756d196516b9`) in `c1540` |

The halves: the CRC32 of two files joined end to end follows from the two files' CRC32s and the second's length, as zlib's `crc32_combine` computes it. Joining MAME's `325302-01` and `901229-05`, 8,192 bytes each, gives `57224cde`, the CRC32 of VICE's 1541 file, and joining `325302-01` and `325303-01` gives `718d42b1`, the CRC32 of VICE's 1540 file (computed 2026-12-13). So the 1541 file is 325302-01 at $C000 and 901229-05 at $E000, and the 1540 file 325302-01 then 325303-01, as their names say. The 1540 file's SHA-1 and CRC32 have the VICE file as their only source, since MAME lists only its halves.

## Other C64-family ROMs in the same folder (not hashed here)

`dos1001-901887+8-01`, `dos1551-318008-01`, `dos1570-315090-01`, `dos1571-310654-05`, `dos1571cr-318047-01`, `dos1581-318045-02`, `dos2031-901484-03+05`, `dos2040-901468-06+07`, `dos3040-901468-11-13`, `dos4040-901468-14-16`, `dos9000-300516+7-revC`.

## Recipe to reproduce

```
sha1sum <file>
python -c "import zlib,sys;print('%08x'%zlib.crc32(open(sys.argv[1],'rb').read()))" <file>
```

MAME's hashes are the `CRC(...)` and `SHA1(...)` of each `ROM_LOAD` and `ROMX_LOAD` line in the two files at the tag.
