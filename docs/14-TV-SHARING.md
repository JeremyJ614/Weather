# Weather Center TV: linking, embedding, Facebook and TVs (step by step)

Everything here is free. The TV is open to everyone (no account), and it keeps playing after
plan locks are switched on.

## 1. The direct link

- The address is **https://weather.sswx.space/tv**. It plays every screen you have switched on in
  Admin → Weather Center TV, in your order, with your transitions, tickers and widgets.
- On the TV, tap **Share** (bottom right; move the mouse or tap the screen if it has hidden).
  - **Copy** copies the link.
  - **Send…** opens your phone's share menu (Messages, WhatsApp, email and so on).
  - **Text it** opens a new text message with the link in it.
  - Tick **Only this screen** first if you want to send just the screen that is showing.
- Useful extras you can add to the end of the link:
  - `?scene=radar` plays one screen only (any screen's id, shown in Admin → Weather Center TV → View).
  - `?kiosk=1` hides the Share and Full screen buttons (for a TV on a wall).
  - `?mode=obs` makes the background see-through (for OBS overlays, section 5).

## 2. Put it on any website

1. Open https://weather.sswx.space/tv and tap **Share**.
2. Under **Put it on a website**, pick a shape: **Wide** (most pages), **Tall** (sidebars and
   phones) or **Square**.
3. Tap **Copy embed code**.
4. Paste it where the site takes code:
   - **WordPress**: edit the page → add a **Custom HTML** block → paste → Update.
   - **Wix**: Add (+) → **Embed Code** → **Embed HTML** → Enter Code → paste → Update. Drag the
     box to the size you want.
   - **Squarespace**: edit the page → add a **Code** block → paste → Save.
   - **Google Sites**: Insert → **Embed** → **Embed code** → paste → Next → Insert.
   - **Shopify**: Online Store → Themes → Customize → add a **Custom Liquid** (or Custom HTML)
     section → paste → Save.
   - **Carrd, Webflow, Weebly, Square Online**: use their Embed or HTML element and paste.
   - **Your own HTML**: paste it where the TV should appear.
5. It plays live on its own: radar, warnings, tickers and all. Viewers can tap
   "SSWX Weather Center TV ↗" in its corner to open the full TV.

## 3. Facebook

Facebook does not let any website play live inside a normal post (it only shows a picture and a
link). There are two ways to use the TV there:

### A. Post the link (a fresh picture every time)

1. On the TV, tap **Share** → **Post on Facebook** (or copy the link and paste it into a post).
2. Facebook shows a live card: the SSWXCon score and the warnings in effect at that moment. The
   picture is rebuilt every five minutes, so each new post shows what is happening right then.
3. Anyone who taps the post opens the live TV.
4. Facebook keeps the picture it saw when you posted. To show a newer one on a new post, open
   https://developers.facebook.com/tools/debug/ , paste the link and tap **Scrape Again**.

### B. Go live on Facebook (the post itself plays live)

This streams the TV as a Facebook Live video. It stays live as long as a computer is streaming it.
You need a computer (Windows, Mac or Linux) that can stay on while you are live.

1. Install **OBS Studio** (free): https://obsproject.com → Download → install → open it. Skip the
   setup wizard or choose "Optimize for streaming".
2. In OBS, under **Sources**, tap **+** → **Browser** → name it "Weather Center TV" → OK.
   - URL: `https://weather.sswx.space/tv?kiosk=1`
   - Width `1920`, Height `1080`, FPS `30`.
   - Tick **Control audio via OBS** (the TV is silent) → OK. Right click the source →
     Transform → **Fit to screen**.
3. In OBS: **Settings** → **Video**: Base and Output resolution `1920x1080`, FPS `30` → Apply.
4. On Facebook (on a computer): go to your Page (or profile) → **Live video** (or
   https://www.facebook.com/live/producer) → choose **Streaming software**.
5. Copy the **Stream key**. (Tick "Use a persistent stream key" if you want the same key every
   time.)
6. In OBS: **Settings** → **Stream** → Service **Facebook Live** → paste the stream key → OK.
7. In OBS tap **Start Streaming**. Wait until Facebook shows the TV in its preview.
8. On Facebook add a title (for example "SSWX Weather Center TV, live") and tap **Go live**.
9. To stop: **End live video** on Facebook, then **Stop Streaming** in OBS.

Notes:
- Facebook ends a single live video after 8 hours; start a new one to keep going.
- The same steps work for **YouTube Live** (YouTube Studio → Go live → Stream → copy the stream
  key → OBS Settings → Stream → Service **YouTube**) and **Twitch**.
- Want your own camera with the weather on top? Add your camera to OBS, then add a second Browser
  source with `https://weather.sswx.space/tv?mode=obs` above it: the TV's background is
  see-through, so the tickers, titles and badge sit over your video.

## 4. On a real TV

- **Smart TV / Fire TV / Android TV**: open the TV's web browser (Fire TV: Silk), go to
  `weather.sswx.space/tv?kiosk=1` and use the browser's full screen.
- **Chromecast or Google TV**: on a computer in Chrome, open the TV link → ⋮ menu → **Cast** →
  pick your TV → Sources: **Cast tab**. Then press F11 for full screen on the computer.
- **Apple TV / AirPlay**: open the link on an iPhone, iPad or Mac → Screen Mirroring → your TV.
- **A spare computer or tablet on a wall**: open the link, tap **Full screen**. The TV keeps the
  screen awake by itself.

## 5. Change what plays

Admin → **Weather Center TV**:
- **Screens**: switch screens on or off, set seconds, move them up or down, Shuffle.
- **Transitions**: one transition, or Mix.
- **Ticker**: your own messages with colored words and badges.
- **Partners ticker**: upload logos (resized automatically; "Remove the background" button), add
  names or messages, and the line shown when there are no partners.
- **Widgets**: drag them where you want, change their size, and give any screen its own spot.
- **Warning filter**: which warnings the warning history screens show.

Everything you save shows on every TV, embed and live stream the next time the TV loads.

## 6. Optional: make Page capture start instantly

Admin → Page capture starts within five minutes on its own. To make it start right away:

1. GitHub → your photo → **Settings** → **Developer settings** → **Personal access tokens** →
   **Fine-grained tokens** → **Generate new token**.
2. Name "Weather dispatch", Expiration as long as you like, **Repository access: Only select
   repositories → JeremyJ614/Weather**.
3. **Permissions → Repository permissions → Contents: Read and write** (dispatching a workflow
   needs it) → Generate token → copy it.
4. Vercel → stormsync-weather → **Settings** → **Environment Variables** → Add
   `GITHUB_DISPATCH_TOKEN` = the token, for Production → Save → Deployments → Redeploy the newest.

The same token also lets StormScope's live scans and its Lab start instantly.
