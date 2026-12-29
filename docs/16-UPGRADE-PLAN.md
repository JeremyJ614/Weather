# Multi App Upgrade List: the plan (owner, 2026-12-23)

Every pick with the owner's own notes, in build order. His full answers: `docs/prototypes/upgrade-2026-12/PICKS.md`. Tick a step when it is live.

**How he wants it built:** push after every step (every 1 to 2 at most) and go straight on, never stop until a whole app's list is done, then report and go on by itself. No SQL prompts, no merging or promoting by him, nothing past a free limit. New designs get an off switch in that app's admin that brings the old look back. New pages stay hidden until he approves each one. Social videos: Facebook Feed size, no sound, a speed control on every one. Date and time wheels are 12-hour am/pm. Two things need an example he approves first: the bolder Weather home (zzw11:22) and the Living Contract (zzs6:1). **Stop at Phase 23 (Spectra)**: he sends his own content first.

**His additions, word for word (they go first in their sections):**
- ZW1: "On the Radar & Model Runs Page, I would like you to redo both of their social share and download button styles like what you get when you share or download both of them. And I want you to make sure the new design is a major upgrade from the old one, and also make sure it works with whatever map is loaded at the time."
- ZW2: "The New Maps don't work for most, if not almost all of the Social Videos in Jays Social Corner. The Data for them and everything else just doesn't load. And I believe that in turn this might mean that it doesn't work for the regular social pages as well, the ones that aren't videos."
- ZW3: "When I use the "Server" option when trying to download or save a social video or any page at all in jays social corner for that matter, it never loads and just says Waiting permanently... make sure that the Server option is configured so it immediately starts loading it, there can't be a wait because weather data goes stale fast."
- ZW4: the floating action button menu from his zip: "keep the way it works and the way it's structured the same, but restyle it with our own style and make sure it looks visually absolutely amazing and if there's any animations they're incredible... create a new menu for the weather center with this for the secondary menu." (zzgx:1 note: "opens smoothly and more slowly... I want it to perform, act and be structured EXACTLY like the .zip file just with a visual upgrade.")
- ZW5: "Storm Chasing Outlook, How Close was it? I would like this video to be upgraded with the same amount of quality, if not better, than the storm chasing replay social videos that were just added. I would like two different versions to be created, one that focuses on the map and locations, and one that focus on the data. But on both of them I want it to show any and all retargeting that the model does. I want to be able to control the speed as well... I think I noticed that the storm chasing model retargeted 3 times today (dec 22) but I'm not positive, and if it did and does I want to make sure all the retargets are logged properly."
- ZV1 (Studio): the "you can select things" select from his zip, in parts of Begin Your Project and as a template block, with subtle visual enhancements.
- Logo: "replace all the logos on every site or app you work on with this one and I want you to ensure that it looks really good in the place that it's in. The only edit you can do to the physical logo itself is, you can remove the background if you want."
- Newsroom Mode: "I'm going to eventually turn this into my personal studio. So make sure there's all kinds of data and information and it's all laid out perfectly and it all looks visually world class and the animations have wow factors... it's actually going to newsrooms."


# WEATHER CENTER

## Phase 1. Your additions: new logo, New Maps, Server renders
- [x] **1.1** New logo everywhere in the Weather Center: menus, intro, app icon, emails, videos, share pictures
- [x] **1.2** New Maps load in every Social Corner video and page (ZW2)
- [x] **1.3** The Server option starts right away instead of waiting (ZW3)

## Phase 2. Your additions: share designs and the new menu
- [x] **2.1** New share and download designs for Radar and for Model Runs, for whatever map is loaded (ZW1)
- [x] **2.2** New secondary menu built from your floating action button (ZW4)
  - zzgx:1 Burst button: A diamond button that unfolds into five tools. / Weather: share and save. Dashboard: quick add. Studio: contact options. **OWNER: No. This menu is absolutely horrible. I want you to get the exact menu out of the .zip file that opens smoothly and more slowly and looks good and all the blocks are not spread out like that and it just doesn't look that bad. I want this menu only added to the weather center secondary menu, and I want it to perform, act and be structured EXACTLY like the .zip file just with a visual upgrade.**

## Phase 3. Your additions: Storm Chasing Outlook, How Close Was It (ZW5)
- [x] **3.1** Check the December 22 retargets and make sure every retarget is logged
- [x] **3.2** The Map version
- [x] **3.3** The Data version

## Phase 4. Storm in Glass badges
- [x] **4.1** The globe maker, all 30 badges in 4 tiers with real-weather storms, every earned badge changed over
  - zzw1:3 Concept 4: Storm in Glass: My own idea. Every badge is a real storm sealed inside a glass globe. The stand tells the tier, from a plain capped jar to a gold, jeweled armillary with a crown. / The storm inside is made from the real weather at the place and minute you earned it, then kept forever as one picture. Your Storm Chaser badge will never look like anyone else's. / Nobody has ever done this; every badge is a memory, not a sticker / Each new globe takes a few seconds to make the first time
  - zzw4:0 Badges that lag the screen: Each badge draws about 10 moving layers with tilt and glow. A page of 20 badges moves 200 layers at once. / Replace with the badge concept you pick: one still picture per badge. / Smooth profile and leaderboard on any phone / You lose the constant motion
- [x] **4.2** Quiet corner card, the epic and legendary reveal, Honeycomb wall as an admin option
  - zzg:2w Honeycomb grid: Hexagons that refill any width by themselves, with no fixed sizes. / Weather: badge wall and Weather Engines. Studio: services and tools. Spectra: Star Board and element picks. Dashboard: Launchpad. **OWNER: Add it to weather center but don't make it default, add it to element picks for spectra. Once again, on off button in admin panel that goes back to whatever it was before if it's off**
- [x] **4.3** Badge workshop in admin
  - zzw7b:0 Badge workshop: Design a badge, set its rule and tier, preview it on a member's page, publish. / Unlimited new badges without me / Picks up the concept you choose

## Phase 5. Map engine
- [x] **5.1** New MRMS reader, one shared decoder, graphics-chip drawing, repaint only what changed, 2x cap
  - zzw4:3 MRMS reader only understands simple files: It can't open the 16-bit and 24-bit files that rotation, hail and rain use. / Swap in the reader I already proved. / Unlocks all 28 new radar maps
  - zzw5:1 Draw maps on the graphics chip (WebGPU): Color model and radar grids on the graphics chip where the phone supports it. / 5 to 10 times faster frames; instant color changes / Falls back to today's way on older phones
  - zzw5:2 Share one decoder across tabs: Open two model tabs and they share one worker and one memory pool. / Half the memory, no double downloads
  - zzw5:5 Only repaint what changed: Overlays, labels and radar on separate layers. / Smoother panning
  - zzw5:15 Cap pixel density on maps: Draw at 2x at most on 3x and 4x phones. / Up to half the work with no visible change
- [x] **5.2** RRFS Ensemble moves off your Vercel server; next three frames load early
  - zzw4:1 RRFS Ensemble is drawn on your Vercel server: It is the only model your server draws, and it uses the CPU time Vercel warned you about. / Move it to the visitor's phone like HRRR and GFS. I proved the files can be read that way. / Big cut in Vercel CPU; maps load faster / Phone does the drawing (about half a second)
  - zzw5:0 Move the RRFS Ensemble to the phone: The phone reads NOAA's files itself; the server does nothing. / Removes the biggest single CPU cost / First map takes about half a second
  - zzw5:3 Fetch the next three frames early: While you look at hour 6, hours 7 to 9 are already coming. / Scrubbing feels instant / A bit more data; off in data saver

## Phase 6. New maps and models
- [x] **6.1** 21 new MRMS maps
  - zzw2b:0 Low-level rotation (0 to 2 km): Live spin near the ground, every 2 minutes. The first place a tornado shows. / The best single tornado product NOAA makes / Can flicker near the radar site
  - zzw2b:1 Mid-level rotation (3 to 6 km): Live spin higher up: the mesocyclone. / Often shows a storm organizing 10 to 20 minutes early / Less exact far from a radar
  - zzw2b:2 Rotation tracks, last 24 hours: The full day's paths of strong rotation. / Shows where to look for damage the next morning / Updates every 30 minutes
  - zzw2b:3 Mid-level rotation tracks, 60 minutes: The last hour of mesocyclone paths. / Pairs with the low-level tracks you already have / Similar look to the existing map
  - zzw2b:4 Hail swaths, last 24 hours: The biggest hail drawn as long swaths across the map. / Stunning after an outbreak; perfect for videos / Radar estimate, not ground truth
  - zzw2b:5 Chance of severe hail: Percent chance a storm is dropping 1-inch hail or larger right now. / Simple number anyone understands / Overdoes it in very warm air
  - zzw2b:6 Severe hail index: How much hail energy is in the storm. / Separates a wet storm from a hail monster / Needs a short explainer
  - zzw2b:7 Echo tops, 18 dBZ: How tall the storms are, in thousands of feet. / Tall storms are strong storms; great in 3D
  - zzw2b:8 Echo tops, 30 dBZ: Height of the solid rain and hail. / Less fooled by thin anvil cloud / Close cousin of the 18 dBZ map
  - zzw2b:9 Echo tops, 50 dBZ: Height of the violent core. / One of the best severe hail signals / Empty on quiet days
  - zzw2b:10 Vertically integrated liquid (VIL): All the water and hail in the column above you. / A classic chasers know and ask for / Best read with the height map
  - zzw2b:11 VIL density: VIL divided by storm height. / Finds large hail even in short storms / Technical name
  - zzw2b:12 Vertically integrated ice: How much ice is up in the storm. / Jumps before lightning does / Empty in warm shallow rain
  - zzw2b:13 Lightning chance, next 30 minutes: NOAA's own probability of a strike in the next half hour. / Real safety value for ball games and pools / Percent maps look sparse on quiet days
  - zzw2b:14 Lightning chance, next 60 minutes: The same, an hour out. / More warning time / Softer edges than the 30-minute map
  - zzw2b:21 Strongest radar, last hour: The highest echo at every spot in the past hour. / Draws the storm's whole path in one picture
  - zzw2b:22 Seamless hybrid scan: The lowest clean radar beam everywhere, with gaps filled. / Truest rain map in the mountains / Close to the existing base map
  - zzw2b:23 Rain, last 24 hours: Radar rain totals, every hour. / People check this every rainy morning
  - zzw2b:24 Rain, last 72 hours (gauge corrected): Three-day totals fixed with real rain gauges. / The most trusted total NOAA has / About 90 minutes behind
  - zzw2b:25 Rain rarity: How rare this rain is: a 10, 50 or 200-year event. / Headline-ready: "a once in 200 years rain" / Empty most days
  - zzw2b:26 Rain versus flash flood guidance: How far the rain is past what the ground can take. / Flash floods seen before the warning / Every 10 minutes
- [x] **6.2** RRFS single run and the Euro
  - zzw3a:0 RRFS (single run), 3 km: NOAA's newest high-resolution model, the one replacing the HRRR. Every hour, out to 60 hours, with 15-minute steps early on. / The future of US storm forecasting; reads with the code you already have / Can run hot on storm strength
  - zzw3a:2 ECMWF IFS (the "Euro"), 25 km: The most accurate global model in the world, now open and free. Out to 15 days. / People ask for the Euro by name; best for days 3 to 10 / Needs a special unpacker; I wrote one and it matches ECMWF's own to the digit
- [x] **6.3** 10 new HRRR maps, 6 new GFS maps, 10 new RRFS Ensemble maps
  - zzw3b:0 Hail size at the ground: The size of hail that actually lands, after melting. / More honest than hail in the cloud / Empty on quiet days
  - zzw3b:1 Future satellite: What the infrared satellite will look like. / Gorgeous; makes amazing videos
  - zzw3b:2 Supercell composite: One number for "will storms be supercells". / The first map chasers check
  - zzw3b:3 Lapse rate, 700 to 500 mb: How fast it cools with height: fuel for hail. / Explains why some days explode / Needs a one-line explainer
  - zzw3b:4 Strongest downdraft: Where damaging wind gusts will come down. / Finds straight-line wind threats
  - zzw3b:5 Level of free convection: How high air must rise before storms fire. / Low values mean tornado-friendly air / Technical
  - zzw3b:6 VIL: How much water and hail each future storm holds. / Matches the new radar VIL map
  - zzw3b:7 Rain, snow or ice: The type of precipitation at every spot. / The winter map everyone wants
  - zzw3b:8 Low-level jet (850 mb wind): The river of wind that feeds night storms. / Beautiful and useful
  - zzw3b:9 Low-level spin, 0 to 1 km: How fast air is spinning near the ground in each storm. / Best tornado hint in the model / Tiny dots; needs zoom
  - zzw3c:0 Supercell composite: Supercell potential up to 16 days out. / Early heads-up on outbreaks / Low skill past day 7
  - zzw3c:1 Moisture transport, 850 mb: Where Gulf moisture is surging north. / Shows the fuel arriving days early
  - zzw3c:2 K-Index: A quick thunder and heavy rain score. / Simple and classic / Not for severe storms
  - zzw3c:4 Feels-like temperature: Heat index and wind chill in one map. / Everyone understands it
  - zzw3c:6 Thunderstorm rain: Only the rain that comes from storms. / Separates storms from steady rain
  - zzw3c:9 Wind at 700 mb: Steering winds for storms. / Shows where storms will move
  - zzw3d:0 Average CAPE: The average storm fuel across the ensemble. / Steadier than any one model
  - zzw3d:1 Average wind shear, 0 to 6 km: The average storm-organizing wind. / Pairs with CAPE for outbreaks
  - zzw3d:2 Best-guess radar: Blends members but keeps storms sharp. / The nicest ensemble radar there is
  - zzw3d:3 Chance of big CAPE (over 1500): Odds the air is truly loaded. / Simple percent map
  - zzw3d:4 Chance of tall storms (over 35,000 ft): Odds of deep storms overhead. / Great for aviation and chasers
  - zzw3d:5 Chance of 3 inches in 3 hours: Odds of flash-flood rain. / Real life-safety value / Rare on most days
  - zzw3d:6 Chance of 5 inches in 12 hours: Odds of major flooding rain. / Great for tropical systems / Rare
  - zzw3d:7 Chance of 12 inches of snow: Odds of a foot of snow in 12 hours. / Winter headline maker / Winter only
  - zzw3d:8 Fire weather chance: Odds of dangerous fire weather. / Feeds the Fire Weather page / Mostly the West and Plains
  - zzw3d:9 Model disagreement: Where members argue about strong rotation. / Honest: shows how sure the forecast is / Needs an explainer

## Phase 7. Radar page upgrades
- [x] **7.1** Storm-cell tracker with arrival times
  - zzw2a:0 Storm-cell tracker with arrival times: Every storm gets a tag with its speed, direction, top height, hail size and rotation, and a dotted path with minutes to each town. Tap your town to see "arrives 6:42 pm". / Turns the radar into a forecast; the thing chasers open the page for / Only as good as the storm's last two scans, so brand-new storms wait about 4 minutes
- [x] **7.2** Real single-site Level 2 radar (Radar & Model Runs → Radar → One radar, live)
  - zzw2a:2 Real single-site Level 2 radar: Full-detail reflectivity and velocity from the nearest NEXRAD site, every tilt, read straight from NOAA's public bucket by the phone. / Far sharper than any mosaic; sees rotation others smooth away / Files are 5 to 10 MB each, so it loads on demand with a data-saver note
- [x] **7.3** Time machine and the sixty-frame smooth loop (Radar & Model Runs → Radar; Admin → Designs → Radar: how the loop moves, and Radar: time machine)
  - zzw2a:4 Time machine: Pick any date back to 2020 (MRMS) and replay that storm with the same tools as live radar. / Every past outbreak becomes a page; endless content for videos / Old days load a little slower
  - zzw2a:5 Sixty-frame smooth loop: Loops up to 2 hours with frames blended by motion, so storms glide instead of jumping. / Looks like broadcast TV; works on every radar product / Blending is a visual effect; the share picture always uses the real scans
- [x] **7.4** Inspector lens, redesigned map keys, radial menu for the radar tools as an admin option (Radar & Model Runs, every map; Admin → Designs → Maps: inspector lens, Maps: color keys, Radar: tool dial)
  - zzw2a:6 Inspector lens: Press and hold for a magnifying lens with the exact value under your finger, its meaning in plain words and a mini 1-hour graph. / No more guessing from the color key; great for beginners / None to speak of
  - zzw11:20 Map key redesign: Slim color keys that show the exact value you touch on the map. **OWNER: Also okay with this but same as the icon set. It better look miles and miles better than this preview. I mean it better look 5x better visually.**
  - zzg:4 Radial menu: One button opens into a ring of choices around your thumb. / Weather: radar tools. Studio: quick actions in admin. Spectra: battle commands. Dashboard: the add button. **OWNER: Add it as an optional thing that's not on by default to the radar tools in WC with a on off button in the admin panel. But this thing needs fixed and it's visually not impressive. So it needs a visual upgrade and it needs fixed. Sometimes when I click a button the entire inner ring goes to the left**

## Phase 8. Speed and fixes
- [x] **8.1** Heavy pages under the limit, admin split from the public site, budget guard, smaller fonts, trimmed requests
  - zzw4:2 22 pages are heavier than the limit we set: The build check is red. The worst are Map Colors (admin) and SPC Probability at 115%. / Load tabs and preview maps only when opened. / Faster first load on phones; green check / None you would see
  - zzw5:8 Split the admin from the public site: Visitors never download any admin code. / Smaller site for everyone
  - zzw5:11 Smaller fonts: Ship only the letters used and load two weights, not six. / About 150 KB saved on first visit
  - zzw5:17 Trim every request to what is shown: Ask for only the fields the page uses. / Less data for members and Supabase
  - zzw5:22 Fewer re-draws in React: Split big components so typing or a timer doesn't redraw the page. / Crisper taps
  - zzw5:24 Budget guard per page: The build fails if a page gets heavier than its limit. / Speed can never quietly slip / A push can be stopped until fixed
- [x] **8.2** One animation clock, pause off screen, lighter blur, phone tier check, pictures load when needed, virtual lists, preload on press. Shipped 2026-12-24: Settings → Effects (High, Balanced, Light or let the device decide)
  - zzw4:4 Animations keep running off screen: 138 animation loops in the code, but only 32 places stop when the tab is hidden. / One shared clock that pauses anything not on screen. / Less heat, longer battery, smoother scrolling
  - zzw4:5 69 blurred-glass surfaces: Blur is the most costly effect on mid-range phones. / Swap for a pre-blurred look on phones; keep real blur on strong devices. / Noticeably smoother scrolling / Very slight look change on phones
  - zzw4:6 22 pictures load before they are needed: Some pictures lower on the page load right away. / Load them as you scroll and give each a fixed size. / Less data; no jumping layout
  - zzw5:6 Pause anything off screen: One shared animation clock for the whole site. / Cooler phone, longer battery
  - zzw5:12 Preload the page you are about to tap: On press, the next page starts loading before your finger lifts. / Pages feel instant
  - zzw5:16 Virtual lists: Long lists draw only the rows you see. / Leaderboards and tables scroll like butter
  - zzw5:19 Phone tier check at start: Measure speed once and pick High, Balanced or Light effects. / Slow phones stay smooth; fast phones get everything
- [x] **8.3** Matching skeletons, one error card, text sizes with a larger-text switch
  - zzw4:9 Error and empty states differ by page: Some maps say "try again", some stay blank when a feed is down. / One friendly card everywhere: what is down, since when, last good map, retry. / Feels professional even on bad days
  - zzw4:10 Loading looks differ by page: Several spinner styles and some blank gaps. / One skeleton system that matches each page's shape. / Feels faster and more expensive
  - zzw4:11 Text sizes on dense pages: Some data tables drop under 12 px on phones. / A pass over tables, keys and map labels with a minimum size and a "larger text" switch. / Easier for older members / A few tables get taller
  - zzw5:13 Skeletons that match the page: Reserve exact space before data arrives. / No layout jumps
- [x] **8.4** The five old tests, Apple Pay wiring, packed forecasts, pages refresh by route, old notes archived
  - zzw4:7 Five old tests fail: Two search-engine tests, supporter perks, chase check and the "one location" test have failed for weeks. / Fix the tests or the code behind them. / Real problems can't hide behind old red marks / No visible change
  - zzw4:8 Apple Pay and in-site checkout are half on: The code is ready, but one public Stripe key and the Apple Pay domain are missing. / I wire it; you confirm the Stripe account. / One-tap upgrades for iPhone users / Needs one step in Stripe
  - zzw4:13 Old release notes and plans in the repo: Status notes have grown to hundreds of lines and slow every session. / Archive finished work and keep one short status page. / Cheaper, faster sessions for every future build
  - zzw5:9 Compress saved forecasts in the database: Store big forecast records packed. / Database grows about 4 times slower / A small unpack step
  - zzw5:10 Warm pages by route, not by timer: Refresh stored pages when their data changes. / Far fewer cache writes

## Phase 9. Newsroom Mode
- [x] **9.1** The studio: data desk, map wall, graphics, teleprompter and script (2026-12-24; admins only, owner 2026-12-26)
  - zzw6:30 Newsroom Mode: A full teleprompter, script and map set-up to record your own forecast video on a phone. / Turns members into forecasters / Camera work on many phones **OWNER: This needs to be the highest of qualities, and world class. I'm going to be using it to actually send forecasts to the news rooms I work with**
- [x] **9.2a** Recording your voice over the show, and finished files a newsroom can air (2026-12-24)
- [x] **9.2b** On camera (in front of the map, in a window, side by side, full screen; green screen, no green screen, or their own room), and drawing on the boards by time or on cue
  - zzw6:30 Newsroom Mode: A full teleprompter, script and map set-up to record your own forecast video on a phone. / Turns members into forecasters / Camera work on many phones **OWNER: This needs to be the highest of qualities, and world class. I'm going to be using it to actually send forecasts to the news rooms I work with**

## Phase 10. New looks
- [x] **10.1** (Dec 25) Animated weather icon set, switchable with today's set in admin
  - zzw11:18 New weather icon set: One hand-drawn animated line set for every condition. **OWNER: I'm okay with this, but it better be way way way, I mean miles better visually and animated than this preview. And also I want this and the current icon set to be able to switch between them in the admin panel**
- [x] **10.2** (Dec 25) Midnight Almanac and Deep Freeze themes, sky that matches your sky, lit-edge cards
  - zzw11:1 Theme: Midnight Almanac: Old weather almanac at night: ink blue, bone text, brass lines. **OWNER: You can add it but don't make it default**
  - zzw11:2 Theme: Deep Freeze: Black ice with pale cyan frost edges. **OWNER: You can add it but don't make it default**
  - zzw11:4 Sky that matches your sky: The top of the page takes the real color of your sky right now, from dawn to storm. Drag it.
  - zzw11:5 Lit-edge cards: A thin light follows your finger around each card's edge.
- [x] **10.3** (Dec 25) Storm Dial (dashboard and Daily Brief), Wind Table (dashboard), Ridge Week (Daily Brief), Isobar Field (behind the forecast discussion header)
  - zzw12:0 Storm Dial: Spin the ring to move through the day; sky, sun and temperature follow. **OWNER: I think this should have an actual purpose maybe in the dashboard and the daily brief and make Sure there's a message that lets people know they can move it**
  - zzw12:2 Isobar Field: Pressure lines bend around your touch like a low forming.
  - zzw12:3 Wind Table: Streamlines you can steer. Drag to turn the wind. **OWNER: Dashboard?**
  - zzw12:6 Ridge Week: Seven days of temperatures as a glowing mountain range. **OWNER: Daily Brief? You're not telling me where you're putting any of this stuff**
- [x] **10.4** Date and time wheels everywhere (done Dec 25), select wheel (done Dec 25), paged Storm Stories (done Dec 25), Ghost Card on storm legends (done Dec 25), a bolder home example (built Dec 25, off until the owner approves it: `/?home=answer`)
  - zzg:0w Paged storm cards: Glass cards in clean pages. A light sweep crosses the card you touch, and cards deal in like a hand. / Weather: Storm stories, badges, Free library. Studio: showcase and services. Spectra: items and guardians. Dashboard: Vault and Playground. **OWNER: Storm stories, showcase and services, items for spectra, vault and playground but add some world-class upgrade or flair to these and make sure there's an optional button in all the admin panels to turn them off and go back to the previous setting**
  - zzg:1w Ghost Card: A real window into the card: a glowing spirit skull drifts inside while foil light plays around the frame. Tilt it. / Spectra: guardian and Specter reveals. Weather: legendary badges and storm legends. Studio: a hidden Easter egg card. Dashboard: Black Book cover. **OWNER: Yes for spectra, storm legends for wc, black book cover for dashboard. Once again make sure they all have a button to turn it off and switch back if I want to on any of them.**
  - zzg:3w Date and time wheels: The exact scroll wheels you sent, with a brushed edge, a center light and a gentle click. / Weather and Studio: every date and time picker, as you asked. Also fits the Dashboard's Calendar, Bills and Chase Log, and Spectra's day and night clock.
  - zzgx:0w Select wheel: A picker where nearby choices blur away and the chosen one is sharp. / Weather: parameter and region pickers. Studio: form dropdowns. Spectra: moves and items. **OWNER: Add to WC with optional on off button, add to studio with same on off buttons as all the others.**
  - zzw11:22 Bigger, bolder home: One giant living answer at the top: what matters today. **OWNER: I would need to see an example before agreeing to something like this**

## Phase 11. Admin
- [x] **11.1** Phone-first admin, bulk edits, better member page, faster Map and Data Colors
  - zzw7a:4 Map &amp; Data Colors loads in half the time: Preview maps open one at a time. / It's the heaviest page on the site today
  - zzw7a:5 Bulk edits: Select many members, stories or badges and change them at once. / Saves an hour a week
  - zzw7a:6 Phone-first admin: Bottom tabs, thumb-size buttons and swipe actions. / You run this from your phone / Desktop keeps its layout
  - zzw7a:7 Better member page: One timeline per member: visits, badges, payments, messages. / Answers "what happened?" fast
- [x] **11.2** Free-limit forecast, post scheduler, page builder, money room
  - zzw7a:3 Free-limit dashboard that predicts: Shows what day you'd hit each Vercel and Supabase limit at today's pace. / No more surprise pauses / Vercel hides some numbers, so parts are estimates
  - zzw7b:1 Post scheduler: Plan stories, notices and polls on a calendar. / Posts go out while you sleep / One daily timer, inside limits
  - zzw7b:5 Page builder: Build simple pages from blocks. / New pages without code / Keep to simple pages
  - zzw7b:7 Money room: Monthly income, supporters gained and lost, and a forecast. / Clear picture of growth / Reads Stripe only when opened

## Phase 12. Social Corner
- [x] **12.1** Posting pack, brand kit with the new logo, resume a stopped render, two-second preview, queue
  - zzw8:1 One-tap posting pack: Makes the tall, square and wide versions, a cover, caption and hashtags together. / One tap instead of ten
  - zzw8:7 Brand kit: One place for logo, handle, colors and end card used by every video. / Consistent brand **OWNER: We have a new logo we've been using remind me to send it**
  - zzw8:8 Resume a stopped render: If the app closes, it continues where it left off. / No lost work
  - zzw8:11 Preview in two seconds: A fast, small preview before the full render. / No waiting to see a change / Preview is softer than the final
  - zzw7a:9 Social Corner queue: Favorites, recent renders and one-tap repeat with the same settings. / Faster daily posting
- [x] **12.2** 10 new pages (2026-12-25)
  - zzw9:1 Alert of the Hour: The most dangerous warning now as a bold poster.
  - zzw9:2 Record Smasher: One record broken today: old holder crossed out, new one stamped in.
  - zzw9:6 Storm Report Heat Grid: Tornado, hail and wind reports as a glowing hex map.
  - zzw9:7 This Day Last Year: Radar and temps: today against a year ago.
  - zzw9:8 Risk Ladder: The SPC risk explained as five steps with your state's step lit.
  - zzw9:12 Snow Leaderboard: Season snow by city as stacked snow.
  - zzw9:13 Hurricane Name Tracker: Names used, active and retired this season.
  - zzw9:17 Fire Size Comparison: Today's biggest fire laid over a city you know.
  - zzw9:20 Storm Quote Card: A forecaster's words over today's radar.
  - zzw9:24 The Weather Tarot: A fun, gorgeous card for the week's mood drawn from real data.
- [x] **12.3** Real 3D ground in more videos, then new videos 1 to 5
  - zzw8:10 Real 3D ground in more videos: Use the terrain from the 3D Chase Replay in Hail, Tracks and Outbreak videos. / Huge visual jump / Longer first load
  - zzw10:0 Birth of a Supercell: A real storm from first cloud to wall cloud, narrated on screen.
  - zzw10:1 Tornado Path Fly-Along: Fly the exact track of a historic tornado at ground level.
  - zzw10:3 The Atmosphere in Slices: A forecast sliced like a cake from ground to jet stream.
  - zzw10:10 Planet of Fire: A year of wildfires glowing on the dark side of Earth.
  - zzw10:13 Model Battle Royale: Five models drop in; the closest to reality wins.
- [x] **12.4** New videos 6 to 10
  - zzw10:14 One Year of Weather in 30 Seconds: Your city's whole year as a flowing ribbon.
  - zzw10:16 Night Shift: The country asleep, storms rolling, city lights flickering under them.
  - zzw10:18 EF Scale House: One house, six wind speeds.
  - zzw10:21 The Longest Track: The longest tornado paths ever, laid end to end across a map.
  - zzw10:24 Severe Season Trailer: A movie trailer for the coming season with real stats.

## Phase 13. Weather final sweep: every page, every size, free limits, full report to you
- [x] **13.1** Sweep and report

# JAY'S DASHBOARD

## Phase 14. Chase Log speed
- [x] **14.1** New logo; Sheets removed (backup file saved first)
  - zzj1:9 Sheets is heavy on phones: The spreadsheet engine is large. / Quick View first; load the full editor on Edit. / Opens in a blink / One extra tap to edit **OWNER: Completely get rid of sheets. I don't need it**
- [x] **14.2** Light list, two versions of every route, saved on the phone, offline first
  - zzj1:0 The Chase Log downloads every route every time: Opening the page reads all chases with full routes and drawings, about 6 MB. / Load a light list first; fetch a route when you open it. / Opens several times faster; much less Supabase traffic
  - zzj2:0 Light chase list, routes on demand: Names, dates and stats first. / The biggest speed win in the app
  - zzj2:1 Store routes as simplified shapes: A small version for the overview, the full one for detail. / Map draws 10 times faster / Extra 20 KB per chase
  - zzj2:2 Save chase data on the phone: Opens instantly, then checks for changes. / Works with no signal
  - zzj4:0 Open from a light list: Names and stats first, shapes later. / About 6 MB less per open
  - zzj4:1 Two versions of every route: Simple for the big map, full when zoomed. / Smooth with hundreds of chases
  - zzj4:4 Save only what changed: Editing a note doesn't resend the route. / Saves in a blink
  - zzj4:5 Offline first: Log a chase with no signal; it syncs later. / Made for the field
- [x] **14.3** One graphics-chip map layer, smooth playback, stats once, workers, the other Chase Log speedups
  - zzj2:11 One map for the whole app: Reuse the same map when switching pages. / No reload, saves map quota
  - zzj2:12 Heavy math off the main thread: Route and stats math in a worker. / No stutter while saving
  - zzj4:2 Draw all routes as one layer on the graphics chip: Colors come from data, not separate layers. / No lag when panning
  - zzj4:3 Keep the map alive between tabs: Statistics and back without a reload. / Instant and saves map quota
  - zzj4:6 Smooth playback: Playback moves on the map's own clock. / True 60 frames
  - zzj4:7 Stats worked out once: Kept until a chase changes. / Charts open instantly
  - zzj4:8 Icons in one sheet: All pins drawn from one picture. / Faster map
  - zzj4:9 Snap roads in batches: Fewer map calls while drawing. / Quicker drawing, saves quota
  - zzj4:10 Loads the drawing tools when you draw: Not before. / Lighter page
  - zzj4:11 Labels that never pile up: Smart hiding by zoom. / Clean and faster
  - zzj4:12 Share card made in the background: No freeze while it draws. / Smoother
  - zzj4:13 Heatmap from ready-made points: Built once per change. / Instant on
  - zzj4:14 GPS import in a worker: Big tracks don't freeze the screen. / Smooth even with hours of GPS
  - zzj1:6 Projects and Chase Log are the heaviest pages: About 1 MB of code each. / Load the editor and map tools when you open them. / Faster taps

## Phase 15. Speed and fixes everywhere else
- [x] **15.1** Page code on tap, intro code only when it plays, live updates instead of polling, one Home request, timers that sleep
  - zzj1:1 Every page carries about 830 KB of code: The menus, intro and settings load everywhere. / Split them so a page brings only what it needs. / Faster start in the Android app
  - zzj1:2 The black-hole intro loads even when skipped: Its 3D engine comes along on each start. / Load it only when it will play. / Quicker open
  - zzj1:3 Notifications check every 20 seconds: The page asks the server 180 times an hour while open. / Let the database push changes instead. / Instant updates, far fewer calls
  - zzj1:4 Several cards refresh on their own timers: Nine timers run on Home, Monitor, Quota and more. / One shared refresh that sleeps when the app is in the background. / Less battery and fewer function calls
  - zzj2:3 Load each page's code on tap: Menus know the pages but don't carry them. / Smaller start
  - zzj2:4 Skip the 3D intro code when off: Only loads if it plays. / Faster cold start
  - zzj2:5 Push instead of polling: Database tells the app when something changed. / Fewer calls, instant updates
  - zzj2:6 Pause timers in the background: Nothing runs when you can't see it. / Better battery
  - zzj2:7 One Home request: All Home cards in one cached call. / Faster Home
  - zzj2:14 Preload the next page on press: Starts before your finger lifts. / Feels instant
  - zzj2:20 Text editor on demand: Black Book's editor loads when you tap a page. / Faster unlock
- [x] **15.2** Lists, finance totals, thumbnails, fonts, blur, skeletons, drawers, messages, cleanup, speed page
  - zzj1:5 39 blur surfaces: Blur is heavy on phones. / Pre-blurred panels on phones. / Smoother scrolling / Tiny look change
  - zzj1:8 APK rebuild is by hand: It is signed only from a script here. / Add a clear "new app version" card with what changed. / You always know if the app is current / Building still needs this session
  - zzj1:10 Error messages are not all the same: Some saves fail with a technical line. / One plain message with Retry everywhere. / Never lose work or guess
  - zzj1:11 Old picks in the build plan: The status paragraph is one giant block. / Clean it into a short status page. / Cheaper, faster sessions
  - zzj2:8 Virtual lists: Only draw rows on screen in Finance, Tasks and Ledger. / Smooth with years of data
  - zzj2:9 Finance totals pre-added: Month and year totals kept ready. / Stats open instantly
  - zzj2:13 Smaller thumbnails in the Vault: Right-size pictures per screen. / Faster grid, less storage traffic
  - zzj2:15 Fonts trimmed: Only the letters and weights used. / Saves about 120 KB
  - zzj2:16 Fewer blurs and shadows on phones: Same look, cheaper to draw. / Smoother scrolling
  - zzj2:17 Skeletons that match: No jumping when data arrives. / Feels calmer
  - zzj2:21 Clean up old server files: Remove code nobody calls. / Smaller deploys
  - zzj2:22 Pre-count streaks and stats: Checklist stats kept ready each night on your phone. / Instant charts
  - zzj2:23 Hardware-smooth sheets and drawers: Panels move on the graphics chip only. / 60 frames on open and close
  - zzj2:24 Speed page in Admin: See your real load times by page. / We fix what's truly slow

## Phase 16. Dashboard admin
- [x] **16.1** Live previews, drag to rearrange Home, theme maker, toolbar editor
  - zzj3a:1 Live preview beside every setting: See the change before saving. / No guessing
  - zzj3a:4 Rearrange Home by dragging: Cards snap into place. / Your dashboard, your way
  - zzj3a:5 Theme maker: Build and name your own theme with live preview. / Endless looks
  - zzj3a:6 Toolbar editor you can feel: Drag icons into the real toolbar. / Faster than lists
- [x] **16.2** App hub, deploy check, limit forecast, daily report, secret safe, widget maker
  - zzj3a:8 Free-limit bars with a forecast: Shows when a limit would be hit. / No surprises / Some numbers are estimates
  - zzj3b:0 App hub: Weather, Studio and Spectra status, last push and one-tap open. / One place for all your apps
  - zzj3b:1 Push button deploy check: See the last build of each app and whether it's live. / Know it shipped / Needs one Vercel token
  - zzj3b:4 Daily report: A morning card: money, tasks, weather, site health. / One look and go
  - zzj3b:5 Secret safe: Keep API keys sealed with your PIN, never shown in full. / Safer than a PDF / You must not lose the PIN
  - zzj3b:7 Widget maker: Make a phone home-screen widget from any number. / See it without opening / Needs an app update

## Phase 17. New things
- [x] **17.1** Forecast versus result, Content Planner, Idea Board
  - zzj5:5 Forecast versus result: Save your target in the morning; score it at night. / Makes you a better forecaster
  - zzj6:5 Content Planner: Posts, videos and stories on a calendar for every brand.
  - zzj6:10 Idea Board: Endless board of cards you can link together.
- [x] **17.2** The Chase Table (new, replaces nothing)
  - zzj7:2 The Chase Table: A 3D tabletop of the US with every chase carved into it: routes glow, tornadoes stand where you saw them, and you can walk through your years. / Nobody has this. A showpiece for SSWX / Heavier 3D, light mode for old phones **OWNER: I don't want this replacing anything as long as it's just a brand new thing that doesn't get rid of anything like the chase log then I'm okay with it**
- [x] **17.3** Ghost Card Black Book cover, paged Vault and Playground, date and time wheels, new app build, sweep and report
  - zzg:0j Paged storm cards: Glass cards in clean pages. A light sweep crosses the card you touch, and cards deal in like a hand. / Weather: Storm stories, badges, Free library. Studio: showcase and services. Spectra: items and guardians. Dashboard: Vault and Playground. **OWNER: Storm stories, showcase and services, items for spectra, vault and playground but add some world-class upgrade or flair to these and make sure there's an optional button in all the admin panels to turn them off and go back to the previous setting**
  - zzg:1j Ghost Card: A real window into the card: a glowing spirit skull drifts inside while foil light plays around the frame. Tilt it. / Spectra: guardian and Specter reveals. Weather: legendary badges and storm legends. Studio: a hidden Easter egg card. Dashboard: Black Book cover. **OWNER: Yes for spectra, storm legends for wc, black book cover for dashboard. Once again make sure they all have a button to turn it off and switch back if I want to on any of them.**
  - zzg:3j Date and time wheels: The exact scroll wheels you sent, with a brushed edge, a center light and a gentle click. / Weather and Studio: every date and time picker, as you asked. Also fits the Dashboard's Calendar, Bills and Chase Log, and Spectra's day and night clock.

# VIRTUAL STUDIO

## Phase 18. Your addition first
- [x] **18.1** The select from your zip in Begin Your Project and as a block you can place anywhere (ZV1); new logo

## Phase 19. Fixes
- [x] **19.1** Admin merged, cleaned up and loading one tool at a time; old pieces removed
  - zzs1:3 The admin is the heaviest page (1.2 MB of code): All editors load at once. / Load each editor when opened. / Opens much faster on your phone **OWNER: Also, there's some pages on the admin menu that could be merged into one page and there's probably pages that don't even need to be there anymore so maybe go into the admin panel and clean it up real good and organize it**
  - zzs1:11 Old starter pieces: Leftover "classic offers" code and styles. / Remove what the new pricing replaced. / Smaller, simpler site
  - zzs2:3 Admin loads one tool at a time: Editors come in on tap. / Opens fast on a phone
- [x] **19.2** Team roles, care plans billed automatically, monthly report, push alerts (Spanish dropped)
  - zzs1:2 Upgrades you picked are still open: Care plans billed automatically, monthly care report, text and push alerts, team roles, Spanish version. / Finish all five. / They were your picks / Text messages cost money, so push first
- [x] **19.3** Portal welcome path you can edit in admin, words rewritten, price tests
  - zzs1:7 No automated tests: The price calculator and form rules aren't tested. / Add tests for prices, deals and form logic. / Prices can never be quietly wrong / No visible change
  - zzs1:8 Portal is thin before a project starts: A new client sees little. / A welcome path: what happens next, who you are, first tasks. / Clients feel cared for on day one **OWNER: Not who I am and make this entire thing modifiable in the admin panel**
  - zzs1:9 Tone and words: Some lines sound like a template. / A full rewrite in your voice. / Builds trust / You approve the words
  - zzs2:7 Price math in one small file: Shared by the form, pricing and bundles. / Less code, one truth

## Phase 20. Speed
- [x] **20.1** Pictures, home page, layout jumps, tap targets, effects that sleep, lighter glass and 3D devices
  - zzs1:0 The home page loads about 4.5 MB of pictures on a phone: Showcase and device pictures come in large. / Right-size every picture and load the lower ones as you scroll. / Much faster first visit; better Google score
  - zzs1:1 Many small tap targets: 29 to 86 links and buttons per page are under 32 px tall. / Raise them to a comfortable thumb size. / Easier on phones; better accessibility score / Footer gets a little taller
  - zzs1:4 No picture on the page ever sleeps: 79 looping effects, only 2 places that pause when hidden. / Pause anything off screen or in a hidden tab. / Cooler phones, longer battery
  - zzs1:5 Glass blur on phones: 33 blurred surfaces. / Lighter glass on phones, full glass on strong devices. / Smoother scrolling / Slight look change
  - zzs2:0 Hero pictures under 150 KB: Modern format, exact size per screen. / Page shows in half the time
  - zzs2:1 Load below-the-fold parts later: Showcase, ads and quotes wait for scroll. / Faster start
  - zzs2:2 Static home page: Built once, updated when you save in Studio. / Near-zero server time
  - zzs2:4 Pause all effects off screen: One shared switch. / Smoother, cooler
  - zzs2:10 Draw backgrounds with the graphics chip: Skies and pulses move without repainting. / 60 frames on phones
  - zzs2:14 Lighter 3D phones and tablets: Same look with fewer layers. / No stutter on the hero
  - zzs2:15 Stop layout jumps: Reserve space for every picture and quote. / Calm loading; better score
  - zzs2:21 Light mode for weak phones: Fewer effects automatically. / Smooth for everyone
- [x] **20.2** Form steps, saved answers, uploads, chat, fonts, icons, styles, cached reads, portal, speed card
  - zzs2:5 Form steps load as you go: Only the current page of Begin Your Project. / Faster start to the form
  - zzs2:6 Save answers on the phone first: Then sync quietly. / Never lags while typing
  - zzs2:8 Preload on press: Next page starts before the finger lifts. / Feels instant
  - zzs2:9 Two font files, not five: Trimmed to letters used. / About 130 KB saved
  - zzs2:11 Smaller icon set: One sprite for all icons. / Fewer requests
  - zzs2:12 Cache database reads: Content kept until you publish. / Faster pages, fewer reads
  - zzs2:13 One request per page: Bundle small calls. / Faster and cheaper
  - zzs2:16 Chat loads on tap: The assistant's code waits. / Faster pages
  - zzs2:17 Uploads shrink on the phone: Before sending. / Quick uploads, less storage / Originals kept when asked
  - zzs2:18 Resume broken uploads: Continues after a drop. / No lost files
  - zzs2:19 Drop unused styles: Remove old CSS. / Smaller site
  - zzs2:20 Portal opens from saved data: Shows last view, then refreshes. / Instant for clients
  - zzs2:22 Video only on play: Posters first. / Saves data
  - zzs2:24 Weekly speed card: Real visitors' speed in your admin. / Proof for clients too

## Phase 21. Looks
- [x] **21.1** Liquid Graphite and Studio Noir, spotlight and foil cards, price rolls, color chips, calmer pricing, business-card footer
  - zzs3:0 Theme: Liquid Graphite: Graphite with polished silver and one electric line. **OWNER: Add but not default**
  - zzs3:2 Theme: Studio Noir: Pure black gallery walls and warm spotlights.
  - zzs3:8 Cards: Spotlight: A soft light under your finger reveals texture.
  - zzs3:9 Cards: Foil edge: Thin metal edge that turns with the phone.
  - zzs3:11 Number rolls for prices: Prices roll to the new total.
  - zzs3:15 Color chips that click: Swatches like a paint fan.
  - zzs3:21 Bigger, calmer pricing page: One price per screen, less noise.
  - zzs3:22 Footer that feels like a business card: Your card, your number, one button.
- [x] **21.2** Services as a shelf of objects, Price Dial, Palette Mixer, Device Morph, Expanding Gallery, paged showcase and services, select wheel, date wheels
  - zzs3:20 Services as a shelf of objects: Each service is a small 3D object you pick up. **OWNER: With a optional button in the admin panel to turn it off and switch back**
  - zzs4:1 Price Dial: Turn the dial; the total and what you get change with it.
  - zzs4:2 Palette Mixer: Drag three color drops and watch a tiny site recolor.
  - zzs4:4 Device Morph: One page flows from phone to tablet to laptop.
  - zzs4:8 Expanding Gallery: Tap a slice and it opens like a door. **OWNER: Add it but it also needs a button in the admin panel to turn off and go back in case I hate it**
  - zzg:0s Paged storm cards: Glass cards in clean pages. A light sweep crosses the card you touch, and cards deal in like a hand. / Weather: Storm stories, badges, Free library. Studio: showcase and services. Spectra: items and guardians. Dashboard: Vault and Playground. **OWNER: Storm stories, showcase and services, items for spectra, vault and playground but add some world-class upgrade or flair to these and make sure there's an optional button in all the admin panels to turn them off and go back to the previous setting**
  - zzg:3s Date and time wheels: The exact scroll wheels you sent, with a brushed edge, a center light and a gentle click. / Weather and Studio: every date and time picker, as you asked. Also fits the Dashboard's Calendar, Bills and Chase Log, and Spectra's day and night clock.
  - zzgx:0s Select wheel: A picker where nearby choices blur away and the chosen one is sharp. / Weather: parameter and region pickers. Studio: form dropdowns. Spectra: moves and items. **OWNER: Add to WC with optional on off button, add to studio with same on off buttons as all the others.**

## Phase 22. Begin Your Project
- [x] **22.1** Talk instead of type, pick by looking, price that explains itself, send to a partner, smart skip, optional deposit
  - zzs5:2 Talk instead of type: Every long answer has a mic. / Phones hate typing / Uses the phone's own speech tool
  - zzs5:3 Pick by looking: Swipe through 12 site styles; we learn their taste. / More fun, better briefs
  - zzs5:4 Price that explains itself: Tap the total to see exactly why. / Trust
  - zzs5:6 Pay the deposit at the end: Finish and hold your start date. / Money the same day / Uses your Stripe **OWNER: Optional with a turn off button in the admin panel**
  - zzs5:8 Send to a partner: Another person adds answers from their phone. / Real for couples and teams
  - zzs5:9 Smart skip: Asks only what matters for the services picked. / Shorter form
- [x] **22.2** A plan you can keep in 3 designs, the Living Contract example for you to approve, sweep and report
  - zzs5:12 Plan you can keep: A beautiful PDF of their plan and price. / They show others **OWNER: Make sure this is visually STUNNING then. Like world-class. And make 3 different versions I can switch through in the admin panel**
  - zzs6:1 The Living Contract: One page that is the proposal, contract, payment and project tracker. It updates itself as work is done. / Clients never ask "where are we?" / Replaces several screens **OWNER: I like this idea but I would need to see it before I approved it**

# SPECTRA (I stop here and wait for your content)

## Phase 23+. Your 141 Spectra picks, joined with your new content into one build
- [ ] **23** Held

# List 2 (2026-12-29), built in the owner's order: W1, W2, Dashboard J1 J2 J4, Spectra, W3, W4, W5, J3, J5, G1, G2

- [x] **W1** Homepage big weather words: heading-sized (40 px at most, 20 to 110 set in Admin → Weather Center TV), and an on/off switch for the Panorama beside the TV's.
- [x] **W2** Target log off the public Storm Chasing Outlook page; admins read it on Outlook accuracy.
- [ ] **W3** Chasing Log: multi-day chases.
- [ ] **W4** Chasing Log: "Intercept Point" on a route pin re-times the rest of the route; optional arrow toward where the tornado was.
- [ ] **W5** Version updates for this session's work; sign-up and purchase flow with promotions made easy.
- [ ] **G1** Two new image ads each for Weather Center, Academy, Virtual Studio. **G2** Picture series covering every page and feature of the Weather Center.
