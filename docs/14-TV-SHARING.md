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

## 1b. A link for every place you post (nothing cut off)

Facebook and Instagram show a feed post at 4:5 at most, Stories and Reels at 9:16, and a shared
link as a 1.91:1 card. A TV recorded or streamed at another shape gets its top and bottom cut.
On the TV, tap **Share** and pick **Where is it going?** first; the link and the embed code then
hold the TV at exactly that shape, centered with dark bars around it, so every title, widget and
both tickers stay inside the part that is shown.

| Pick | Link ends with | Use it for |
| --- | --- | --- |
| Facebook feed | `?fit=facebook` (4:5) | Feed posts, and phone screen recordings you will post |
| Link card | `?fit=link` (1.91:1) | Recording the link card shape for Facebook, X or texts |
| Square post | `?fit=square` (1:1) | Square posts and chat apps |
| Stories and Reels | `?fit=story` (9:16) | Stories, Reels, TikTok, Shorts |
| Websites and live video | `?fit=wide` (16:9) | Web pages, YouTube, Facebook Live in OBS, TVs |
| Any screen | no `fit` | Fills whatever screen opens it |

`fit` works with every other option, for example `/tv?fit=story&scene=radar&kiosk=1`.
Admin → Page capture also offers **Facebook feed 4:5** and **Link card 1.91:1** for pictures,
GIFs and videos of any page or TV screen.

## 2. Put it on any website

1. Open https://weather.sswx.space/tv and tap **Share**.
2. Under **Where is it going?**, pick a shape: **Websites and live video** (most pages),
   **Stories and Reels** (sidebars and phones) or **Square post**.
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
   - URL: `https://weather.sswx.space/tv?kiosk=1&fit=wide`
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
- **Screens**: the screens that play sit at the top in their order. Drag a screen by its grip, or
  use **Move to** to jump it to any place (First, Last or a number). **×** stops a screen
  playing; every screen is listed below with an on/off switch (a screen you switch on joins the
  end of the order). Seconds and the screen's options are on its row.
- **Start view** and **Widgets** on a screen's row open that screen in the **Studio**.
- **Transitions**: one transition, or Mix.
- **Ticker**: a live preview first (Sample warnings shows a busy day). Layout (Two rows, One row,
  Warnings only), typeface, speed, the mark between items, the clock and its time zone; which
  warnings it carries, Group by type, Breaking for tornado warnings; your own messages with colored
  words, badges and an optional start and end time.
- **Partners ticker**: upload logos (resized automatically; "Remove the background" button), add
  names or messages, the line shown when there are no partners, and **Always show the advertise
  line** (it then runs every loop, after your partners).
- **Studio**: one live TV for every screen and shape. Step through the screens with the arrows,
  pick a shape at the top (TV and computer, Phone sideways, Tablet sideways, Square, Homepage card
  on phones, Phone upright), then choose **Widgets** or **Start view**.
  - **Widgets**: up to four on each screen. Tap a widget in the preview, then tap a spot (green
    spots are clear), drag it (let go near a spot to snap onto it, anywhere else keeps it exactly
    there), or pick its spot in the list. **Small**, **Medium** and **Large** set its size on this
    screen. **Add a widget** puts it **Here** or on **Every screen** (screens that already hold
    four keep their four). **Same spot and size on every screen** copies this screen's choice.
    A widget whose spot is covered by the screen's cards, its title or another widget moves to
    the nearest clear spot by itself, and the list says where and why. Switch on **Changes on this
    screen apply to (shape) only** to set a different spot or size on one shape.
  - **Start view** (screens with a map): drag, pinch or scroll the map in the preview, then
    **Keep for (shape)** or **Keep for every shape**. The screen's own motion starts from there.
- **Colors**: every color the TV paints. Type in the finder (flood, sunrise, ticker…) to jump to it.
  Warnings come first; a warning color changed here changes on the site's maps too. Groups starting
  with TV change only the TV.
- **Warning filter**: which warnings the warning history screens show.

Everything you save shows on every TV, embed and live stream the next time the TV loads.

## 6. Optional: make Page capture start instantly

Admin → Page capture starts within five minutes on its own. To make it start right away:

1. GitHub → your photo → **Settings** → **Developer settings** → **Personal access tokens** →
   **Fine-grained tokens** → **Generate new token**.
2. Name "Weather dispatch", Expiration as long as you like, **Repository access: Only select
   repositories → JeremyJ614/Weather**.
3. **Permissions → Repository permissions → Actions: Read and write** (or Contents: Read and
   write; the site uses whichever one the token allows) → Generate token → copy it.
4. Vercel → stormsync-weather → **Settings** → **Environment Variables** → Add
   `GITHUB_DISPATCH_TOKEN` = the token, for Production → Save → Deployments → Redeploy the newest.

The same token also starts StormScope's scans, Social Corner clips and the outage numbers. To see what
it may do: GitHub → Actions → Scheduled jobs → Run workflow, job `cron`, arg `dispatch-check`.
