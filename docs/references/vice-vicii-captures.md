# VICE's VIC-II captures and photographs

This summary covers `VICII/videomode`, `VICII/split-tests/modesplit` and `VICII/vicii_timing` of VICE's test programs:
how their references were made, what their `screenshots/` folders hold, a measurement of the zerox captures where the
core's screen differs from the reference ([vice-testprogs.md](vice-testprogs.md), "The VIC-II programs"), and the
photographs of `vicii_reg_timing.prg`. The set is fetched by `node tools/fetch-test-data.mjs vice-testprogs` and never
committed, and no image of it is stored in the repository.

## Sources

Read 2026-12-14 at the pin of [vice-testprogs.md](vice-testprogs.md#pin), commit
`e7aa2aab2e5ac4208fcd53acd4bb237902149e4f` of `libsidplayfp/VICE-testprogs` (SVN r46309), the set `vice-testprogs` of
`test/data.lock.json`, from a clone made with `git clone --filter=blob:none
https://github.com/libsidplayfp/VICE-testprogs.git` in a scratch folder outside the repository, each file read at the
pin with `git cat-file -p e7aa2aab2e5ac4208fcd53acd4bb237902149e4f:<path>`; the same bytes are served at
`https://raw.githubusercontent.com/libsidplayfp/VICE-testprogs/e7aa2aab2e5ac4208fcd53acd4bb237902149e4f/<path>`. The
files' history is that clone's `git log` at the pin. Lines are counted as `wc -l` counts them; SHA-256 is of the bytes.

The collection has no licence file ([vice-testprogs.md](vice-testprogs.md#licence)); the summary quotes the readmes
briefly and copies no image.

| File | Bytes | Lines | SHA-256 |
| --- | --- | --- | --- |
| `VICII/split-tests/modesplit/README.txt` | 2,752 | 121 | `6c6279c45b4520dbdf475e0aa557a0a9d1a17394005594c518409eb6c3380584` |
| `VICII/split-tests/modesplit/modesplit.prg` | 2,052 | — | `30155e1249056589f4139bbf5f31d138cca723febeac550ef4e44a4a73214a37` |
| `VICII/split-tests/modesplit/references/modesplit.prg.png` | 8,799 | — | `d102212d5e64b8a6736221d6886f8d9784b1aa5f2b88c3e9fb232fddcedfb8f7` |
| `VICII/split-tests/modesplit/screenshots/anim4zerox.sh` | 351 | 11 | `39ad5703891feb1473846f174799ac10c66420c30731e8a362bed90b2b1507c1` |
| `VICII/split-tests/modesplit/screenshots/modesplit-6567r8.jpg` | 1,500,828 | — | `4afd289c10af9a305a590822d70b13c002fb7aa8b30a7ae5b1bd702d414a589d` |
| `VICII/split-tests/modesplit/screenshots/modesplit-6569r3.jpg` | 2,429,295 | — | `20c13ec2f4e72d9452ac071ffa3da7080d373be5964f1cc010e9a6f1f73714ed` |
| `VICII/split-tests/modesplit/screenshots/modesplit-6572.jpg` | 1,021,171 | — | `d2497a6cfcfccee5e2609a52e83a56fc07dc9acb65dc44f32dfe3a77607733d4` |
| `VICII/split-tests/modesplit/screenshots/modesplit-8562r4.jpg` | 1,500,342 | — | `e390217d838b296c63baa2673964745cc6a493e6763ca03470fe643daeb4ff15` |
| `VICII/split-tests/modesplit/screenshots/modesplit-8564.jpg` | 1,526,408 | — | `517c704873061f1b9e16e93c539bda40b5645f99a027b8158b7a509d51e570da` |
| `VICII/split-tests/modesplit/screenshots/modesplit-8564r5.jpg` | 1,497,916 | — | `d81a2feddb329aeca1c1a4de816c994626b19edaeed69b15a5d537e1fed0e7a7` |
| `VICII/split-tests/modesplit/screenshots/modesplit-8565.jpg` | 583,580 | — | `095572cce5a559f08c3f3b9fdfd05d480f4d8763edeff49155ff7e8d0c023274` |
| `VICII/split-tests/modesplit/screenshots/readme.txt` | 821 | 26 | `6ba9557b73fb6c1549a5bf06b3d7f664492da24a2c309d92d13108def063457b` |
| `VICII/split-tests/modesplit/screenshots/zerox-6569r1/6569r1_modesplit.png` | 615,912 | — | `d9132924802c22892b75b2a31d78e3bfd49d30f767367b71eb6b950adfac2965` |
| `VICII/split-tests/modesplit/screenshots/zerox-6569r5_1886_s/6569R5_1886_S_modesplit.png` | 612,278 | — | `c17187461d5a1774a309763fe19140dd597fc7c4d2dd25c22ad667a85732b3a6` |
| `VICII/split-tests/modesplit/screenshots/zerox-8565r2/8565r2_modesplit.png` | 639,610 | — | `d7af0f7352b86b57abacb883a594b8fd4f74860a7bc3e3c6b2b519a433e3d7d5` |
| `VICII/vicii_timing/Makefile` | 905 | 23 | `790091f565ab388146ccfa43dab3890e4bb93178749301376cf81c4b89e2e431` |
| `VICII/vicii_timing/readme.txt` | 432 | 12 | `ed1d69ee27112d84706f8db171715326ffb273df0a0cb5620f51b60e18cba69a` |
| `VICII/vicii_timing/references/vicii_reg_timing-a5.prg.png` | 19,112 | — | `49c047cd9b1a3f07ea5be5479a02b4e9e2cef2a7eb0e9f834c602d793928bb4f` |
| `VICII/vicii_timing/references/vicii_reg_timing-ff.prg.png` | 19,071 | — | `8b2a4beed9abdbef95c9f66a045ddf391a7cdfef4c58da36dc33bd6b2d443dca` |
| `VICII/vicii_timing/references/vicii_reg_timing.prg.png` | 19,112 | — | `3e326cb4a30a79c8b83c3126cded53f946d914627e1011537d88c7e5532b0d6a` |
| `VICII/vicii_timing/screenshots/gpz_6569R5_4786_15.jpg` | 5,470,152 | — | `5e4cee85f59fe6e99fa9a86ca3cf15cbd3402ac869cfc2e420fcae7b9d1baf27` |
| `VICII/vicii_timing/screenshots/gpz_8565R2_0288_22.jpg` | 4,811,817 | — | `5f86d5689d9599cd4d3e08022818d7110436a3f0c0a59fa12d1163d7ee80e43a` |
| `VICII/vicii_timing/screenshots/mr_ammo_6569R5_1886_S.png` | 4,567,978 | — | `cb5719abf517666f5d4472f52ebda86ff8124092b98b0b498ab583a6254b7edf` |
| `VICII/vicii_timing/vicii_reg_timing-a5.prg` | 11,009 | — | `b032137bdc8a0346115c956be3f9b08c2fd696952a6e542bae44b7d3e51aadd2` |
| `VICII/vicii_timing/vicii_reg_timing-ff.prg` | 11,009 | — | `baf5dd35285404b9fc9cfeea2eea155710fea6a92ee205705548ad5952263553` |
| `VICII/vicii_timing/vicii_reg_timing.prg` | 11,009 | — | `9ad68bda6c9c8d44d7fcdcf77631a0eed87347d72a0272f66e7dc0eceb81794d` |
| `VICII/videomode/readme.txt` | 3,948 | 128 | `6613cb1fa6caeeb020f3bfde11fe70d62ba6c33014e7a35ad39564ad540bf388` |
| `VICII/videomode/references/videomode-v.prg.png` | 5,454 | — | `c811943821ce33db18d1fcfeb18df36169a599ef941e5d8b7dba12cdb6b877c3` |
| `VICII/videomode/references/videomode-w.prg.png` | 1,297 | — | `997ad74ead276714cb6f46165a9e94e090c551a58ee7e946c0d26c6d5e9f9303` |
| `VICII/videomode/references/videomode-x.prg.png` | 5,458 | — | `819b9af0661b7f676ac7ecac3e5924f894b8be7302787bbaca867c2b1fe61427` |
| `VICII/videomode/references/videomode-y.prg.png` | 5,491 | — | `65cf6da01ee05495bb3b25422ee210ee6108074f03d815538d1c2108c06fe0c1` |
| `VICII/videomode/references/videomode-z.prg.png` | 5,422 | — | `31739e1a599322ab383823399e9abbad00fb73930e40d4ef9c39f22b10bc6d26` |
| `VICII/videomode/references/videomode1.prg.png` | 5,399 | — | `9a1986c35e2164029f48de332fcb10f716b571f4b7dbac64a7729897346e583a` |
| `VICII/videomode/references/videomode2.prg.png` | 5,588 | — | `d0293a5886426933a1a54927cd8ca1701c5e4f876d01d2b6378f662cbccec075` |
| `VICII/videomode/screenshots/Makefile` | 7,716 | 80 | `2baef6704457eb3df5ba212df8d1dd51ace45372b55947d01fec1c27f2d66611` |
| `VICII/videomode/screenshots/anim4all.sh` | 1,563 | 39 | `7dbd743fe67b478e4aea276ffcb11e61c36480eee0e1be5d7d7a8eb886bf6d3e` |
| `VICII/videomode/screenshots/anim4zerox.sh` | 435 | 14 | `4d5f1f17ec393332e14ce435aed9149a0279be62c073e79850f1051d389eb4f7` |
| `VICII/videomode/screenshots/readme.txt` | 739 | 17 | `9e7c278e6e70bf7c204e49598bb582e335829b06a6ad33c4f00e57f877cddd22` |
| `VICII/videomode/screenshots/zerox-6569r1/6569r1_grid.png` | 171,292 | — | `fff642a49309958d078de52656e397b5c34037173c25e28c7a3ea04efeec6e03` |
| `VICII/videomode/screenshots/zerox-6569r1/6569r1_videomode-v.png` | 456,072 | — | `20fc416863240b20b88afb7504ecba0dc4cdbec645445158bb94a38c3e6fe7ed` |
| `VICII/videomode/screenshots/zerox-6569r1/6569r1_videomode-w.png` | 458,577 | — | `f7dab871b262a75d9b4877892f223001739df1ac92c66a078fdefcf52759c451` |
| `VICII/videomode/screenshots/zerox-6569r1/6569r1_videomode-x.png` | 454,134 | — | `1d68fd8e1f2f12989b5e0fced6105057ca5fae339be1a13a64c50078c5f7ee51` |
| `VICII/videomode/screenshots/zerox-6569r1/6569r1_videomode-y.png` | 457,665 | — | `d3634df889820e51c20d779443b44de650cc9d1de9ab9aece4d5652a4cad8b22` |
| `VICII/videomode/screenshots/zerox-6569r1/6569r1_videomode-z.png` | 461,369 | — | `2b7d0a4471d02784f9da191cabe74139495baf06e8e7a87a2ff53a352c32c3d2` |
| `VICII/videomode/screenshots/zerox-6569r1/6569r1_videomode1.png` | 447,075 | — | `055ff20e7561f5f8cf6cd41a68826a76c58102f671c321ba06c232c7ffdd7789` |
| `VICII/videomode/screenshots/zerox-6569r1/6569r1_videomode2.png` | 444,350 | — | `72039f0b5890c09b0e0b67cd423e420b38d8847c4214dd1d4c08be952f36bb4f` |
| `VICII/videomode/screenshots/zerox-6569r1/readme.txt` | 196 | 8 | `6bc766bc37f537b18fca18148daca860b791fcac7e2ef9d28fa3d803e97d9519` |
| `VICII/videomode/screenshots/zerox-6569r5_1886_s/6569R5_1886_S_grid.png` | 180,729 | — | `2374bacb6c082fe4176ef839fae3f3f78bf1540315c551831273156a60f562ee` |
| `VICII/videomode/screenshots/zerox-6569r5_1886_s/6569R5_1886_S_videomode-v.png` | 412,410 | — | `fd4907de65d5383e4737901da17c57b19a0b7b1be9d7e39c55a37a4815d3971e` |
| `VICII/videomode/screenshots/zerox-6569r5_1886_s/6569R5_1886_S_videomode-w.png` | 413,195 | — | `f86c0c7c2ac6efb677df216535f3affb16046c6e9c0dd2767cfe51014692d95c` |
| `VICII/videomode/screenshots/zerox-6569r5_1886_s/6569R5_1886_S_videomode-x.png` | 409,351 | — | `4cdc25a36707d6331ac59a6259d1ad3e8d2922d5efa8ca98b76bb5e143c787ca` |
| `VICII/videomode/screenshots/zerox-6569r5_1886_s/6569R5_1886_S_videomode-y.png` | 414,323 | — | `075be1f7718c9d11f0f3d5507a788a90ef055d40ffe3c7fd54341fe31b72ec78` |
| `VICII/videomode/screenshots/zerox-6569r5_1886_s/6569R5_1886_S_videomode-z.png` | 419,229 | — | `75f53e2b44cdca3507ec60c7d3390c3706b4abe4dd9dfabe0f8cfb9fcb5d52a4` |
| `VICII/videomode/screenshots/zerox-6569r5_1886_s/6569R5_1886_S_videomode1.png` | 402,117 | — | `4d7739ab6f905334a6d4ad414951f47acf2fb916b39ed731b861bb5d2e046f57` |
| `VICII/videomode/screenshots/zerox-6569r5_1886_s/6569R5_1886_S_videomode2.png` | 399,189 | — | `c9c48cf32b755816aaeff5d85e4a1b159e98e3b8929e1ce48f1c9ccf07d44950` |
| `VICII/videomode/screenshots/zerox-6569r5_1886_s/readme.txt` | 198 | 9 | `b3dd4b7a0644230937af2fc442591ab7e2eeb282b9f93cfeb4b3f69a41269eb7` |
| `VICII/videomode/screenshots/zerox-8565r2/8565r2_grid.png` | 140,004 | — | `2ff60abb8b8d5932091e418e89c6f78dc0b26446cf15e2ac1cca41bea3acb299` |
| `VICII/videomode/screenshots/zerox-8565r2/readme.txt` | 203 | 9 | `b6483b425b0ff9e2262cdbeb5f6aefea8de894ae5d5ba07bb0fc216b80e82ab9` |
| `VICII/videomode/videomode-v.prg` | 420 | — | `697214e26a7854c31a5db3177c98b1f78dab44c6981fd14b1dbefdea69e8d8a2` |
| `VICII/videomode/videomode-w.prg` | 421 | — | `8dee78944bc9b26dfb01b6cdb8afd4ee06b720213735ddf4bedc8d326928bd10` |
| `VICII/videomode/videomode-x.prg` | 421 | — | `48e2a53ca5f5c6ca38d85293e631a1b02674a9a0b2c6ad527235bca3736f1e3d` |
| `VICII/videomode/videomode-y.prg` | 421 | — | `9f7c2b9626e158b6c0e32efcdcfb50c10f3e1f25662e00af3e94a976d781519c` |
| `VICII/videomode/videomode-z.prg` | 437 | — | `3c237a2667a5ce5a6221b165490b971291e3832b6f88c7d5e5364a199905041d` |
| `VICII/videomode/videomode1.prg` | 390 | — | `2fe625b427a0553dead3b33de2f576fefa6607bb025e04417aca3d7810398fc6` |
| `VICII/videomode/videomode2.prg` | 442 | — | `982042852f5f74e55499c8f0de368d66e3a30a05af694dde09c798456254d80e` |
| `crtemulation/grid/grid.png` | 1,153 | — | `50462017a93e6b2c2d9b14153055cc40f8ca9a14bf1ee874aa98f8ac48ae8363` |
| `crtemulation/grid/readme.txt` | 151 | 3 | `07b100a57fa7b162d1185b604605a4675f06aceedd117bbc21aa3ee21d5543fe` |
| `testbench/c64-testlist.in` | 115,948 | 1733 | `3b6f119112e0e602a670e7fd309da38821d7710d4b5d78ad29f4c8b06b98f1b7` |

## How the references were made

The testbench asks for references taken in VICE "with default screen dimensions, with CRT emulation disabled" in the
"pepto" palette ([vice-testprogs.md](vice-testprogs.md), "How results are reported").

`testbench/c64-testlist.in` (2026-12-14): lines 983 to 986 list `modesplit.prg` with `vicii-pal,vicii-old`,
`vicii-pal,vicii-new`, `vicii-ntsc` and `vicii-ntscold`, with no `comment:`; lines 991 to 996 list
`vicii_reg_timing.prg`, `-a5.prg` and `-ff.prg`, each with `vicii-old` and with `vicii-new`, and the options
`warn:vicfetch,comment:unsafe reference`; lines 1002 to 1015 list the seven programs `videomode1.prg`,
`videomode2.prg` and `videomode-v.prg` to `videomode-z.prg`, each with `vicii-old` and with `vicii-new`, and their NTSC
lines 1017 to 1038 too, all with `comment:unsafe reference`.

`VICII/videomode/readme.txt` (2026-12-14), lines 1 to 5: "these tests show various mid-line splits between graphic
modes. these splits do not become effective at character boundaries (as one would expect) but they are delayed by a
varying amount of pixels - caused by propagation delays and analog side effects. the amount of delay may depend on the
type of VICII, and the temperature of the chip."

Same readme, lines 7 to 8: "see the screenshots directory for captures from real hardware, compared to the reference
pictures used for the test suite."; lines 10 to 11: "what kind of splits do actually vary between setups (and
temperature) is still yet to be determined, more captures from real hardware are needed."

Same readme, line 14: 'The reference "screenshots" were crafted to match the supposed expected results.'; lines 16
to 17: "CAUTION: since this is a tedious and error prone process, there might still be errors left. Corrections
welcome!"; lines 20 to 21: "NOTE: it may be notable that, for 8565, the references kept here are all very similar
(identical expect for some pixels) to the output of hoxs64."

Same readme, lines 24 to 58: for each of the seven programs, `<program>.prg.png (PAL 6569)` "- matched against my
breadbox(m1) (gpz,17/12/2025)" and `<program>.prg-8565.png` "- matched against my C64C(m7) (gpz,18/12/2025)"; line 56,
for `videomode-z.prg.png` only: "- matches screenshot (zerox 6569r1,r5)".

Same readme, lines 62 to 78: `videomode-v` "- matches: unseen-nogreydot, unseen-greydot" and "- with zerox-8565r2
shows a one pixel difference in the bottom white dotted line"; `videomode-x` "- shows a one pixel difference in the
transition of the bottom red line to the red/cyan pattern. hard to tell what is right" and "- zerox-6569r5_1886_s does
not match the reference, it seems to match the 8565 reference (?)"; `videomode-z` "- matches: zerox-8565r2" and "-
shows a one pixel difference in the transition of the bottom black line to the red/cyan pattern. hard to tell what is
right"; `videomode2` "- shows some one pixel differences. hard to tell what is right". Lines 80 to 84, TODO: "- we
need more, and more detailed screenshots so the references can be fixed and verified" and "- additional reference (and
testsuite support) for 6569r1 might be needed". Lines 88 to 127 give each program's sequence of modes.

`VICII/split-tests/modesplit/README.txt` (2026-12-14), line 4: the same sentence 'The reference "screenshots" were
crafted to match the supposed expected results.'; lines 6 to 7: the same CAUTION; lines 9 to 18:
`modesplit.prg.png (PAL 6569)` "(matched against my Breadbox, gpz 15/12/2025)", `modesplit.prg-8565.png (PAL 8565)`
"(matched against my C64C, gpz 15/12/2025)", `modesplit.prg-8565early.png (PAL 8565)` "(created from the above, gpz
15/12/2025 - happens to match hoxs64 exactly)", `modesplit.prg-ntsc.png (NTSC 6567)` and
`modesplit.prg-8562.png (NTSC 8562)` "(matched against screenshot(s), gpz 15/12/2025)"; lines 20 to 22: "-R04: changed
code to use videobank 2 ($8000-$bfff) and fill entire videoram with known pattern(s)- this way no garbage will show up
anywhere and automatic testing becomes much more predictable :)".

`VICII/vicii_timing/readme.txt` (2026-12-14), 12 lines, says nothing of how the references were made: line 1
"vicii_timing.prg - combined videomode/color split test by peter wendrich"; lines 6 to 10: "the differently compiled
tests fill the "bitmap" (charset) data with different patterns. the original tests uses 0x5a, while the alternative one
uses 0xa5 or 0xff respectively." and "the only difference(s) caused by this are visible in the EMM and E+B tests."

The only statements on how the `vicii_timing` references were made are commit messages at the pin (git log,
2026-12-14): `8ac555a87a31df35a07637aae432f87c8edfd7b5`, 2019-05-29 15:46:54 UTC, "remove the stabilization debug
rasters to make screenshots more compareable. tweak references to match real c64 better", and
`d97d7167fb941a148714145f4c1d6f2c501e726b`, 2020-01-09 02:36:52 UTC, "updated and fixed with some different patterns
for the bitmap data. the references probably still need tweaking, its very hard to see on a CRT".

So, by their readmes, the references of `VICII/videomode` and `VICII/split-tests/modesplit` are pictures made to match
C64s, not screenshots of VICE; the `vicii_timing` references were tweaked to match a C64 by their commit messages.

## What each screenshots folder holds

`VICII/videomode/screenshots/` (read 2026-12-14) holds `Makefile`, `anim4all.sh`, `anim4encore.sh`, `anim4unseen.sh`,
`anim4zerox.sh`, `readme.txt`, 21 GIF files at its root (`<program>.gif`, `<program>-8565.gif` and `<program>-ntsc.gif`
for the seven programs) and the folders `zerox-6569r1`, `zerox-6569r5_1886_s`, `zerox-8565r2`, `unseen-greydot`,
`unseen-nogreydot`, `unseen-grid`, `encore-6567r8`, `encore-6567r56a`, `magervalp-8580` (no readme) and `david` (one
file, `videomode2_cropped.png`).

Each zerox folder holds, for `grid`, `rmwtest` and the seven programs, the capture `<chip>_<program>.png`, an RGB PNG of
720 by 576 pixels, and its `.gif` and (but `grid`) `.apng` animation; the PAL references of the seven programs are RGBA
PNGs of 384 by 272 pixels (checked 2026-12-14).

- `zerox-6569r1/readme.txt`: "screenshots in this directory were provided by zero-x", '- "old" VICII (6569R1)',
  "- ASSY 250407", "the .gif anims have been created from the original screenshot and the reference pictures (using
  6569)".
- `zerox-6569r5_1886_s/readme.txt`: the same, with '- "old" VICII (6569R5)' and "- ASSY 250466".
- `zerox-8565r2/readme.txt`: the same, with '- "new" VICII (8565)', "- ASSY 250469 rev 4" and "(using 8565)".
- `unseen-greydot/readme.txt` and `unseen-nogreydot/readme.txt`: "provided by unseen", '- "new" VICII (8565)', "- ASSY
  250469"; 'board/VICII was "warm", showing grey dots (most noteable in rwmtest)' and 'board/VICII was "cold", showing
  no grey dots (most noteable in rwmtest)'.
- `screenshots/readme.txt` (17 lines): the Makefile makes animations as ".gif format (which all viewers can show,
  however they are 256 colors only and that may be problematic and not allow to see all details)" and ".apng format
  (which is truecolor, ...)"; "The animation(s) in this (root) dir contain one frame for each tested machine/ chip."
  and "The animation(s) in the individual directories contain the reference data, and the screenshot(s)."

Two scripts make the animations:

- `anim4all.sh` (39 lines) builds, for each program, `<program>.gif` from the 6569R1 and the 6569R5 captures, each
  cropped to `720x576+0+0`, as `magick -delay 100 -loop 0 -dispose Background temp2.png temp3.png ./$1.gif` (line 10);
  line 9, which also adds the reference, resized with `-resize 171%x200% -page +35+4`, as the first frame, is commented
  out. `<program>-8565.gif` holds the zerox 8565R2 capture and the two unseen captures (those resized
  `-resize 96%x100% -page +0+3`), and `<program>-ntsc.gif` the two encore captures; their reference frames (the
  `-8565` reference at `171%x200% +35+4`, the `_ntsc` one at `165%x200% +33-13`) are commented out too (lines 18, 26).
- `anim4zerox.sh` (14 lines), which the Makefile runs for each zerox capture with its reference (the plain reference
  for the two 6569s, the `-8565` reference for the 8565R2): `-colors 16 -alpha remove -filter point -resize 171%x200%
  -page +35+4` makes the reference's frame, and the `.gif` holds the capture and then the reference.

So the capture's pixel x of a reference column c is about 35 + 1.71c and its line y of row r about 4 + 2r, by the
scripts; "Measuring the captures" gives the measured mapping.

`VICII/split-tests/modesplit/screenshots/` holds `Makefile`, `anim4zerox.sh` (11 lines; it places the reference with
`-page +35+4`), `readme.txt` (26 lines), the folders `zerox-6569r1`, `zerox-6569r5_1886_s` and `zerox-8565r2` (each with
the `grid` and `modesplit` captures, their `.gif` and `.apng`, and a readme byte-for-byte the same as the `videomode`
folder's of that name) and seven photographs. Its readme, lines 15 to 19: "modesplit:", "- zerox-6569r1 shows
differences", "- zerox-6569r5_1886_s shows differences", "- zerox-8565r2 shows differences", then the same TODO as
`videomode`'s readme. There is no `anim4all.sh`.

The photographs, by `modesplit/README.txt` lines 26 to 121, which name them under `dumps/` (the folder was renamed
`screenshots` on 2017-09-18, commit `d0ab3ee`):

- `modesplit-6567r8.jpg`, Jason Compton, NTSC breadbox, "VIC: MOS/6567R8/2684";
- `modesplit-6569r3.jpg`, tlr, PAL breadbox, "VICII: 6569R3 (guess)";
- `modesplit-6572.jpg`, Thierry, Drean Commodore 64, "VICII: MOS/6572R0/4785 S (ceramic)";
- `modesplit-8562r4.jpg`, Jason Compton, NTSC C64C, "VICII: MOS/8562 R4/4987 24";
- `modesplit-8564.jpg`, Jason Compton, C128D NTSC, "VICII: <unknown>";
- `modesplit-8564r5.jpg`, Jason Compton, C128 NTSC flat, "VICII: MOS/8564R5CA  V 6/4585";
- `modesplit-8565.jpg`, Rubi, "VICII: 8565R2 (guess)".

`VICII/vicii_timing/screenshots/` holds three photographs of a CRT and nothing else: `gpz_6569R5_4786_15.jpg` and
`gpz_8565R2_0288_22.jpg`, MPO files (JPEG with 2 frames) of 4000 by 3000 pixels from a Canon PowerShot SX280 HS, taken
(EXIF DateTimeOriginal, no time zone) 2019:05:29 22:19:27 and 22:21:40, exposure 0.04 s and 1/30 s; and
`mr_ammo_6569R5_1886_S.png`, which is JPEG data despite its name, 4032 by 3024 pixels, iPhone 7, 2019:05:29 20:52:32,
exposure 1/17 s. All three show the whole screen of `vicii_reg_timing` ("VIC-II REGISTER TIMING BY P.WENDRICH"). The
folder holds no zerox capture. Read 2026-12-14 with Python 3.13.18 and Pillow 13.0.0.

## When each file was made

History at the pin (the clone's `git log`, read 2026-12-14):

- `VICII/videomode`: the zerox captures were added 2017-10-23 (`31d3c39`, "added screenshots provided by zero-x"); the
  seven programs last changed 2025-12-20 (`3d4cbce`), which also changed every plain and `-8565` reference of the seven
  but `videomode-w.prg.png`, the readme and the scripts; `videomode-w.prg.png` last changed 2016-05-29 (`b3f86ac`,
  "updated for testbench, added references"), though the readme gives it "matched against my breadbox(m1)
  (gpz,17/12/2025)". `3d4cbce`'s change to `videomode1.tas` rewrites its `fill` routine, which writes the screen and
  colour RAM, and adds comments.
- `VICII/split-tests/modesplit`: the zerox captures were added 2017-11-11 (`7646df7`, "added captures from zerox"); the
  program and its references last changed 2025-12-15 (`6dee9e4`, "updated modesplit program to use bank 2, so no more
  or less random garbage shows up on screen. also updated the references, which might now even work for automatic
  testing :)").
- `VICII/vicii_timing`: `8ac555a` (2019-05-29 15:46:54 UTC) changed the program and its references; the photographs were
  committed 2019-05-29 20:22:13 UTC (`f9978a9`, "added some screenshots"); `9ac4dbc` (2019-12-13, "fix ram init, why
  was that ever commented out?") changed the program and its references again; `d97d716` (2020-01-09) added the `-a5`
  and `-ff` programs and references and changed the plain references. The plain `vicii_reg_timing.prg` at the pin is
  `9ac4dbc`'s.

So the zerox captures show the `videomode` and `modesplit` programs as they were before 2025, and the photographs show
`vicii_reg_timing.prg` as `8ac555a` built it, before `9ac4dbc` and `d97d716`.

## Measuring the captures

Made by a planning run on 2026-12-14 in the planning session's Linux container, with Python 3.13.18 and Pillow 13.0.0
for the PNG files, and the core at commit `34d83be3686bd2538814c051442959e961c3c077` on Node.js 26.15.0 for its screens.
Only the original PNG captures are read: the GIFs hold 256 colours.

The core's screens come from each program run on the Open ROMs patched and compared as
[vice-testprogs.md](vice-testprogs.md), "The VIC-II programs", says. Each scored span below holds only pixels that are
the same in the three runs of the bullet "Comparing on the Open ROMs" of "Reference screenshots", except `videomode-v`
row 100, columns 228 to 231, taken from a run with the glyphs of `#` and the digits copied from the reference of
`videomode-y`; in its columns 230 and 231 the core's and the reference's rows agree, cyan 3.

The method has four steps.

1. Geometry. On each capture line of screenshot rows 150 to 230, the window's left and right edges are where the luma
   crosses halfway between the border's (capture x 20 to 59) and the window's (x 300 to 419). The mean edges are at x
   88.88 and 637.87 on the 6569R1 captures and 88.45 and 637.00 on the 6569R5 captures, 320 columns apart: 1.7156 and
   1.7142 capture pixels a column. The window's top and bottom edges are at about lines 73.45 and 473.55, 200 rows
   apart: 2.000 lines a row. So screenshot row r is capture lines 2r + 4 and 2r + 5, and column c spans capture x
   L + (c - 32)s to L + (c - 31)s, with L the left edge and s the scale.

   The grid captures confirm the mapping: `crtemulation/grid/grid.png` (its readme: 'This "test" shows a grid-like
   pattern which may be helpful when comparing screenshots from different source, in particular when resizing is
   involved.') shows one-pixel white lines whose columns vary by row. A least-squares fit of the line centres of 174
   rows, 13,740 centres, to grid.png's columns gives centre = 34.00 + 1.7142(c + 0.5) on `6569r1_grid.png`,
   33.76 + 1.7142(c + 0.5) on `6569R5_1886_S_grid.png` and 34.36 + 1.7142(c + 0.5) on `8565r2_grid.png`, with residuals
   of median 0.04 and 0.05, 95th percentile 0.13 and 0.13, and maximum 1.44 and 0.64 capture pixels on the two 6569
   captures: under one column.

   The response to one pixel: a one-pixel white line of the grid peaks at luma 90 on the 6569R1 capture, 219 on the
   6569R5 capture and 168 on the 8565R2 capture, against 255 of the white border, 2 capture pixels wide at half height.
2. Colours per chip. For each palette index, the mean Y = 0.299R + 0.587G + 0.114B of the capture pixel nearest the
   centre of each pixel whose five pixels around it in its row hold that index in the core's and the reference's screen
   alike, over the seven `videomode` captures of the chip and both lines of each row. Cyan, 3, has no such run: its Y is
   twice the mean over a stretch of eight pixels alternating cyan with a sampled colour, less that colour's Y (494
   capture lines). The table:

   | Index | Colour | Samples | 6569R1 Y | 6569R5 Y |
   | --- | --- | --- | --- | --- |
   | 0 | black | 9,158 | 4 | 4 |
   | 2 | red | 3,436 | 62 | 83 |
   | 3 | cyan | 494 lines of alternating stretches | 163 | 179 |
   | 6 | blue | 786,218 | 62 | 63 |
   | 7 | yellow | 26 | 250 | 255 |
   | e | light blue | 546,628 | 132 | 127 |

3. Prediction. The core's row and the reference's row, each pixel's Y spread over the capture pixels it covers, capture
   pixel x covering [x - 0.5, x + 0.5), with no blur.
4. Score. Over the capture pixels from the left edge of the span's first column to the right edge of its last, on both
   lines of the row, the sum of squared differences of Y between the capture and each prediction. The verdict is "core"
   where the core's sum is under half the reference's, "reference" where the reference's is under half the core's, and
   "undecided" otherwise.

Check of the row mapping: reading the lines of the row above or below raises the smaller sum of each of the five spans
of rows 100 and 105 other than `videomode-v` row 105 to more than twice its value at the row.

The edge readout, for an edge between black and blue: where the mean Y of the row's two lines crosses 33, halfway
between black (4) and blue (63), interpolated linearly between capture pixels; a screen's edge after column c is at
capture x L + (c + 1 - 32)s. Where both screens agree, at `videomode1` row 36 after column 187, the capture's edge falls
0.25 capture pixels left of the screens' on the 6569R5 and 0.76 on the 6569R1.

What the measurement cannot resolve:

- On the 6569R1, red and blue have the same luma ([palettes.md](palettes.md), "The Pepto / Colodore model", luma levels
  "mc/fr": red 10/8 and blue 8/8, so level 8 for both on the first revision; Y 62 for both on the captures), so a pixel
  that is red in one screen and blue in the other is not told apart there.
- A single pixel of the 6569R1 reaches about a third of its full luma (90 of 255), so a one-pixel difference reads
  weakly.
- Chroma is smeared over several columns (a black pixel next to blue reads U = B - Y of 51 on the 6569R5 and 72 on the
  6569R1, against 23 for a black run), so U and V are not used.
- The captures show the programs of 2017 (section "When each file was made"), so a pixel the later programs draw from
  text the old ones did not draw is not comparable.
- Two chips, of unknown temperature, cannot show how much the splits vary (`videomode/readme.txt` lines 1 to 5).
- The 8565R2 capture is not measured, since `test/vice/vicii.txt` runs these lines as a 6569.
- `vicii_timing` has no capture.

## The core's differences on the captures

The differences are those of [vice-testprogs.md](vice-testprogs.md), "The VIC-II programs" (the planning run of
2026-12-14). For `videomode1.prg` they are those of the core's run with the glyphs of `#` and the digits copied from the
reference of `videomode-y`, which differs from the reference in row 40, columns 92 (core 6, reference 0) and 95 (core 6,
reference e): two pixels, as many as CI's ROM tests report for that line ([vice-testprogs.md](vice-testprogs.md)); CI's
log does not name them.

The spans, with the colours as palette indexes (0 black, 2 red, 3 cyan, 6 blue, 7 yellow, e light blue):

| Program | Row | Columns scored | Columns that differ | Core | Reference | 6569R1: Y error of the core and the reference | 6569R5: Y error of the core and the reference |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `videomode-v.prg` | 100 | 230 to 241 | 232, 233, 234, 235, 239 | e, e, 2, 2, 6 | 2, 6, 6, 6, 2 | 24,763 and 2,306: reference | 358 and 25,480: core |
| `videomode-v.prg` | 105 | 187 to 191 | 189 | 7 | 2 | 21,097 and 31,648: undecided | 23,977 and 21,562: undecided |
| `videomode-w.prg` | 100 | 235 to 239 | 237 | 6 | 0 | 2,469 and 7,361: core | 1,277 and 8,133: core |
| `videomode-x.prg` | 105 | 132 to 137 | 134, 135 | 2, 2 | 6, 6 | 3,156 and 3,157: undecided | 111 and 2,263: core |
| `videomode-x.prg` | 105 | 283 to 287 | 285 | e | 2 | 8,958 and 15,458: undecided | 908 and 8,653: core |
| `videomode-z.prg` | 105 | 214 to 225 | 216, 221, 223 | 2, 3, 3 | 3, 2, 2 | 85,258 and 33,913: reference | 901 and 76,984: core |

The pixels, each with the capture's Y at the pixel's centre, the mean of the row's two lines, then the Y of the core's
colour and of the reference's colour on that capture:

| Program | Row | Column | Core | Reference | 6569R1: capture; core, reference | 6569R5: capture; core, reference |
| --- | --- | --- | --- | --- | --- | --- |
| `videomode-v.prg` | 100 | 232 | e | 2 | 80; 132, 62 | 132; 127, 83 |
| `videomode-v.prg` | 100 | 233 | e | 6 | 70; 132, 62 | 132; 127, 63 |
| `videomode-v.prg` | 100 | 234 | 2 | 6 | 64; 62, 62 | 83; 83, 63 |
| `videomode-v.prg` | 100 | 235 | 2 | 6 | 65; 62, 62 | 83; 83, 63 |
| `videomode-v.prg` | 100 | 239 | 6 | 2 | 59; 62, 62 | 62; 63, 83 |
| `videomode-v.prg` | 105 | 189 | 7 | 2 | 165; 250, 62 | 151; 255, 83 |
| `videomode-w.prg` | 100 | 237 | 6 | 0 | 43; 62, 4 | 62; 63, 4 |
| `videomode-x.prg` | 105 | 134 | 2 | 6 | 75; 62, 62 | 82; 83, 63 |
| `videomode-x.prg` | 105 | 135 | 2 | 6 | 66; 62, 62 | 79; 83, 63 |
| `videomode-x.prg` | 105 | 285 | e | 2 | 110; 132, 62 | 137; 127, 83 |
| `videomode-z.prg` | 105 | 216 | 2 | 3 | 164; 62, 163 | 78; 83, 179 |
| `videomode-z.prg` | 105 | 221 | 3 | 2 | 97; 163, 62 | 177; 179, 83 |
| `videomode-z.prg` | 105 | 223 | 3 | 2 | 87; 163, 62 | 173; 179, 83 |

`videomode1` row 40 and `videomode2` row 110 are read as edges. Neither capture shows the row of `#` nor the row of
digits that the references show, text the programs of 2025-12-20 write; where the screens hold that text, the captures
show blue. So colours are not compared there, and column 95 of `videomode1` row 40 (core 6, reference e), a pixel of
that text, is not comparable. The black of the band before the text is comparable, and the edge readout gives it:

| Program | Row | Edge | Core's edge after column | Reference's edge after column | 6569R1: capture x; core, reference | 6569R5: capture x; core, reference |
| --- | --- | --- | --- | --- | --- | --- |
| `videomode1.prg` | 40 | end of the band, column 92 | 91 | 92 | 193.97; 191.82, 193.53: reference | 193.44; 191.30, 193.02: reference |
| `videomode2.prg` | 110 | end of the band, column 149 | 148 | 149 | 289.93; 289.61, 291.32: core | 289.42; 289.01, 290.73: core |
| `videomode1.prg` | 36 | to black, both screens alike | 187 | 187 | 355.75; 356.51, 356.51 | 355.62; 355.87, 355.87 |

The core's edges hold whatever the character generator holds: in each of its four runs (the bytes as they are,
inverted, XORed with `$55`, and with the copied glyphs), `videomode1` row 40 is black up to column 91 and not black from
column 92, and `videomode2` row 110 holds blue, 6, at column 149 (a planning run, 2026-12-14).

The `videomode2` edge is the weaker reading: before it, the captures show black (Y 6 to 11), where both screens show the
red and cyan of the band, so the 2017 program's band differs there from the one at the pin, and only the edge's place is
read.

Reading the measurement:

- The 6569R5 capture agrees with the core in every luma span it decides, 5 of 6 (`videomode-v` row 105 is undecided on
  both captures), and at the `videomode2` edge, and with the reference at the `videomode1` edge.
- The 6569R1 capture agrees with the core at `videomode-w` row 100 and the `videomode2` edge, with the reference at
  `videomode-v` row 100, `videomode-z` row 105 and the `videomode1` edge, and decides neither span of `videomode-x` row
  105, where columns 134 and 135 are red against blue.
- So the two 6569s differ from each other at `videomode-v` row 100 and `videomode-z` row 105.
- The readme's line 56 says the `videomode-z` reference "matches screenshot (zerox 6569r1,r5)": at row 105 the
  measurement finds that for the 6569R1 only.

`VICII/split-tests/modesplit`: `test/vice/vicii.txt` expects its line to pass, so it has no differing pixel to measure;
its captures date from 2017-11-11, before the program moved to bank 2 on 2025-12-15.

## The photographs of vicii_reg_timing

The photographs of `vicii_reg_timing` were examined on 2026-12-14, whole and in crops of the rows labelled BMM, ECM and
E+B. `gpz_6569R5_4786_15.jpg` and `mr_ammo_6569R5_1886_S.png` show the whole screen, border and window, with the text
legible and each pixel a separate dot, about 10 photograph pixels a C64 pixel across the window (the row of digits, 320
pixels wide, spans about 3,250 photograph pixels).

What they cannot show:

- The column of a pixel, without a fit of the curved screen and the lens.
- A palette index, since the colours are the camera's, white-balanced and exposed over 2 to 3 frames (0.04 s, 1/17 s).
- The program at the pin. At rows 188 to 194, columns 109 to 127, right of the label E+B, the references at the pin show
  vertical bars of light grey, f (`vicii_reg_timing.prg` and `-a5.prg`), or solid light grey (`-ff.prg`), and both
  photographs show horizontal lines: they show `8ac555a`'s program, before `9ac4dbc` and `d97d716`.

So no value is read from them at the 45 pixels of [vice-testprogs.md](vice-testprogs.md), "The VIC-II programs"
(column 109 of rows 172 to 178, core 0 and reference c; columns 120 to 127 of rows 180 to 186, light grey f against
black 0; columns 353 and 355 of rows 197 to 210, core 0 and reference orange 8).

`gpz_8565R2_0288_22.jpg` shows an 8565R2, which `test/vice/vicii.txt` does not run.

## The 45 pixels of vicii_reg_timing

The three programs ran on 2026-12-15 on the core with the Open ROMs, their BASIC line `SYS(2080)` written as
`SYS 2080` as `test/vice/open-roms-vicii-timing.test.ts` does, and on the oracle (VirtualC64 at the pin,
`9ca323a3d51a68aa7a888ad7d948fac8b26ac89a`) from a start state that puts the program in RAM at the core's READY, cycle
176,904, with RUN in the keyboard buffer. Each program writes `$00` to `$D7FF` at master cycle 979,840. The core's
trace and the oracle's were equal for 1,100,000 cycles, and the last whole frames, cropped to the screenshot's 384 × 272
pixels, differed only in the pixels below. The programs draw with a font of their own at `$3000`, so no pixel of the
screen depends on the character generator.

The core's screenshot differs from the reference in 45 pixels, the same in all three programs but for the colour of
group A, in three groups. Rows are the screenshot's, row `r` being raster line `r + 16`, and a run is written as the
palette indexes of its pixels:

| Group | Pixels | Core | Reference | Oracle |
| --- | --- | --- | --- | --- |
| A | Column 109 of rows 172 to 178 | `0` in `vicii_reg_timing.prg`, `f` in `-a5` and `-ff` | `c` in `vicii_reg_timing.prg`, `1` in `-a5` and `-ff` | The reference's |
| B | Rows 180 to 186, columns 121 and 125 (rows 180 to 182), 120 and 124 (rows 183 to 185), 122 and 126 (row 186) | `0`, `f00`, `f00`, `00f`, `00f`, `ff`, `0` | `f`, `0ff`, `0ff`, `ff0`, `ff0`, `00`, `f` | The reference's |
| C | Column 353 of rows 197 and 205, column 355 of rows 201, 202, 209 and 210 | `0` | `8` | The core's |

On the oracle, `-a5.prg` and `-ff.prg` also differ from their references in column 109 of rows 188 to 194, where the
core shows the reference's `f`: the oracle shows `0`.

The causes, each read from the code at the pins (VICE 3.10.0, `4d283a2e7dd59b7e378524878e81ecc7826b700c`):

- **A: the BMM row** writes `$D011` `$3B` in cycle 22 and `$1B` in cycle 26 of rasters 188 to 194, with MCM and ECM
  clear. The step of cycle 27 draws columns 104 to 111, so column 109 is its sixth pixel. The core clears BMM from the
  sixth pixel (design Q14); the oracle's `drawCanvasSlowPath` (`VICIIDraw.cpp` lines 248 to 258) and VICE's
  `draw_graphics8` (`vicii-draw-cycle.c` lines 252 to 256) clear every mode bit from the seventh.
- **B: the ECM row** writes `$D011` `$5B` in cycle 22 and `$1B` in cycle 26 of rasters 196 to 202. The g-access of cycle
  27 is the video matrix's cell 11, character `$40`, colour `$0F`, drawn in the step of cycle 29 as columns 120 to 127.
  The core takes ECM from the written and the delayed register in display state (design Q13), so the mask `$39FF`
  clears bit 9 of the address and it reads `$3001` to `$3007`, `$88 $44 $44 $22 $22 $FF $11`, where the oracle's
  `gAccessAddr65x` (`VICIICycles.cpp` lines 1023 to 1048) and VICE's `vicii_fetch_graphics` (`vicii-fetch.c` lines 163
  to 182 and 239 to 240) take ECM from the written register alone and read `$3201` to `$3207`,
  `$CC $33 $33 $CC $CC $33 $33`. Both addresses are in the program's RAM of `$3000` to `$33FF`, not in the fill of
  `$3400` to `$3FFF`. The bytes differ in 2, 6, 6, 6, 6, 4 and 2 bits of the seven lines of rows 180 to 186.
- **C: the ROL and ASL rows** write `$D016` in cycle 46, and read-modify-write it with the dummy write of the old value
  in cycle 55 and the new value in cycle 56, which clears CSEL and sets MCM, XSCROLL being 1, 2 or 3. The set of border
  pixels is the same in the core, the oracle and VICE for every write that changes CSEL in cycles 55 to 58: the border
  stays open. What differs is the pixel at column 352 plus XSCROLL, the pixel of the step of cycle 58 where the shift
  register loads. VICE's `draw_graphics` loads it at the pixel of XSCROLL in every cycle (`vicii-draw-cycle.c` lines 152
  to 158 and 268 to 294), in cycle 58 from a latch of zeros, which clears the pair and starts a pair 00, the background;
  the oracle sets `sr.canLoad` false in cycle 57 (`VICIICycles.cpp` line 582, `VICIIDraw.cpp` line 367) and the core
  loads only from a fresh g-access. In the six rows the core's pixel there is the second of a multicolour pair, black,
  and in the other ROL and ASL rows it is the background already. This is read from the code and checked against the
  core's frame, and x64sc at the pin draws the background, `8`, in the six pixels (below).

x64sc, built headless at VICE's tag `3.10.0` and run on 2026-12-16 in a planning session's Linux container on the Open
ROMs, with each program's `SYS(2080)` written as `SYS 2080` and with the build and the command line that
[vice.md](vice.md), "Command line used for headless testing", gives for a run without Commodore's ROMs, ran the six
lines of the three programs in `testbench/c64-testlist.in` at the pin of [vice-testprogs.md](vice-testprogs.md): lines
991 to 993 with `vicii-pal,vicii-old`, `MOS6569R3` in its log, and lines 994 to 996 with `vicii-pal,vicii-new`,
`MOS8565`, each with `comment:unsafe reference`. Each program wrote `$00` to `$D7FF`, and each screenshot, 384 by 272
pixels, was compared pixel for pixel through `decodePng` of `test/vice/png.ts` with the program's reference, with the
reference as ADR-1040 corrects it and with the core's screen of the program on the same ROMs, which `runScreenshot` of
`test/vice/screenshot.ts` took in the same session with Node.js 26.15.0:

- As a 6569 x64sc draws each reference's pixels in all 45 pixels of the table, groups A, B and C, the background, `8`,
  in group C. The screenshot of `vicii_reg_timing.prg` equals its reference in every pixel. Those of `-a5.prg` and
  `-ff.prg` differ from their references in column 109 of rows 188 to 194 alone, 7 pixels, where x64sc draws `0`, as the
  oracle does, and the references and the core `f`. So x64sc differs from the core and from the corrected reference in
  the 45 pixels of `vicii_reg_timing.prg` and in 52 pixels of each other program.
- As an 8565 x64sc draws group A's 7 pixels and group C's 6 as the references do, and group B's 32 otherwise. Its
  screenshots differ from their references in 589, 596 and 603 pixels, in rows 28 to 248, and 471 of each program's are
  light grey, `f`, in x64sc's screenshot. No reference of `VICII/vicii_timing` at the pin is named for the 8565, so
  VICE's testbench compares these lines with the plain references too.
- VICE's `cmpscreens`, run on the reference and each screenshot as `x64sc-hooks.sh` runs it for a PAL line
  ([vice-testprogs.md](vice-testprogs.md), "`VICII/spritefetchbug`"), exits 0 for `vicii_reg_timing.prg` as a 6569 and
  255 for the other five lines. Its `-v` names column 109 of row 188 first for `-a5.prg` and `-ff.prg` as a 6569, and
  column 72 of row 28 for each program as an 8565.
- A second run of each line wrote `$00` and a screenshot equal to the first in every byte, though the autostart's random
  delay differs from one run to the next ([vice.md](vice.md), "Command line used for headless testing"). The background
  that x64sc draws in group C's six pixels is the pair 00 that VICE's reload in cycle 58 starts, as the bullet of group
  C reads it in VICE's code
  ([ADR-1042](../decisions/1042-vices-x64sc-draws-the-pixels-of-vicii-timing-past-the-window-as-its-references-do.md)).

On Commodore's ROMs, x64sc, built and run on 2026-12-16 as the third headless build of [vice.md](vice.md), "Command line
used for headless testing", ran the six lines of the three programs as they are, their `SYS(2080)` and all, with
`-drive8type 1541`: as a 6569, `MOS6569R3` in its log, and as an 8565, `MOS8565`. Each program wrote `$00` to `$D7FF`,
and each screenshot equals in every pixel x64sc's screenshot of the same line on the Open ROMs in the same session, in
which, as in the run above, the screenshots of the three programs as a 6569 differ from their references in 0, 7 and 7
pixels, and as an 8565 in 589, 596 and 603. So Commodore's ROMs change no pixel of the six lines, and the comparisons of
the first three bullets above hold for them too.

No capture of a 6569 runs these programs: the folder's photographs show the program of `8ac555a`, which section "The
photographs of vicii_reg_timing" gives.

## What other documents say

ADR-1037 ([1037](../decisions/1037-a-measurement-of-the-6569-corrects-a-vice-reference-screenshot.md)), titled "A
measurement of the 6569 corrects a VICE reference screenshot", says on its line 12: "A reference is a screenshot of
VICE, not a capture of a C64." By their readmes this holds for none of the references of `VICII/videomode` and
`VICII/split-tests/modesplit`. The reference the ADR corrects, `VICII/colorfetchbug/references/main.prg.png`, was added
2022-03-20 (`e44e54b`, "add reference screenshots"), and `VICII/colorfetchbug/readme.txt` says nothing of how it was
made (both read 2026-12-14).
[ADR-1038](../decisions/1038-the-captured-6569r5-decides-where-6569s-differ-and-corrects-a-drawn-reference.md) amends
it: a reference is what its folder's readme and history say it is, and where the two captured 6569s differ the 6569R5's
capture decides.
[ADR-1040](../decisions/1040-the-references-of-vicii-timing-are-corrected-where-the-core-keeps-the-6569r5s-and-the-oracles-pixels.md)
applies it to `VICII/vicii_timing`, which has no capture, as the analogy of the writes of `VICII/videomode` and corrects
the three references in 45 pixels.

`docs/designs/vic-ii.md` ([vic-ii.md](../designs/vic-ii.md)) says "VICE's reference screenshot of
`VICII/split-tests/modesplit`" in section 14 (the g-access after a write that clears ECM) and section 15 (the pixel from
which a cleared BMM shows, and the pair's high bit after MCM clears), and its open questions Q13 and Q14 rest on that
reference. By its readme the reference was "matched against my Breadbox, gpz 15/12/2025". Q13 and Q14 also give what the
captures of `VICII/videomode` show for the same writes, and Q19 what they show after a write that clears MCM with ECM
set.

[vice-testprogs.md](vice-testprogs.md) links this summary from "Reference screenshots", "The VIC-II programs" and the
`modesplit` section.
