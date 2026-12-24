# A7: the four social-post videos (owner, 2026-12-08)

Status: lists sent to the owner; **waiting for the owner's picks** (reply with the numbers). Nothing below is built yet.

## What the videos are
1. StormCat5, "Storm rolls in Friday" (Ohio, **Total Rain**): 9:16, one state lit and the rest dimmed, county lines, rain total builds up across the clip, two-tone headline plate, date/time chip with a progress bar, presenter cutout bottom right.
2. Same post, **Future Radar**: hourly future radar over the same state spotlight, with a day caption ("Friday, Rain across Ohio").
3. Ryan Hall Y'all, **tornado warnings since Saturday afternoon**: dark regional map, each warning polygon pulses in at the moment it was issued, a big counter ticks up (Saturday / Sunday split, Tornado Warning vs PDS), source line.
4. StormCat5, **Monster waves slam the West Coast**: full-bleed wave-height model field over the Pacific, animated across three days, headline plate, day label, legend, logo.

## Feasibility (all four: yes, in our style)
Social Corner already builds clips frame by frame (not in real time), so 1080×1920 and 1080×1350 do not depend on phone speed; data and tiles are loaded before frame 0.
| Video | Data we have | What is new |
|---|---|---|
| 1 Total rain | model GRIB2 reader (`lib/models`), QPF params, basemaps | state spotlight mask, build-up animation, timeline chip, headline plate |
| 2 Future radar | HRRR/RRFS reflectivity hours (Radar & Model Runs) | same kit as 1 (small) |
| 3 Warning counter | NWS warning archive with issue times (Severe Weather History, Tracks + Warnings) | pulse-in animation, counters, day split |
| 4 Wave height | GRIB2 reader | a wave product (NOAA GFS-Wave / WaveWatch III, same NOAA GRIB2 family as GFS): feed to confirm first, color ramp, swell arrows |

## Upgrade list (U) and new-content list (N) sent to the owner
U1 state/region spotlight kit (any state, multi-state, county lines); U2 rain build-up with city callouts and a final "storm total" frame; U3 timeline chip with weekday/time and progress; U4 headline plate editor (two-tone, kicker, theme color or hex); U5 presenter cutout slot (upload once, kept on the device); U6 auto-written captions from the data; U7 warning counter with pulses, per-day split, PDS highlight; U8 swell-direction arrows for waves; U9 platform safe-zone guides; U10 post text, hashtags and alt text saved with each clip.
N1 snowfall build-up for a state or metro; N2 severe-thunderstorm / flash-flood warning counters; N3 storm-report tally (SPC reports popping in, biggest hail/gust); N4 temperature swing ("30° colder by Friday") with front sweep; N5 rain/snow line sweeping a state; N6 wind-gust sweep with peak gust labels; N7 lightning replay with strike counter; N8 hurricane track, cone and landfall countdown; N9 river crest moving down a river with gauge popups; N10 aurora tonight (Kp and view line); N11 this-day-in-weather-history outbreak replay; N12 "how sure are we" ensemble ribbons for snow totals; N13 15-second vertical Daily Brief reel.
