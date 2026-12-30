# LumaMap Studio — Point-and-Shoot Auto-Projection Mapper

Built for **MacBook Air / MacBook Pro + GoPro + HDMI Projector**.

## 5-Minute Rave Setup (Tomorrow's Test)

### 1. Connect Your Projector
1. Plug your projector into your MacBook via HDMI / USB-C.
2. In macOS **System Settings → Displays**, set the projector to **Extended Display** (not Mirror).

### 2. Connect Your GoPro
* **Option A — USB-C (HERO8+):** Install the free **GoPro Webcam Utility** for macOS, plug in your GoPro via USB-C, and set lens mode to **Linear** (optional, looks cleaner in preview).
* **Option B — HDMI Capture Dongle (HERO4–13):** Connect GoPro HDMI → USB-C capture card → MacBook. Instant plug-and-play webcam with lowest scan latency.
* Mount or set the GoPro near the projector pointing at the wall/DJ booth/stage. You do **not** need to measure the distance between them.

### 3. Launch LumaMap
* Double-click **`Launch-RaveMapper-Mac.command`** (first time on macOS: right-click → **Open**, or run `chmod +x Launch-RaveMapper-Mac.command` once in Terminal).
* Or run in Terminal from this folder:
  ```bash
  python3 -m http.server 8765 --bind 127.0.0.1
  ```
  Then open **http://localhost:8765** in **Google Chrome**.

### 4. Map Your Room in ~4 Seconds
1. Click **Open Projector Window** → drag the black window onto your HDMI projector display → press **`F`** (or click the banner) for Fullscreen.
2. In the Control Deck, switch **Camera** from *Simulated 3D Rave Room* to **GoPro / Mac Webcam** (pick your GoPro in the **Camera & Scan** tab if multiple cameras appear).
3. Toggle **Align Grid** briefly to verify the projector covers your target space, then uncheck it.
4. Click **`Scan Space (3s)`** (keep projector & GoPro still during the flashing Gray-code stripes).
5. Done! Visuals automatically lock onto every detected wall, booth, speaker stack, and edge.

### 5. Connect Live Music
* Click **Use Mac Mic / Line-In** to react to room audio or a DJ mixer USB interface (for internal Mac audio, install free **BlackHole 2ch**).
* Toggle **Auto-Pilot** to let LumaMap switch visuals based on BPM & bass energy, or click any preset (**Keys `1`–`8`**) manually.
* Press **`Space`** anytime for instant **BLACKOUT**.

### 6. Keep-Out Safety Masks & Pro Exports
* Open the **Surfaces & Mask Brush** tab to click individual detected walls on/off, or paint red **Keep-Out** zones so projector light never hits the DJ's eyes or exits.
* Use **Export Edge Mask (PNG)** or **Export Surface Mask (PNG)** to drop your scanned 1080p room geometry straight into **Resolume, TouchDesigner, or MadMapper**.
