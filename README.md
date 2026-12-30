# LumaMap Studio — Multi-Projector Auto-Mapping & Rave Visuals

Built for **MacBook Air / MacBook Pro + Single GoPro + 1–4 HDMI Projectors**.

## 5-Minute Rave Setup

### 1. Connect Your Projector(s)
* **Single or Multi-Display MacBook Pro:** Plug 1–4 projectors into HDMI / USB-C adapters and set all projectors to **Extended Display** (not Mirror) in macOS **System Settings → Displays**.
* **MacBook Air (or 2–4 projectors on ONE HDMI port):** Plug your MacBook into a **4K HDMI Video-Wall Splitter (2×1 or 2×2)** so macOS sees one 4K display and the splitter drives 2–4 1080p projectors with zero lag and frame-locked sync.

### 2. Connect Your Single GoPro
* **USB-C (HERO8+):** Install the free **GoPro Webcam Utility** for macOS → your GoPro appears in Chrome as a webcam.
* **HDMI Capture Dongle (HERO4–13, lowest scan latency):** GoPro HDMI → USB-C capture dongle → instant plug-and-play webcam.
* Place your single GoPro so it can see the entire area hit by all your projectors. You do **not** need to measure distances or angles.

### 3. Launch LumaMap
* Double-click **`Launch-RaveMapper-Mac.command`** (first time on macOS: right-click → **Open**).
* Or run in Terminal:
  ```bash
  python3 -m http.server 8765 --bind 127.0.0.1
  ```
  Then open **http://localhost:8765** in **Google Chrome**.

### 4. Map 1–4 Projectors Automatically
1. Pick your projector count (**1–4 Projectors**) in the top bar.
2. Open your outputs:
   * **Separate HDMI ports:** Click **Open P1**, **Open P2**, etc. Drag each window to its projector display and press **`F`** for Fullscreen.
   * **4K Video-Wall Splitter:** Click **Open 4K Video-Wall Window**, drag it to the splitter display, and press **`F`** for Fullscreen.
3. Switch Camera to **GoPro / Mac Webcam** (pick your GoPro in the **Camera & Overlap Map** tab).
4. Toggle **Align Grids** briefly to confirm `P1`–`P4` land on the right walls, then uncheck it.
5. Click **`Scan All Projectors`** (`S`). LumaMap blacks out non-scanning projectors, scans each one sequentially with Gray-code stripes, merges them into one unified room coordinate space, and computes **gamma-corrected overlap edge-blending** automatically!

### 5. Live Music, Visuals & Safety Masks
* Click **Use Mac Mic / Line-In** (or install free **BlackHole 2ch** for internal Mac audio) to track BPM, bass punch, and drops.
* Toggle **Auto-Pilot** or pick any preset manually (**Keys `1`–`8`**), or drop in seamless looping **Veo 3.1 / Gemini Omni MP4s** via **`+ Load MP4 Loop`**.
* Open **Surfaces & Mask Brush** to mute individual zones or paint red **Keep-Out** masks on any specific projector (`P1`–`P4`) so light never hits the DJ's eyes.
* Press **`Space`** anytime for instant **BLACKOUT** across all projectors.
* Export 1080p **Edge PNG**, **Mask PNG**, or **Edge-Blend Alpha PNG** per projector for Resolume, TouchDesigner, or MadMapper.
