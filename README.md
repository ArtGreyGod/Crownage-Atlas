# Crownage Atlas

A real-time grand-strategy territory simulation and wargame built on pure vector Natural Earth cartography. Start by unifying a historical regional theater, manage seasons, logistics, field armies, economy, and statecraft, and expand seamlessly across Continental, Super-Region, and World Stage campaigns.

## Key Features

### Pure Vector Cartography & Performance Presets
- **Natural Earth `1:50m` Vector Maps:** Rendered directly as resolution-independent `Path2D` vector coastlines, bathymetry rings, rivers, timberlands, and highland ridges via `world-atlas` and `topojson-client`.
- **4 Vector Resolution Settings:** Switch live between **Low** (Performance), **Med** (Balanced), **High**, and **Ultra** to tune DPR scaling, coastal halos, mountain chevrons, and border smoothing for phones or desktops.

### 4-Stage Ever-Expanding Campaign Progression
Conquer a theater to save your progress and expand directly into the next geographic tier (with full multi-slot campaign save/load support):
- **Stage I · Regional (`200×125`):** Iberian Strait, Japan, Korean Peninsula, Italian Peninsula, Great Britain, Aegean Basin
- **Stage II · Continental (`200×125`):** Western Europe & Maghreb, East Asian Seas & Rim, Northeast Asia & Yellow Sea, Roman Mediterranean & Balkans, North Atlantic & Europe, Eastern Mediterranean & Levant
- **Stage III · Super-Region (`280×175`):** Greater Asia & Indo-Pacific, Greater Europe & Atlantic Rim, Afro-Eurasian Heartland
- **Stage IV · World Stage (`360×210`):** The World Stage

### Operational Warfare & Multi-Select
- **Field Regiments:** Muster and command **Infantry Vanguards**, **Cavalry Raiders**, and **Siege Corps** with morale, entrenchment, and live **Town/Outpost Supply Lines**. Encircled or raided regiments become Cut Off and suffer attrition.
- **Wargame Multi-Select:** Use `Shift+Drag` marquee box selection, `Shift+Click` toggles, double-click (select all of class), or `Shift+A` (select all regiments) for coordinated formation marches and group stance orders (`Assault`, `Entrench`, `Raid`).
- **Tactical Frontline Tools:** Plot free **Assault Corridors** (`+18%` focused punch), station **Forward Garrisons** (`+35%` entrenched defense + sorties), drop 2-minute **Supply Outposts**, and build **Border Forts** (`+65%` defense ring) or **Coastal Ports** for amphibious landings.
- **Live Battle Odds Preview:** Hover any frontier to inspect local combat strength, terrain bonuses, forts, garrisons, active field armies, and caravan raid opportunities before committing troops.

### Economy, Diplomacy & Grand Simulation
- **Royal Treasury & Town Specializations:** Adjust **Tax Policy** (`Low`, `Balanced`, `War Tax`), issue **War Bonds**, raise **Mercenary Levies**, capture **Resource Landmarks**, and upgrade Towns or your Capital into **Market Hubs**, **Royal Granaries**, or **Guild Mints** dispatching raidable land caravans and maritime sea convoys.
- **Seasons, Stability & Settlement Cap:** Fight through Spring, Summer, Autumn, and Winter (with winter march penalties and cut-off attrition) while balancing your **Settlement Limit** and **Realm Stability**.
- **Imperial Statecraft Council (`C`):** Research **Technologies** and **Civics**, slot **Social Policy Cards**, respond to **Royal Dispatches**, and spend **Diplomatic Influence** on Cultural Exchanges, Trade Charters, Formal Pacts, Casus Belli Claims, or Inciting Unrest.
- **Dual Victory Conditions:** Win via **75% Land Domination** or by completing **3 of 4 Legacy Paths** alongside **45% land control**.

## Controls

### Desktop
- **Left-Click / Drag:** Push borders, draw focused spearheads, or command selected regiments
- **Shift+Drag / Shift+Click / Shift+A:** Box-select, toggle, or select all regiments/garrisons
- **Right-Click / Middle-Click Drag:** Pan the map (quick right-click cancels or deselects)
- **Scroll Wheel:** Zoom at cursor
- **`1`–`9`:** Quick-switch commands (`Attack`, `Muster`, `Corridor`, `Garrison`, `Outpost`, `Town`, `Fort`, `Port`, `Pact`)
- **`C` / `G` / `Tab` / `Space` / `M`:** Council / Codex & Rules Guide / Cycle Regiments / Pause / Mute

### Mobile & Touch
- **Pinch / Two-Finger Drag:** Zoom and pan the map
- **Bottom Touch Bar:** Switch between **Order**, **Pan**, and **Box Select** modes, cycle commit percentage (`25%` / `40%` / `60%` / `75%`), and access icon-first orders
- **Interactive Tutorial & Codex:** Built-in guided onboarding and rules reference accessible from the main screen or top-right menu

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons
- **Rendering & Cartography:** HTML5 2D Vector Canvas (`Path2D` + Marching Squares borders), `world-atlas` (`1:50m`), `topojson-client`
- **Audio:** Procedural Web Audio API synthesizer (`src/game/audio.ts`)

## Local Development

```bash
# Install dependencies
npm install

# Start the development server on http://localhost:3000
npm run dev

# Typecheck
npm run lint

# Build for production
npm run build

# Preview production build
npm run preview
```
