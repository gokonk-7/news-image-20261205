# The World in One Day — Saturday 5 December 2026

[![make.fun](https://make.fun/badge/news-image-20261205.svg)](https://make.fun/bounty/news-image-20261205)
[![make.fun rank](https://make.fun/badge/news-image-20261205/gokonk-7/news-image-20261205/rank.svg)](https://make.fun/bounty/news-image-20261205)
[![make.fun reward](https://make.fun/badge/news-image-20261205/gokonk-7/news-image-20261205/reward.svg)](https://make.fun/bounty/news-image-20261205)

An entry for the make.fun competition
[news-image-20261205](https://make.fun/bounty/news-image-20261205)
("Sum up 5 December's world news in one image", $100 pool, 50 places paid).

## What it is

A newspaper-style infographic, drawn entirely by code, that sums up
Saturday 5 December 2026 in six stories from around the globe:

1. **First U.S. military execution in 65 years** — Nidal Hasan, the 2009
   Fort Hood gunman, faces a firing squad in Texas; the Supreme Court
   refused overnight to stop it.
2. **Mystery plane drops leaflets over Havana** — Cuba calls the flight a
   flagrant violation of its airspace.
3. **Ex-Trump adviser jailed 6 months** — John Bolton sentenced for
   mishandling classified material, fined $2.25 million.
4. **Trump pardons Billie Holiday** — the jazz legend pardoned for her 1947
   drug conviction, one of 63 clemency grants.
5. **India raises its key rate to 6 percent** — the Reserve Bank's biggest
   rise since 2022, as inflation topped 6%.
6. **62 killed in riots in Indonesia's Papua** — police report at least 62
   dead in unrest in the restive eastern region.

A footer strip adds two more items from the day: Kim Jong Un ending his
first state visit to China, and five killed in a blast at Russia's Sarov
nuclear centre. Sources are listed in [NEWS.md](NEWS.md).

## How it works

`main.ts` (Node 22, standard library only) draws the whole image itself:
a tiny RGB canvas, a hand-written 5×7 bitmap font, six geometric
pictograms (scales of justice, a leaflet plane, prison bars, a music note,
a bank front, a crowd), and a minimal PNG encoder built on Node's `zlib`.
No network, no files read, no clock, no randomness — two runs write
byte-identical output.

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
# writes out/entry.png — 1024x1024, ~21 KB
```

## License

MIT — see [LICENSE](LICENSE).
