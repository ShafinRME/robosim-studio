---
title: RoboSim Studio — User Manual
version: 0.2.0
updated: 2027-01-03
---

# About this manual

This manual explains **what every screen, button and tool in RoboSim Studio does and how to use it**.
It grows together with the software: each feature is added here on the Day it is built and tested.

- **Software version covered:** v0.2.0 (Phase 1 — Circuit Lab, Phase 2 — Microcontroller Lab)
- **Last updated:** 2027-01-02 (Day 53)
- Features that are not built yet are listed under *Coming soon* and are not described in detail.

# 1. What is RoboSim Studio?

RoboSim Studio is a free, open-source robotics lab that runs in your web browser. When it is complete,
you will be able to design circuits, program Arduino, ESP32 and Raspberry Pi Pico boards, model sensors
and motors, tune controllers, simulate power electronics, drive robots in 2D and 3D, learn ROS 2, and
move simulated or real robots with your own hand gestures — with no installation and no licence fees.

It is organised into **10 labs** plus a learning platform:

| # | Lab | What it is for | Available from |
|---|---|---|---|
| 1 | Circuit Lab | Build and measure electronic circuits | v0.1 |
| 2 | Microcontroller Lab | Program Arduino, ESP32 and Raspberry Pi Pico boards | v0.2 |
| 3 | IoT Lab | ESP32 with Wi-Fi, MQTT and Bluetooth | v0.3 |
| 4 | Sensors & Actuators Lab | Realistic sensors, motors and drivers | v0.4 |
| 5 | 2D Robotics Lab | Mobile robots in 2D worlds | v0.5 |
| 6 | Control Systems Lab | PID, Bode plots, state-space control | v0.6 |
| 7 | Power Electronics Lab | Converters, solar MPPT, batteries | v0.6 |
| 8 | 3D Robotics Lab | Robot arms, rovers and drones in 3D | v0.7 |
| 9 | ROS Lab | ROS 2 concepts, navigation and SLAM | v0.8 |
| 10 | Gesture Control Lab | Move robots with hand and body gestures from a webcam | v0.9 |

# 2. Getting started

## 2.1 What you need

| Item | Requirement |
|---|---|
| Computer | Desktop or laptop (phones and tablets are not supported) |
| Memory | 8 GB RAM or more |
| Browser | Chrome or Edge 114 or newer (recommended), Firefox 128 or newer, or Safari 17 or newer. Brave, Opera and Vivaldi work like Chrome. |
| Screen | 1366 × 768 or larger, with keyboard and mouse or touchpad |
| Internet | Needed for the first load; loaded labs keep working offline |

The studio is tested in all of these browsers on Windows, macOS and Linux. In an older browser,
a notice at the top of the page says which browsers work and what is missing:

![The notice in a browser that is too old](images/browser-too-old.png)

## 2.2 Opening RoboSim Studio

Open your browser and go to **<https://robosim-studio-lemon.vercel.app>**, then click **Open the
studio**. Nothing to install and no account: your projects are saved in this browser. The
**Docs** page (`/docs`) links this manual, the list of changes and where to report a problem.

**During development (on the developer's computer):** `http://localhost:3100`.

# 3. Home page

![The home page (dark theme)](images/home-page.png)

The home page is the first screen you see. It explains what RoboSim Studio is and takes you to the
studio.

| Part of the page | What it does |
|---|---|
| **Top bar** | The logo (a robot's coordinate frame and servo joint — also the icon in your browser tab), **Docs** (the documentation page: this manual, what's new, help), **GitHub** (the source code, in a new tab), **Open the studio** and the theme switch. |
| **Open the studio** | Opens the studio workspace (chapter 7). It appears three times on the page. |
| **Try an example** | Opens the studio with the Examples window (8.23). |
| **Source on GitHub** | Opens the source code in a new tab. |
| **Release line** (under the buttons) | The version, the labs that are ready and the lab that comes next — for v0.1.0: *Circuit Lab ready; the Microcontroller Lab comes next.* |
| **Chart** (right of the title) | A real result of the simulation kernel: the demo spring's position over 6 seconds (shaded: force on). It is calculated when the website is built. |
| **Ready today** | Six things the Circuit Lab does today. |
| **The 10 labs** | The labs in release order, each with one line about what it does and its phase: *available* (the Circuit Lab) or *planned* (the others, one by one). |
| **Footer** | Software version, the MIT licence, the source code, **Documentation** and the **UI kit** (the design preview page, chapters 4–6). |

# 4. Appearance: light and dark themes

![Theme switcher (top right) and the UI kit in the dark theme](images/theme-dark.png)

RoboSim Studio has a **dark** theme (the default — easier on the eyes during long sessions and it makes
circuits and plots stand out) and a **light** theme (good for classrooms, projectors and printing).

**How to change the theme**

1. Find the **SYSTEM · LIGHT · DARK** switch (top right of the page).
2. Click **LIGHT** or **DARK**. The whole page changes at once.
3. Click **SYSTEM** to follow your computer's own light/dark setting automatically.

![The same page in the light theme](images/theme-light.png)

| Option | What happens |
|---|---|
| **System** | Uses your operating system's setting and follows it if it changes. |
| **Light** | Light grey workspace with white panels. |
| **Dark** | Deep graphite workspace with a teal accent (default). |

- Your choice is **remembered** on this computer and browser, even after closing it.
- **Keyboard:** press **Tab** to reach the switch, then **←** / **→** to change the theme.

# 5. Entering values (engineering number fields)

![An engineering number field: 4.7 kΩ entered, current calculated live](images/number-field.png)

Wherever you set a value with a unit — resistance, voltage, frequency, capacitance — RoboSim Studio
uses an **engineering number field**. You can type values the way engineers write them.

**Typing a value**

1. Click in the field and type the value, e.g. `4.7k`.
2. Press **Enter** (or click somewhere else). The field shows it neatly as **4.7 k** and the unit (Ω).
3. Everything that depends on the value updates immediately (in the example, the current).

**SI prefixes you can type**

| Type | Means | Example | Value |
|---|---|---|---|
| `p` | pico, × 10⁻¹² | `22p` | 22 pF |
| `n` | nano, × 10⁻⁹ | `100n` | 100 nF |
| `u` or `µ` | micro, × 10⁻⁶ | `4.7u` | 4.7 µF |
| `m` | milli, × 10⁻³ | `20m` | 20 mA |
| `k` | kilo, × 10³ | `4.7k` | 4 700 Ω |
| `M` or `meg` | mega, × 10⁶ | `1M` | 1 000 000 Ω |
| `G` | giga, × 10⁹ | `2.4G` | 2.4 GHz |

Small **m** is milli and capital **M** is mega. Normal numbers (`220`, `3.3`) and scientific notation
(`2.2e-6`) also work.

**Keys**

| Key | Action |
|---|---|
| **↑** / **↓** | Increase / decrease by one step |
| **Shift** + **↑** / **↓** | Change by ten steps |
| **Enter** | Accept the typed value |
| **Esc** | Cancel typing and go back to the previous value |

The small **▲ / ▼** buttons on the right of the field do the same as the arrow keys.

**If you type something that is not a number** (for example `abc`), the field turns **red** and the
old value is kept, so a wrong entry can never break a simulation. Correct the text or press **Esc**.

# 6. The workspace: panels, toolbar and inspector

![A workspace preview: Parts panel, canvas with toolbar, and Inspector](images/workspace.png)

RoboSim Studio's labs are built from three kinds of building blocks. You can also try them in a
small LED-circuit preview on the UI kit page (`/ui-kit` → **Workspace**). The studio itself is described
in chapter 7.

**Panels** are the boxes that hold each tool (parts list, inspector, oscilloscope…).

| Part of a panel | What it does |
|---|---|
| Title bar | Panel name in capitals, with an icon. A small grey number or text next to it gives extra info (e.g. how many parts). |
| Buttons on the right of the title bar | Actions for that panel, e.g. **+** to add a part. |
| Bottom line | Status of the panel, e.g. the current tool, grid size and number of warnings. |

**The toolbar** sits above the canvas.

| Control | What it does |
|---|---|
| **Select / Wire / Pan** (arrow, curve, hand) | Choose the mouse tool. Only one can be active; it lights up in teal. |
| **Run / Pause** (▶ / ⏸) | Start or pause the simulation. While running, the badge shows **LIVE** with a blinking light and current flows along the wires. |
| **Step** (▷|) | Advance the simulation by one step (when paused). |
| **Reset** (↺) | Return to the starting values. |
| **Zoom − / +** and the % value | Zoom the canvas out or in. |

- **Hover** over any tool to see its name and keyboard shortcut (e.g. **Wire W**).
- **Keyboard:** press **Tab** to enter the toolbar, then use **←** / **→** to move between tools and
  **Enter** to use one.

**The inspector** shows the properties of the selected part.

1. Click a part in the **Parts** panel or on the canvas — it is highlighted with a dashed teal frame.
2. Change its properties in the **Inspector** (name, value, rating, position, rotation, label).
3. Click a section title (**▸ COMPONENT**, **▸ TRANSFORM**…) to fold or unfold it.
4. The **Live simulation** section shows results in teal (current, voltage, power). If a value is
   dangerous — for example a resistor's power is above its rating — it turns **red** and the canvas
   status line shows a **warning**. This teaches the safe limits of real parts.

# 7. The studio workspace

![The studio: top bar, project tabs, four panels and the status bar](images/studio-overview.png)

The studio is where you will build and simulate. Open it with **Open the studio** on the home page
(or go to `/studio`). The **Canvas** is a schematic editor where you draw circuits (chapter 8); the
other labs fill the panels in later versions. You can arrange the workspace the way you like.

## 7.1 Parts of the window

| Part | What it does |
|---|---|
| **Top bar** | Logo, the **File · Edit · View · Help** menus, the simulation buttons, **Search commands…** and the theme switch. |
| **Logo** (top left) | Click it to go back to the **home page**. Your projects and the layout are saved, so nothing is lost; **Open the studio** brings you back to where you were. |
| **Help** menu | **Examples…**, **Keyboard shortcuts**, **System information**, **Home page** (same as the logo), **Documentation** (the Docs page, in a new tab), **Source code on GitHub** and **Report a problem**. **Home page** and **Documentation** can also be found with **Search commands…** (Ctrl + K). |
| **Simulation controls** (▶ ⏭ ■ 1×) | Run / Pause, Step, Stop and the simulation speed (see 7.6). |
| **Project tabs** | One tab per open project. **+** adds a new one. |
| **Explorer** and **Parts** (left, two tabs) | Explorer will list your project's files. **Parts** is the parts library: search it and place parts on the canvas (8.2). |
| **Canvas** (middle) | The schematic: place, select and arrange circuit parts on a grid (chapter 8). |
| **Console** (under the canvas) | A log of everything the studio tells you, with the time. |
| **Inspector** (right) | Shows the selected part with all its properties (8.4) and its live voltage, current and power (8.9), a wire's net, a net label, and the open project (name, lab, parts). |
| **Status bar** (bottom) | State, latest message, pointer position, Low-end mode and version. |

## 7.2 Arranging panels

Every panel has a **tab** (its name in capitals) and two buttons on the right of its title row.

| To… | Do this |
|---|---|
| Put two panels in one place as tabs | Drag a tab onto another panel's tab row. |
| Split a panel | Drag a tab onto the **edge** of another panel. A teal area shows where it will land. |
| Resize | Drag the thin gap between two panels. It lights up teal while you drag. |
| Float a panel as a window | Click the **window** button (▭) in its title row. Drag the window by its top strip. |
| Put a floating panel back | Click the **dock** button in the floating window's title row. |
| Fill the whole workspace with one panel | Click the **expand** button (⤢). Click it again to restore. |
| Close a panel | Click the **×** on its tab. |
| More options | **Right-click** a tab: Close, Close others, Close all, Float, Maximize. |

![A floating Inspector window above the canvas](images/studio-floating.png)

**Show or hide panels** with the **View** menu: a tick means the panel is open. A closed panel comes
back in its usual place. The panel shortcuts (**Alt + 1 … 0**) work the same way, with one help: a
panel that is open but hidden behind another tab comes to the front first; press again to close it.

![The View menu with panel ticks and their shortcuts](images/studio-view-menu.png)

**Your layout is saved.** The studio remembers how you arranged the panels on this computer and
browser and restores it next time. If the saved layout cannot be used, the studio opens the default
layout and says so in the status bar. To go back to the default at any time, choose
**View → Reset layout**.

## 7.3 Projects

- **New project:** click **+** next to the tabs, or **File → New project**. Projects are named
  *Untitled*, *Untitled 2*, … (up to 12 at once).
- **Switch:** click a tab, or use **←** / **→** when a tab has keyboard focus.
- **Close:** click the **×** on a tab, press **Delete** while a tab has keyboard focus, or use
  **File → Close project**. The next tab opens.
- With no project open, the workspace shows **New project** and **Recent projects**.

Projects are saved automatically (see 7.5). They have no parts yet — parts arrive with the labs.

## 7.4 Project name and Undo / Redo

![The Inspector with the project name, and the Edit menu offering "Undo Rename project"](images/studio-undo.png)

When no part is selected, the **Inspector** shows the **Project** section:

| Row | What it does |
|---|---|
| **Name** | The project's name. Click it, type a new name and press **Enter** (or click elsewhere). The project tab shows the new name; a long name is shortened with "…" and shown in full when you point at the tab. **Esc** cancels your typing. A name must have 1–100 characters. |
| **Lab** | The lab the project belongs to (*None yet* until labs arrive). |
| **Parts** | How many parts the project has. |

**Undo and Redo.** Every change to a project can be undone:

- **Undo:** press **Ctrl + Z** or choose **Edit → Undo**. The menu says what will be undone, for
  example **Undo Rename project**, and the status bar confirms it (*Undo: Rename project.*).
- **Redo:** press **Ctrl + Y** or **Ctrl + Shift + Z**, or choose **Edit → Redo**.
- When there is nothing to undo (or redo), the menu item is greyed out.
- Each project tab has its **own** undo history: Undo never changes another project.
- The studio remembers the last 200 changes of each project.
- Inside a text box (such as the project name while you type), **Ctrl + Z** undoes your typing, not
  the project.

## 7.5 Saving, files and sharing

![The File menu: recent projects, import, export and share link](images/studio-file-menu.png)

**Automatic saving.** You never need to press Save. Every change is saved in your browser about one
second after you make it, and also when you close or reload the page. When you open the studio again,
the same project tabs come back, with the same tab active. (Undo history starts fresh after a reload.)

> Projects are stored **in this browser on this computer only**. Clearing the browser's site data
> deletes them, and another browser or computer does not see them. To keep a backup or move a
> project, **export** it (below). If the browser does not allow saving (for example in some private
> windows), the status bar says *Your projects are not being saved.*

**Recent projects.** Choose **File → Recent projects…** (or press **Alt + O**) to see every project
saved in this browser, newest first, with its lab, number of parts and when it last changed.

![The Recent projects window](images/recent-projects.png)

| Button | What it does |
|---|---|
| **Open** | Opens the project in a new tab (or switches to its tab if it is already open). |
| **Delete** | Click once: the button turns red and says **Delete for good?** Click again to delete the project from this browser. If it is open, its tab closes. This cannot be undone — export the project first if you may need it again. |

**Export and import (.rsim files).** A `.rsim` file contains one whole project.

- **File → Export project** downloads the active project, for example `line-follower.rsim`.
- **File → Import project…** opens a `.rsim` file as a **new** project tab. It never replaces a
  project you already have, even one with the same name.
- Files that are not RoboSim Studio projects, are damaged, larger than 10 MB, or come from a newer
  version of RoboSim Studio are refused, and the status bar says why.

**Share links.** **File → Copy share link** copies a link to the clipboard. Anyone who opens it gets
their own **copy** of the project in their browser.

- The project is packed inside the link itself (after `#share=`). It is **not uploaded anywhere**.
- Only small projects fit in a link. For a larger one the studio says so — send a `.rsim` file
  instead.
- Opening a share link adds the project as a new tab and then removes the link from the address bar,
  so reloading does not add it twice. A damaged link is refused with a message.

## 7.6 Running a simulation

![A simulation running: controls in the top bar, live values on the canvas, time in the status bar](images/simulation-running.png)

**Run plays your circuit over time** (see 8.11). An empty project runs a small **demo simulation**
instead: a weight on a spring with a damper, pushed by a force that switches on and off every
second. Both are controlled the same way.

| Control | What it does |
|---|---|
| **▶ Run** | Starts the simulation, or continues it after a pause. While it runs, the button becomes **⏸ Pause**. Keys: **Ctrl + Enter** (run / pause). |
| **⏭ Step** | Moves the simulation forward by one step of **1 ms**, then stops. Use it to look at what happens step by step. Works when the simulation is paused or stopped. Keys: **Alt + .** |
| **■ Stop** | Stops and goes back to **0 s**: everything starts again from the beginning. Keys: **Ctrl + Shift + Enter**. |
| **Speed** (1×) | How fast simulated time runs compared with real time: from **0.1×** (ten times slower, to watch fast events) to **10×** (ten times faster). |

While a simulation is loaded:

- The **status bar** shows its state (**Idle**, **Running**, **Paused**), the simulated time (for
  example *t 2.919 s*) and, while running, how many steps per second the computer manages (about
  **1000 steps/s** at 1×).
- The **canvas** shows the live values in its top-right corner — here the force (*on* / *off*), the
  position (m) and the speed (m/s) of the weight.
- If your computer cannot keep up, the status bar shows **⚠ Behind**: the simulation then runs slower
  than real time instead of freezing the studio. Lower the speed or close other programs.
- A circuit that cannot keep its pace shows **Speed 80 %** instead (measured over the last five
  seconds), for example an Arduino program on a slower laptop (chapter 9). Time *inside* the
  simulation stays exact: only your wall clock runs ahead of it.

> The simulation runs in the background (in its own *worker*), so the studio stays smooth while it
> runs: you can move panels, edit and type as usual.

## 7.7 Status bar and Low-end mode

![The status bar](images/studio-status-bar.png)

| Part | What it shows |
|---|---|
| **Idle / Running / Paused** | Simulation state, with the simulated time and steps per second (see 7.6). |
| Message | The latest message, e.g. *Saved layout restored.* All messages are in the **Console**. |
| **60 fps · slowest 17 ms** | Only with **View → Show frame rate** (off at first): how many pictures per second the studio draws, and the slowest one in the last second (7.10). Green from 55 fps, amber below, red below 30. |
| **X … Y …** | Mouse pointer position on the schematic grid, in millimetres or inches (**View → Schematic**). |
| **Low-end off / on** | Click to switch **Low-end mode** (below). **· auto** means the studio switched it on by itself for this computer; point at the button to see why. |
| **v0.2.0** | Software version. |

**Low-end mode** makes the studio lighter for slower computers: animations are off, the numbers in
the status bar and on the canvas update less often, and the simulation sends fewer updates (later,
3D views will also use fewer pixels and no shadows). Your choice is remembered.

The studio switches Low-end mode on **by itself** when the computer has 4 GB of memory or less, 2
processor cores or fewer, no WebGL2 3D graphics, or draws graphics without a graphics card. It
then says why once in the Console. If you switch it on or off yourself, your choice wins.
Brave reports a made-up memory size and number of cores to protect your privacy, so in Brave the
studio does not use those two (a 12 GB laptop is not mistaken for a 4 GB one).

**System information** (**Help → System information**) shows what the studio found out about your
computer and whether Low-end mode is recommended, with a button to switch it. This information is
used only on your computer and is never sent anywhere.

![The System information window — here on a computer without a graphics card, so Low-end mode is recommended](images/system-info.png)

| Row | What it shows |
|---|---|
| **Memory**, **Processor cores** | As reported by the browser (browsers report at most "8 GB"). |
| **3D graphics (WebGL2)** | Whether 3D views can work on this computer. |
| **Graphics**, **Drawn by** | The graphics chip, and whether a graphics card or the processor draws the 3D views. Some browsers (for example Brave and Safari) hide the chip for privacy: then it says *Hidden by the browser*. |
| **Low-end mode recommended** | *No*, or *Yes* with the reasons. |

## 7.8 Command palette

![The command palette, searching for "lay"](images/command-palette.png)

Every action in the studio can be found and run from one search box.

1. Press **Ctrl + K** (**⌘ + K** on a Mac) or click **Search commands…** in the top bar.
2. Type a few letters — for example `lay` finds **Reset layout**. Matching letters light up in teal.
3. Use **↑** / **↓** to choose and **Enter** to run, or click a command. **Esc** closes the palette.

- Commands you used recently are listed first.
- A command that cannot run right now (for example *Next project tab* with only one project) is shown
  dimmed.
- The keys on the right of a command are its keyboard shortcut.

## 7.9 Keyboard shortcuts

Press **Ctrl + /** or **?** (or **Help → Keyboard shortcuts**) to see this list in the studio.

![The Keyboard shortcuts window](images/keyboard-shortcuts.png)

| Keys | Action |
|---|---|
| **Ctrl + K** | Command palette (open / close) |
| **Delete** (on a project tab) | Close that project |
| **Ctrl + /** or **?** | Keyboard shortcuts window |
| **Ctrl + Z** | Undo |
| **Ctrl + Y** or **Ctrl + Shift + Z** | Redo |
| **Ctrl + Enter** | Run / pause the simulation |
| **Alt + .** | Step the simulation (1 ms) |
| **Ctrl + Shift + Enter** | Stop the simulation (back to 0 s) |
| **Alt + N** | New project |
| **Alt + O** | Recent projects |
| **Alt + W** | Close project |
| **Alt + ]** / **Alt + [** | Next / previous project tab |
| **Alt + 1 … 4** | Show or hide Explorer, Canvas, Inspector, Console |
| **Alt + 5** | Show or hide the Parts panel |
| **Alt + 6** | Show or hide the Oscilloscope panel |
| **Alt + 7** | Show or hide the Breadboard panel |
| **Alt + 8** | Show or hide the Code panel |
| **Alt + 9** | Show or hide the Serial Monitor |
| **Alt + 0** | Show or hide the Serial Plotter |
| **Alt + L** | Show or hide the Logic Analyzer |
| **Alt + Shift + R** | Reset layout |
| **Alt + Shift + L** | Low-end mode on / off |
| **A**, **W**, **L**, **F**, **+**, **−**, **R**, **X**, **Y**, arrows, **Delete**, **Ctrl + A** (on the canvas) | Schematic keys — see chapter 8 |

- On a Mac use **⌘** instead of **Ctrl** and **⌥ Option** instead of **Alt**.
- While you type in a text box (such as the palette search), only **Ctrl** shortcuts work, so your
  typing is never interrupted. **Ctrl + Z** and **Ctrl + Y** then undo and redo your typing.
- The browser keeps some keys for itself (Ctrl + N, Ctrl + W, Ctrl + Tab…), so the studio uses
  **Alt** for those actions instead.

## 7.10 Speed on slower computers

RoboSim Studio is built to stay smooth — 60 pictures a second while you edit — on the slowest
laptops sold with 8 GB of memory, even while a circuit runs. Every change to the studio is checked
for this automatically: a 62-part circuit runs while parts are dragged, the view is panned and
zoomed and a wire is drawn, on a test computer slowed down to the speed of such a laptop.

To see the speed on your own computer, choose **View → Show frame rate**. The status bar then
shows, for example, **60 fps · slowest 17 ms**:

![Frame rate in the status bar while a 62-part circuit runs](images/frame-rate.png)

| You see | What it means |
|---|---|
| **55–60 fps**, slowest under about 35 ms (green) | Smooth. |
| **30–54 fps** (amber) | Usable, but movement may look uneven. Try **Low-end mode** (7.7). |
| **Under 30 fps** (red) | Too slow. Switch on **Low-end mode**, close other heavy tabs or programs, and if it stays slow, report it with **Help → Report a problem**. |

If the number is low even when nothing moves, the browser itself is holding the frames back to
save power — for example Edge's efficiency mode or a laptop's battery saver. Plug in the charger or
turn the power saving off, then look again.

# 8. Drawing a schematic

![The schematic editor: the Parts panel on the left, the tool palette on the canvas, R2 selected and shown in the Inspector](images/schematic-editor.png)

The **Canvas** is a schematic editor that works like professional circuit software. Parts sit on a
grid of **2.54 mm (0.1 inch)** — the standard spacing of component pins — so their connection points
always line up. Parts come from the **Parts** panel (8.2); wires and net labels connect them
(8.6–8.8).

The **tool palette** on the left of the canvas has, from the top: **Select** (Esc), **Wire** (W),
**Net label** (L) and **Add part** (A), then **Rotate**, **Mirror left–right**, **Mirror top–bottom**
and **Delete** for the selection.

## 8.1 Moving around: zoom and pan

| Do this | To |
|---|---|
| Turn the **mouse wheel** | Zoom in or out around the mouse pointer (10 % to 3 200 %) |
| Drag with the **middle mouse button**, or hold **Space** and drag | Pan (move the view) |
| **Shift** + mouse wheel | Pan left and right |
| Press **F** (or **Home**), or click **⛶** in the zoom bar | Zoom to fit the whole drawing |
| Press **+** / **−**, or click the zoom bar buttons | Zoom one step in or out |
| Click the **%** value in the zoom bar, type a zoom (for example `150`) and press **Enter** | Zoom to exactly that size, around the middle of the canvas (`100` = real size). Only **10 % to 3 200 %** is accepted: any other value is not applied, the old zoom stays and the status bar says why. **Esc** leaves the zoom as it was |

The small cross on the grid is the origin (0, 0). The status bar shows where the pointer is on the
grid, in millimetres or inches.

## 8.2 The parts library and placing parts

![The Parts panel: parts by group, each with its own symbol](images/parts-panel.png)

The **Parts** panel (the tab beside Explorer; **View → Parts** or **Alt + 5**) lists every part,
grouped like a component catalogue, each with a small drawing of its symbol, one line about what it
does, and its name prefix (R, V, SW…).

| Part | Name | What it is | You can set |
|---|---|---|---|
| DC voltage source | V1, V2… | A fixed voltage between + and −, like an ideal battery | Voltage |
| DC current source | I1… | A fixed current, whatever the voltage | Current |
| Ground | GND1… | The 0 V reference; every circuit needs one | — |
| Resistor | R1… | Limits current (V = I × R) | Resistance, tolerance, power rating |
| Potentiometer | RV1… | A resistor with a sliding wiper (a turnable voltage divider; turn it on the canvas, section 8.14) | Resistance, wiper position (0–100 %) |
| Capacitor | C1… | Stores charge: its voltage changes over time; blocks steady (DC) current | Capacitance, initial voltage, voltage rating |
| Inductor | L1… | A coil: its current changes over time; at DC almost a wire | Inductance, series resistance, initial current, max current |
| Switch (SPST) | SW1… | An on/off switch; open by default (flip it on the canvas, section 8.14) | Closed (on / off) |
| Push button (NO) | SW1… | Connects only while you hold it down (section 8.14) | — |
| Push button (NC) | SW1… | Closed at rest; breaks the circuit while you hold it down (section 8.14) | — |
| Signal diode (1N4148) | D1… | Lets current flow one way only (anode → cathode), about 0.7 V drop | Max current |
| Rectifier diode (1N4007) | D1… | The same for power supplies, up to 1 A | Max current |
| Zener diode | D1… | Holds a fixed voltage when current flows backwards through it | Zener voltage, Zener impedance, power rating |
| LED | LED1… | A diode that lights up; always use a resistor in series | Colour, max current |
| NPN transistor (2N3904) | Q1… | A small current into the base switches or amplifies a larger collector current (section 8.15) | Current gain β (hFE), max collector current, power rating |
| PNP transistor (2N3906) | Q1… | The same with currents and voltages reversed: switches the high side (section 8.15) | Current gain β (hFE), max collector current, power rating |
| N-channel MOSFET (2N7000) | Q1… | A voltage on the gate switches the drain current; the gate draws no current (section 8.15) | Max drain current, power rating |
| P-channel MOSFET (BS250) | Q1… | The same reversed: on when the gate is below the source (section 8.15) | Max drain current, power rating |
| Op-amp (ideal) | U1… | An amplifier with huge gain and no limits; needs no supply (section 8.15) | — |
| Op-amp (LM358-type) | U1… | A real op-amp: needs a supply on V+ and V−; its output stays inside the supply (section 8.15) | Max output current |
| Multimeter | XMM1… | Measures voltage, current or resistance between its two probes (section 8.12) | Mode (V, A, Ω), input resistance, shunt resistance |
| Function generator | XFG1… | A voltage that changes in time: sine, square, triangle or PWM (section 8.13) | Waveform, frequency, amplitude, offset, duty cycle |
| Oscilloscope | XSC1… | Shows up to four voltages over time on the Oscilloscope panel (section 8.13) | Time / div, volts / div and position per channel, trigger, input resistance |
| LDR (light sensor) | LDR1… | A resistor whose value falls as light rises (section 8.14) | Light, resistance at 10 lx, gamma, dark resistance |
| NTC thermistor | TH1… | A resistor whose value falls as it warms (section 8.14) | Temperature, resistance at 25 °C, beta |
| DC motor | M1… | Turns with a speed that follows its voltage; a load slows it (section 8.16) | Datasheet values, shaft load |
| Buzzer (active) | BZ1… | Beeps from a DC voltage; polarised (section 8.16) | Rated voltage and current, sounds from, max voltage, tone |
| Buzzer (passive) | BZ1… | Sounds at the frequency it is driven at, e.g. `tone()` (section 9.9) | Rated voltage and current, max voltage |
| Relay (SPDT) | K1… | A coil that switches a changeover contact (section 8.16) | Coil voltage, resistance, inductance, pull-in, drop-out, operate / release time, contact resistance and rating |
| 7-segment display | DS1… | Eight LEDs shaped as a digit, one common pin (section 8.16) | Common cathode / anode, colour, max current per segment |
| OLED display 128×64 (I2C) | DS1… | A small graphic display on two wires, SDA and SCL (section 9.12) | I2C address, pixel colour, max voltage |
| OLED display 128×64 (SPI) | DS1… | The same display on five signal wires, with much faster pictures (section 9.12) | Pixel colour, max voltage |
| LCD 16×2 (I2C) | DS1… | A text display, two lines of 16 characters, on two signal wires (section 9.14) | I2C address, backlight, max voltage |
| Servo motor | M1… | Turns its arm to an angle that a pulse tells it (section 9.13) | Pulse at 0° and at 180°, time for 60°, running current, max voltage |
| Arduino Nano | A1… | The Uno's chip on a small board that plugs into the breadboard (section 9.16) | Program |
| Arduino Mega 2560 | A1… | A large board with 54 digital and 16 analog pins (section 9.16) | Program |
| Raspberry Pi Pico | A1… | A small 3.3 V board that runs Python or an Arduino sketch (section 9.17) | Program |
| ESP32 DevKit | A1… | A 3.3 V board with an ESP32 that runs Arduino sketches (section 9.18) | Program |
| RGB LED | LED1… | Red, green and blue LEDs in one package (section 8.16) | Common cathode / anode, max current per colour |
| Battery | BT1… | A real battery: its voltage drops as it delivers current (section 8.17) | Voltage (no load), internal resistance, capacity, max current |
| Voltage regulator 7805 (5 V) | U1… | A steady 5 V from 7–35 V (section 8.17) | Max power, rated output current, max input voltage |
| Voltage regulator AMS1117-3.3 | U1… | A steady 3.3 V from 4.5–15 V, low dropout (section 8.17) | Max power, rated output current, max input voltage |
| Fuse | F1… | Melts and opens when too much current flows for too long (section 8.17) | Rated current, speed (fast / slow-blow) |

**Search.** Type in the box at the top: the list filters as you type — by name (`resistor`), short
word (`pot`, `gnd`, `battery`, `toggle`) or prefix (`sw`). Every word must match.

![Searching for 10k: the parts that can be 10 kΩ (resistor, potentiometer, thermistor), with the value ready](images/parts-search.png)

**Search by value.** Type a value the way it is printed on parts — `10k`, `4k7`, `220R`, `9V`,
`2mA` — and the parts that can have it are shown with the value in a teal tag. The part you place
then starts with that value. A number with a prefix and no unit (`10k`) means ohms.

**Placing a part** — three ways:

1. **Click** a part in the list, or choose it with **↑** / **↓** and press **Enter**. The canvas
   switches to placing it: a teal outline follows the pointer and snaps to the grid.
   - **R** turns it 90° (**Shift + R** the other way), **X** mirrors it left–right, **Y** top–bottom.
   - Click to place it. You stay in the tool, so you can place more of the same part.
   - **Esc** or right-click (or the arrow tool) stops placing.
2. **Drag** a part from the list onto the canvas. A teal outline shows where it will land; let go to
   place it. The new part is selected, ready to move or edit.
3. On the canvas, press **A** (or click **Add part** in the tool palette): the cursor jumps to the
   parts search. Type, press **Enter**, click to place.

![Dragging a switch from the Parts panel: the teal outline shows where it will land](images/parts-drag.png)

While you place a part, the **Add part** button shows that part's symbol. **Esc** in the search box
clears it. The parts you placed last are listed first under **Recently used**.

Every part gets the next free name automatically — **R1**, **R2**, … **V1**, **I1**, **SW1**,
**GND1** — and a sensible starting value (for example 1 kΩ, 5 V, 1 mA, 10 kΩ at 50 %).

![Placing a resistor: the teal outline shows where it will go](images/schematic-placing.png)

## 8.3 Selecting and editing

![Box selection: dragging from left to right selects the parts fully inside the box](images/schematic-box-select.png)

| Do this | To |
|---|---|
| Click a part | Select it (it turns teal with a soft box around it). Wires and labels are selected the same way (8.7). |
| **Shift** + click | Add a part to the selection |
| **Ctrl** + click | Add or remove one part |
| Drag on empty canvas **from left to right** | Select the parts **fully inside** the box (solid outline) |
| Drag on empty canvas **from right to left** | Select every part the box **touches** (dashed outline) |
| **Ctrl + A** | Select everything |
| **Esc**, or click empty canvas | Select nothing |
| Drag a selected part | Move the selection, by whole grid steps |
| **Arrow keys** | Move the selection one grid step (**Shift** + arrow: ten steps) |
| **R** / **Shift + R** | Rotate the selection 90° clockwise / counter-clockwise |
| **X** / **Y** | Mirror the selection left–right / top–bottom |
| **Delete** (or **Backspace**) | Delete the selection |

The **rotate**, **mirror** and **delete** buttons at the bottom of the tool palette do the same. A
group of parts turns and mirrors around its middle, keeping its layout. Every change is one step
for **Undo** (**Ctrl + Z**) — the Edit menu says what will be undone, for example *Undo Move 2 parts*.

## 8.4 Changing parts in the Inspector

![A potentiometer in the Inspector: its resistance and wiper position](images/inspector-properties.png)

Select one part and the Inspector shows **every property of that part**:

| Row | What you can do |
|---|---|
| **Name** | Rename the part (it must start with a letter, for example `R_load`). |
| **Type** | What kind of part it is (point at it to read what the part does). |
| **Numbers** (Resistance, Voltage, Current, Tolerance, Power rating, Wiper position…) | Type a new value and press **Enter**. Write it the way it is printed on parts: `4.7k`, `4k7`, `4.7 kΩ`, `220R`, `100n`, `500 mV`, `25 %`. Point at the row's name to see the allowed range. A value that is not possible (for example `0` Ω or a wiper at `150 %`) is refused with a message in the status bar, and the old value stays. |
| **On / off** (the switch's **Closed**) | Click the switch control. The symbol on the canvas changes: a closed switch is drawn closed. (The ON / OFF control under the switch on the canvas does the same, section 8.14.) |
| **Position**, **Orientation** | Where the part is (from the origin) and how it is turned and mirrored. |

**Esc** in a field puts the old value back. Every change is one step for **Undo**.

![Two resistors selected: Resistance shows Mixed because their values differ](images/inspector-multi.png)

**Several parts at once.** Select two or more parts **of the same type** (for example all
resistors): the Inspector shows *Selection · 2 × Resistor* and the same rows. A row whose values
differ says **Mixed**. Type a value and press **Enter** to give it to all of them — one step for
Undo (*Undo Set resistance of 2 parts*). With different kinds of parts selected, the Inspector shows
how many of each.

## 8.5 Symbol style and units

![Our own schematic symbols in IEC and ANSI style: as placed, turned 90° and mirrored](images/schematic-symbols.png)

**View → Schematic** chooses:

- **IEC symbols** (default; box resistor, used in Europe, Asia and most textbooks) or **ANSI
  symbols** (zig-zag resistor, used in the USA).
- **Units: millimetres** or **Units: inches** for the pointer position and the Inspector.

Your choice is remembered in this browser. Part names and values always stay upright and readable,
however a part is turned.

## 8.6 Connecting parts with wires

![Drawing a wire: the solid part is fixed, the dashed part follows the pointer to R2's pin](images/schematic-wiring.png)

1. Press **W**, or click **Wire** (second button of the tool palette).
2. Click on a part's **pin end** (the small orange circle) to start the wire.
3. Move the mouse: a dashed **L-shaped** preview follows the pointer. Press **/** to switch it between
   *across first* and *down first*.
4. Click on empty grid to fix a **corner**, as many times as you need.
5. Click on another **pin** or on another **wire**: the wire ends there by itself and is connected
   there. To end it anywhere else, **double-click** or press **Enter**.
6. You stay in the wire tool for the next wire. **Esc** drops the wire you are drawing; a second
   **Esc** goes back to the arrow tool.

| Key | While drawing a wire |
|---|---|
| **Backspace** | Remove the last corner you clicked |
| **/** | Switch the corner direction |
| **Enter** or double-click | End the wire here |
| **Esc** or right-click | Drop this wire |

**What is connected, and what is not** (the same rules as professional circuit software):

- A wire is connected where one of its **ends** touches a pin or the end of another wire.
- A wire joins the **middle** of another wire only where **you click** on it: starting or ending a
  wire on another wire connects them there, and a **dot** is drawn. (Inside, the wire you clicked is
  cut in two at that point, so three wire ends meet. You will see it as two wires when you select it.)
- A wire that only **passes over** something is **not** connected to it: not to a wire it crosses,
  not to the end or corner of another wire, and not to a pin. No dot is drawn there.
- Where three or more connections meet, a **dot** is drawn. No dot means no connection.
- A connected pin loses its small circle, so open (unconnected) pins are easy to see.

## 8.7 Moving and editing wires

![R2 being dragged to the right: its wires stretch and stay connected](images/schematic-rubber-band.png)

- **Wires follow the parts.** Drag a part, turn it (**R**) or mirror it (**X** / **Y**): the wires
  connected to it stretch and add a corner where needed, so nothing comes loose. You see this live
  while you drag.
- **Select a wire** with the arrow tool: click it (it turns teal), **Shift** / **Ctrl** + click to add
  more, or drag a selection box: wires, parts and labels are selected together. **Ctrl + A** selects
  everything.
- A selected wire **moves** with the arrow keys or by dragging, and **Delete** removes it. Moving a
  wire on its own takes it off its pins; move it together with its parts to keep everything connected.
- As always, every change is one step for **Undo** (**Ctrl + Z**), for example *Undo Delete 1 wire*.

![A selected wire in the Inspector: it is on net VOUT, which connects R1 pin 2 and R2 pin 1](images/schematic-net-inspector.png)

Select **one wire** and the Inspector shows:

| Row | Meaning |
|---|---|
| **Net** | The name of the connection the wire belongs to: a label name (here **VOUT**), **GND**, or a name made from the first pin, for example `N_V1_+`. *Not connected* means the wire touches no pin. |
| **Pins on net** | Every pin on this connection, written *part.pin*, for example `R1.2` (pin 2 of R1) or `V1.+`. |
| **Length**, **Corners** | Size and shape of the wire. |

## 8.8 Net labels, copy and paste

![The net label tool asks for the name first](images/schematic-label-name.png)

A **net label** gives a connection a name. **All labels with the same name are connected**, even when
no wire joins them, which keeps big drawings tidy. A label named **GND** connects to ground.

1. Press **L**, or click **Net label** (third button of the tool palette).
2. Type the name (1–32 letters, digits or `_ + . -`, for example `VOUT`, `SDA`, `5V`) and press **Enter**.
3. Click on a wire or a pin end to place the label there. You can place more: a name ending in a
   number counts up by itself (`D0`, `D1`, `D2`…).
4. **R** turns the next label (for vertical wires). **N** asks for a new name. **Esc** stops.

A label is selected, moved, turned (**R**) and deleted like a part. Select one label and the Inspector
lets you **rename** it and shows how many labels share its name.

**Copy, cut, paste and duplicate** work on everything you select (parts, wires and labels):

| Keys | Does |
|---|---|
| **Ctrl + C** | Copy |
| **Ctrl + X** | Cut (copy, then delete) |
| **Ctrl + V** | Paste at the mouse pointer |
| **Ctrl + D** | Duplicate next to the original |

Pasted parts get new free names (if R1 and R2 exist, a copied R1 becomes R3), and the pasted items are
selected so you can move them straight away. You can copy between project tabs and browser windows.
The studio only pastes RoboSim drawings: anything else on the clipboard is ignored with a message, and
nothing from the clipboard is used without being checked.

## 8.9 Live DC results: voltages, currents and power

![A 5 V supply with R1 (1 kΩ) and R2 (2.2 kΩ): voltages on the wires, R1's voltage, current and power in the Inspector](images/dc-results.png)

RoboSim Studio **solves your circuit while you draw**. A moment after every change, it works out the
**DC operating point**: the steady voltage at every point of the circuit and the current through
every part, like a multimeter on every wire at once. It uses Modified Nodal Analysis, the method
professional circuit simulators (SPICE) use, and runs in the background, so drawing never slows
down.

**What you see**

| Where | What it shows |
|---|---|
| **Blue tags on the wires** | The voltage of that connection, measured from ground (0 V). Ground wires have no tag: they are 0 V by definition. A connection without a wire gets its tag next to a pin. Tags hide while you drag a part and come back when you let go. |
| **Inspector**, selected part | Under the heading **DC operating point · live**: **Voltage**, **Current** and **Power** of the part (4 digits). A potentiometer also shows **Wiper (to 2)**: the wiper's voltage measured from pin 2. These are results, not settings: a source has a *Voltage* setting at the top and its measured *Voltage* here. |
| **Inspector**, selected wire | The **Voltage** of the wire's net. |
| **DC chip** (bottom left of the canvas) | **✓ DC · solved** (green), **⚠ DC · 2 warnings** (amber) or **✗ DC · cannot solve** (red). Click it to see the list. |

**Signs (as in SPICE).** A part's current is positive when it flows into its first pin (pin 1, or +)
and out of the other. So a supply that **delivers** power shows a **negative** current and negative
*Power absorbed* — for example −2.5 mA and −12.5 mW for a 5 V supply driving 2 kΩ. Resistors always
show positive power.

![Two 10 Ω resistors on 5 V: each takes 625 mW, more than its 250 mW rating](images/dc-warnings.png)

**Warnings (amber)** — the circuit is solved, but something deserves a look:

- *"R1 is beyond its rating: 625 mW of 250 mW."* — the resistor takes more power than its
  **Power rating** (Inspector). In a real circuit it would get too hot. The part gets an amber dashed
  outline. Use a larger resistance or a resistor with a higher rating.
- *"Pin 2 of R3 is not connected to anything."* — a loose pin. Normal while you are still drawing.
  A part with no wire at all gets one message instead: *"R3 is not connected to anything yet."*
- *"V1 is short-circuited through SW1: 5 kA would flow."* — more than 10 A flows, far more than a
  battery or bench supply can give: there is a short circuit. The supply and the parts on the short
  get an amber outline. Add a resistor or a load so the current is limited.
- *"R2 is short-circuited: a wire or a breadboard strip joins its two pins, so no current flows through it."* — a wire
  goes straight from one pin of the part to the other, so the part does nothing. Rings mark the two
  joined pins. (A potentiometer with its wiper wired to one end is a normal *variable resistor* and
  is not flagged.)
- *"R3 is not connected to ground, so it is left out of the results."* — a part, or a group of parts,
  has no path to ground. The **rest of the circuit is still solved**; the parts left out get an amber
  outline, have no voltage tags, and the Inspector shows **Result: Not grounded** for them. Wire them
  into the circuit (or to a ground), or delete them.
- *"The results may be inaccurate…"* — very rare: part values so extreme (for example 1 mΩ next to
  1 TΩ) that the numbers cannot be exact. Bring the values closer together.

![V1 shorted through the closed switch SW1: pointing at the warning highlights V1 and SW1](images/dc-short-circuit.png)

![R3 is wired only to itself: it is left out of the results, and the Inspector shows "Not grounded"](images/dc-left-out.png)

![Without a ground the circuit cannot be solved; the list says why and what to do](images/dc-no-ground.png)

**Problems (red)** — the circuit cannot be solved as drawn. Nothing is calculated, the tags
disappear, the parts concerned get a red dashed outline, and the list explains what to do:

| Message | What it means | What to do |
|---|---|---|
| *The circuit has no ground (GND)…* | There is no 0 V point to measure from. | Place a **Ground** and connect it to the − side of your supply. |
| *V1 is short-circuited: a wire connects its two sides directly.* | A wire joins the + and − of a supply. | Remove the wire, or add a resistor in series. |
| *V1 and V2 are joined directly (in parallel or in a loop)…* | Two ideal supplies fight each other with nothing to limit the current. | Put a resistor between them, or remove one. |
| *I1 has nowhere to send its current.* | A current source with no path for its current. | Connect a resistor (or another path) across it. |
| *Resistance of R1 must be more than 0 Ω.* | A value that is not possible. | Change it in the Inspector. |
| *The voltage where R2 and X1 meet cannot be worked out.* / *The current through X1 cannot be worked out.* | The equations have no single answer (rare: the checks above catch almost everything). Any warnings shown with it usually point at the cause. | Look at the parts named and how they are connected. |
| *This circuit is too big to solve yet…* / *The calculation took longer than 2 s…* | Far bigger than any drawing (the solver handles up to 50 000 unknowns). | Split the circuit; your drawing is never changed. |

**Finding the problem on the drawing.** Parts with a problem have a dashed outline (red for
problems, amber for warnings), and **rings** mark the pins a message is about (for example the two
joined pins of a short-circuited part). **Point at a message** in the list and its parts and pins
light up on the drawing; **click** it to **select the parts**. Problems and warnings are also
written once to the **Console** when you stop editing for a moment (the most important one last, so
it is the one the status bar shows). When they are all fixed, the Console says *Circuit solved: all
problems fixed.*

**Good to know**

- An **open switch** is modelled like a real one: a very large resistance (1 GΩ), so a tiny leakage
  current (nanoamps) flows and the voltages after it are microvolts — practically zero. A closed
  switch is 1 mΩ.
- The **potentiometer's** *Wiper position* is measured from pin 1: at 25 % on a 5 V supply the wiper
  is at 3.75 V.
- **View → Show DC results** (or **Ctrl + K** → *Show DC results*) turns all of this off and on;
  your choice is remembered.
- Results are exact to far better than 0.1 % (checked against 22 textbook circuits), and every
  answer is checked again before it is shown. Thousands of random, deliberately broken circuits are
  tested on every change: each one gives either real numbers or a plain-word message, never "NaN".

## 8.10 Diodes, Zener diodes and LEDs

![A red LED with 220 Ω on 5 V: 13.99 mA, it glows at about 70 % brightness](images/led-glow.png)

Diodes let current flow **one way only**: from the **anode** (the flat side of the triangle) to the
**cathode** (the bar). In that direction a silicon diode has about **0.7 V** across it; the other way
round it blocks (only nanoamps leak through).

| Part | Use it for | Typical values |
|---|---|---|
| **Signal diode (1N4148)** | Small currents: logic, protection, signal rectifying | 0.65–0.73 V at 5–20 mA, max 300 mA |
| **Rectifier diode (1N4007)** | Power supplies, reverse-polarity protection | about 0.9 V at 1 A, max 1 A |
| **Zener diode** | A simple voltage reference or regulator | Zener voltage at 5 mA (default 5.1 V), Zener impedance (default 7 Ω), power rating (default 500 mW) |
| **LED** | Indicators | Red / orange 2.0 V, yellow 2.1 V, green 2.2 V, blue / white 3.2 V at 20 mA; max current 30 mA |

These are **non-linear** parts: the current is not simply voltage ÷ resistance. RoboSim Studio uses
the same method as professional simulators (Newton–Raphson, with SPICE's fallbacks when a circuit is
hard), with the manufacturers' published diode models. The values match real parts closely.

**LEDs.** An LED **glows on the schematic** in its own colour, brighter as more current flows. The
Inspector shows its **Brightness**: the current compared with 20 mA, the usual current of a 5 mm LED
(100 % = 20 mA). Choose the **Colour** in the Inspector: different colours need different voltages,
so on the same circuit a blue LED gets less current than a red one.

**Choosing the resistor.** An LED always needs a resistor in series:
**R = (supply voltage − LED voltage) ÷ current**. For a red LED on 5 V at 20 mA:
(5 − 2.0) ÷ 0.02 = **150 Ω**. With 220 Ω it takes 13.99 mA, a safe and bright choice.

![With only 47 Ω the LED takes 55.2 mA: an amber outline, a white-hot glow and a warning](images/led-burnout.png)

**Burn-out warning.** Above its **Max current** (30 mA for an LED) a part gets the amber outline and
*"LED1 is beyond its rating: 55.2 mA of 30 mA."* The glow turns white-hot from 20 mA. A real LED
would get hot and soon burn out: use a bigger resistor. Diodes warn the same way above their max
current, and a Zener above its power rating.

**Good to know**

- A Zener **regulates in reverse**: wire its **cathode** to the + side through a resistor. Its
  current then shows as negative (it flows from cathode to anode). If the load takes too much
  current, the Zener stops regulating and the voltage falls: a plain divider again.
- Two LEDs of different colours **in parallel** do not share the current: the one with the lower
  voltage takes it all. Give each LED its own resistor.
- An LED or diode with nothing to drive it stays dark (0 %); one put the wrong way round blocks.
- A diode straight across a supply is not a crash: its own internal resistance limits the current,
  and you get the short-circuit and rating warnings instead.
- If a circuit with diodes ever cannot settle on an answer, the message names them:
  *"The circuit with D1 and LED1 did not settle on an answer."* Check the values and try again.

## 8.11 Running a circuit in time: capacitors and inductors

![An RC circuit paused 1.982 ms after it was switched on: C1 has charged to 4.311 V](images/transient-rc.png)

The live DC results (8.9) show where a circuit **settles**. With **capacitors** and **inductors**
things take time to get there: a capacitor charges, an inductor's current builds up. Press **▶ Run**
to watch it happen.

**What Run does**

- The circuit is **switched on at t = 0**, like a circuit on the bench when you connect the battery:
  every capacitor starts at its **Initial voltage** (0 V unless you change it), every inductor at its
  **Initial current** (0 A).
- Run picks a **time scale** for you: it looks ahead to see how long the circuit takes to settle and
  spreads that over about 5 seconds on your screen, never faster than real time. The status bar shows
  the **circuit time** and the scale, for example *t 1.982 ms (2 ms/s)*: 2 ms of circuit time pass in
  each second. A circuit without capacitors or inductors runs in real time (nothing changes).
- The **voltage tags**, the **Inspector** and the **LED glow** show the values at that moment. The
  Inspector's heading changes from *DC operating point · live* to *Simulation · t = 1.982 ms*.
- **⏸ Pause** freezes the circuit at its present time; **⏭ Step** moves it on by a little (the
  tooltip says how much circuit time); **■ Stop** goes back to the live DC results.
- **Change the circuit while it runs** — a value, a wire, a part — and it starts again from t = 0
  with your change (the Console says *Circuit changed: the simulation starts again from t = 0.*).
  Moving parts around without changing their connections does not restart it.
- A circuit with a problem (for example no ground) does not start: the Console says why, as in 8.9.

**Example: charging a capacitor (RC).** A 5 V supply, R1 = 1 kΩ, C1 = 1 µF from R1 to ground. The
**time constant** is τ = R × C = 1 ms. After one τ the capacitor is at **63.2 %** of the supply
(3.16 V), after five τ at 99.3 % — practically full. At the start all 5 V are across R1 and the current
is 5 mA; it falls as C1 charges. In the picture, after 1.982 ms: 5 × (1 − e^(−1.982)) = **4.311 V**,
exactly what the Inspector shows.

| Part | What you can set | Good to know |
|---|---|---|
| **Capacitor** | Capacitance, Initial voltage, Voltage rating (default 50 V) | Its voltage cannot jump. At DC it is open: no current flows once it is charged. Above its voltage rating you get the over-rating warning. |
| **Inductor** | Inductance, Series resistance (default 0.1 Ω), Initial current, Max current (default 1 A) | Its current cannot jump. Every real coil has some resistance in its winding, so at DC it is a small resistor — an inductor straight across a supply is a short circuit (a warning, as in 8.9). |

**How accurate is it?** RoboSim Studio uses the same method as professional circuit simulators
(SPICE's trapezoidal rule with an automatic time step: small steps where things change fast, big
ones where they are smooth). RC, RL and RLC circuits are checked against their textbook formulas on
every change: an RC charging curve stays within 0.6 mV of 5 V, and an LC circuit keeps swinging for
20 cycles without losing energy.

## 8.12 The multimeter and current flow

![A multimeter measuring a 1 kΩ resistor on Resistance (Ω), with no ground symbol](images/meter-ohms.png)

The **Multimeter** (in the parts list under **Instruments**) works like a real handheld meter. It has
two probes: the **red probe (+)** on the left of its symbol and the **black probe (COM)** on the
right. Wire them onto your circuit like any part. Its reading shows on the meter's **display**, a
panel next to the symbol, and updates live: with the DC results, and at every moment while
**▶ Run** plays the circuit (8.11). Choose what it measures with **Mode** in the Inspector; the letter
in the symbol changes with it (**V**, **A** or **Ω**) and stays upright when you turn the meter.

| Mode | How to connect it | What it shows |
|---|---|---|
| **Voltage (V)** | **Across** a part: red probe on one side, black on the other | V(red) − V(black). Negative when the red probe is on the lower voltage. |
| **Current (A)** | **In series**: break the circuit and put the meter into the gap | The current going in at the red probe and out at the black one. Negative when it flows the other way. |
| **Resistance (Ω)** | Across a part **with the power off** | The resistance between the probes. The meter drives a small test current through the part itself (1 V through 1 kΩ). |

**The display** shows 4 digits and picks its range for you (mV, V; µA, mA, A; Ω, kΩ, MΩ). **OL**
(overload, in amber) means the value is beyond the meter's range: above 1000 V, 10 A or 100 MΩ — on
Ω, OL also means the probes are not connected through anything (an open circuit).

**No ground needed for the meter.** Like a real handheld meter, the meter measures between its own
probes: a resistor wired to a meter on Ω works without a ground symbol. In a circuit without ground,
the black probe (COM) is taken as 0 V, so the voltage tags count from there. (A circuit without a
meter still needs a ground, as in 8.9.)

**Using it the wrong way.** The meter tells you, as a warning, when it is connected in a way that
would give a wrong reading or damage a real meter:

![A meter on Current (A) put across a supply: a short circuit that would blow its fuse](images/meter-fuse.png)

- **Current (A) across a voltage.** An ammeter has almost no resistance, so across a supply it is a
  short circuit: *"XMM1 is set to Current (A) but is connected across a voltage: 5 kA would flow and
  blow its fuse."* (the supply gets the usual short-circuit warning too). Measure current in series,
  or switch the meter to Voltage (V).
- **Resistance (Ω) with the power on.** *"XMM1 is measuring resistance in a circuit with power (V1), so
  its reading is wrong."* Disconnect or delete the supply first, or measure the part on its own.

**How close to a real meter?** A real meter changes the circuit a little: on V it draws a tiny
current, on A it adds a tiny resistance. RoboSim's meter is nearly ideal (**Input resistance** 1 GΩ,
**Shunt resistance** 1 mΩ), so readings match your calculations. Set the input resistance to 10 MΩ —
a typical real meter — to see the meter itself pull down the voltage of a high-resistance circuit.

![Run plays an RC charging: the meter follows C1 (4.105 V at t = 1.72 ms) and dots show the current flowing](images/meter-dots-run.png)

**Current flow.** Small dots move along the wires to show where current flows:

![Current flow in the light theme: 5 V across R1 = 1 kΩ, so 5 mA flows from V1's + through R1 and back through ground; the meter shows 5.000 V](images/current-flow-owner.png)


- They move in the direction of **conventional current**: out of the + of a supply, through the
  circuit, back into its −.
- **Faster dots mean more current.** The speed grows with the size of the current in steps of ten
  (1 µA, 10 µA … 1 A), so a few microamps and an amp are both visible and clearly different. Wires
  with almost no current (below 1 nA) have no dots.
- While **▶ Run** plays, the dots follow the circuit: in the RC example they are fast at the start and
  slow down as the capacitor fills up. **⏸ Pause** stops them.
- Turn them off with **View → Show current flow**. They are also off in **Low-end mode** (7.7) and
  when your computer is set to reduce motion.

## 8.13 The function generator and the oscilloscope

![The oscilloscope showing an RC circuit charging: from 0 V at the trigger (0 s) up to 5 V](images/scope-rc-owner.png)

The **Oscilloscope** shows voltages **over time**, the way a bench scope does. Find it in **Parts →
Instruments**. It has four inputs, **A**, **B**, **C** and **D**, and a **COM** pin (the reference,
like the meter's black probe: wire it to ground). Each input shows V(input) − V(COM). Leave the
inputs you do not need unconnected; that is not a warning. Like the meter, it needs no ground symbol:
COM is its 0 V.

When you place an oscilloscope, the **Oscilloscope** panel opens as a tab next to the Console (you
can also open it with **View → Oscilloscope** or **Alt + 6**). Press **▶ Run** to see the traces; without Run, the
screen shows each input's DC value as a flat line.

**The screen** has 10 divisions across and 8 up. Its controls:

| Control | What it does |
|---|---|
| **Time** (e.g. 1 ms/div) | Circuit time per division across. The labels under the screen count from the trigger point (0 s), one division from the left. |
| **A B C D** (e.g. 2 V/div) | Volts per division up for each input, in its colour. The centre line is 0 V (move a trace with *Position* in the Inspector). |
| **Trigger: source, ↗ Rising / ↘ Falling, level** | Where each sweep starts: when the chosen input passes the level in that direction (it must pass it by 1 % of a division, so noise does not trigger). |
| **Auto / Normal / Single** | *Auto* shows the trace even with no trigger (it free-runs). *Normal* waits for a trigger and keeps the last sweep. *Single* captures one sweep and holds it; **Arm** captures again. |

The scope settings are saved with the project and can be undone, like any property (they are also
in the Inspector). Changing them only redraws the screen: the simulation does not restart.

**Example: an RC circuit charging** (the picture above). A 5 V supply, R1 = 1 kΩ and C1 = 1 µF
(τ = 1 ms), input **A** on C1 and **COM** to ground, *Time* 1 ms/div, *A* 2 V/div, trigger A ↗ at
0 V. Press **Run**: the trace starts at **0 s**, rises fast, reaches 3.16 V after 1 ms and flattens at
5 V (2.5 divisions up). The switch-on at t = 0 is the only edge, so the scope keeps showing that sweep.

![A 1 kHz square wave through 1 kΩ into 100 nF: the capacitor charges and discharges with the textbook exponential edges](images/scope-square-owner.png)

The **Function generator** (in **Parts → Sources**) is a voltage source whose value changes in time.
Its symbol shows the waveform you choose, and its label shows the frequency.

| Setting | Meaning |
|---|---|
| **Waveform** | *Sine*, *Square*, *Triangle* or *PWM* |
| **Frequency** | Cycles per second (default 1 kHz) |
| **Amplitude (peak)** | Sine, square and triangle swing **offset ± amplitude**. PWM switches between the offset and offset + amplitude, like a logic signal. |
| **Offset** | Added to the whole wave (0 V by default) |
| **Duty cycle (PWM)** | How much of each period PWM is high (default 50 %) |

- Like a generator switched on at t = 0: a square or PWM wave starts low and rises right after t = 0.
- The simulator lands exactly on every edge of a square or PWM wave, so the edges are sharp and exact.
- Without Run, the live DC results use the wave's **average** (what a DC meter would show), for
  example 0 V for a sine, or 1.25 V for a 5 V PWM at 25 %.
- With a generator in the circuit, Run shows about five of its periods on your screen, so a 1 kHz
  wave runs at about 1 ms of circuit time per second.

**Example: a square wave into an RC.** Replace the supply above with a function generator set to
**Square** (1 kHz, 1 V), make C1 **100 nF** (τ = 0.1 ms), *Time* 200 µs/div, *A* 500 mV/div. The
capacitor charges towards +1 V along an exponential curve, then discharges towards −1 V, every
half period. With a **sine** the same circuit is a low-pass filter: the capacitor shows a smaller,
slightly later sine (0.85 V peak at 1 kHz). With C1 = 100 µF instead (τ = 0.1 s, a hundred times
the period) it filters almost everything away and the trace stays near 0 V.

## 8.14 Interactive parts: switches, buttons, pots and sensors

![Turning the pot while Run plays: the meter follows (80.8 % → 4.040 V) and the time keeps counting](images/interactive-pot-owner.png)

Some parts have a **control on the canvas**, right under the part, so you can use them like on a
bench: flip a switch, press a button, turn a pot, shine light on a sensor or warm it. The controls
work **with or without Run**:

- **Without Run**, the live DC results (section 8.9) update at once.
- **While Run plays**, the running circuit takes the new value **and goes on from where it is**: the
  time keeps counting and a charged capacitor stays charged. (Changing anything else while Run
  plays — a resistance, a wire, a part — still starts the circuit again from t = 0.)

| Part | Control | How to use it |
|---|---|---|
| **Switch (SPST)** | **ON / OFF** toggle | Click it. The symbol is drawn open or closed. |
| **Push button (NO)** | **PRESS** pad | Press and **hold** the mouse on it: **PRESSED**, the contact is made. Let go and it opens again. |
| **Push button (NC)** | **PRESS** pad | The same, but the contact is closed at rest and **breaks** while you hold it. |
| **Potentiometer** | Slider, 0–100 % | The wiper position, measured from pin 1 (End 1). |
| **LDR (light sensor)** | Slider, 0 lx … 100 klx | The light on the sensor. The slider is logarithmic: 1, 10, 100, 1000 lx … are evenly spaced. |
| **NTC thermistor** | Slider, −40 … 125 °C | The sensor's temperature. |

**Moving a control out of the way**

A control can sit over a wire or a voltage tag. Drag it by the **grip** (the six dots at its left
end) to anywhere near the part; it stays there, is saved with the project and follows the part when
you move it. **Ctrl+Z** undoes the move, and **double-clicking the grip** puts the control back under
its part.

**Using a slider**

- **Drag** the knob, or click anywhere on its track to jump there. Pressing on the knob itself never moves it: it only follows when you drag.
- **Mouse wheel** over the slider: 1 % per notch (**Shift** for finer steps). The canvas does not zoom
  while the pointer is on a slider.
- **Keyboard:** click the **value** on the slider (for example "50 %") to select it without moving it,
  then **← / →** move 1 % (**Shift** 0.1 %), **Page Up / Page Down** 10 %, **Home / End** go to the ends.
- The value is also in the Inspector (*Wiper position*, *Light*, *Temperature*): typing it there
  moves the slider too.

**Good to know**

- Clicking or dragging a control never selects or moves the part.
- **Undo** (Ctrl + Z) undoes a whole drag, or a quick burst of wheel notches or key presses, in one
  step: "Undo Set wiper position of RV1", "Undo Toggle SW1".
- Switch, pot, light and temperature are saved with the project. A push button is only pressed while
  you hold it: holding it is not saved and is not an undo step, and it has no *Pressed* setting in
  the Inspector. Space or Enter also hold it down when its pad is selected.
- The controls hide while you draw wires or place parts, while you pan, and when you zoom out too far
  to use them.

![Holding the push button: PRESSED, the LED lights (9.525 mA through 330 Ω)](images/interactive-button-owner.png)

**Contact bounce.** Real metal contacts spring apart a few times before they rest. A push button's
**Contact bounce** in the Inspector (0 to 50 ms, normally 0 = a perfect contact) sets how long that
takes: while Run plays, the contact then opens and closes three more times within this time, on
pressing and on letting go. A lamp does not show it, but a program that counts presses does (9.11).

**The light sensor (LDR).** A cadmium-sulphide cell: its resistance falls as light rises,
R = R₁₀ · (E / 10 lx)^−γ, and it never goes above the *dark resistance*. The defaults are a typical
5 mm cell: **10 kΩ at 10 lx**, γ = 0.7, **1 MΩ** in the dark. About 1 lx is moonlight, 10 lx a dim
room, 500 lx an office and 100 klx sunlight. The Inspector shows its present **Resistance**.

**Example: a dark detector.** 5 V → R1 10 kΩ → LDR → ground; the voltage between R1 and the LDR rises
in the dark: 0 lx → **4.95 V**, 10 lx → **2.5 V**, 100 lx → **832 mV**, 500 lx → **304 mV**,
100 klx → **7.91 mV**. A microcontroller pin (Phase 2) reads exactly this voltage.

![The LDR at 500 lx: 646.7 Ω, 304 mV across it](images/interactive-ldr-owner.png)

**The temperature sensor (NTC thermistor).** Its resistance falls as it warms, by the β model
R = R₂₅ · exp(β · (1/T − 1/298.15 K)) with T in kelvin. The defaults are the common **10 kΩ at
25 °C, β = 3950 K** part. Its own current does not warm it in the simulator (no self-heating).

**Example: a thermometer divider.** 5 V → R1 10 kΩ → NTC → ground: 25 °C → **2.5 V**, 50 °C →
**1.32 V** (3.588 kΩ), 0 °C → 3.85 V.

![The thermistor at 50 °C while Run plays: 3.588 kΩ and 1.32 V](images/interactive-ntc-owner.png)

## 8.15 Transistors and op-amps

![An NPN transistor switching an LED: 9.257 mA collector current, V_CE 92.63 mV (saturated)](images/transistor-switch-owner.png)

The parts library has two groups for these parts: **Semiconductors** (transistors and MOSFETs) and
**Integrated circuits** (op-amps). Type a part number in the search box ("2n3904", "lm358") to find
one quickly.

| Part | Pins | What it does |
|---|---|---|
| **NPN transistor (2N3904)** | C (collector, top), B (base, left), E (emitter, bottom, arrow) | A small current into the base lets a current about β times larger flow from collector to emitter. |
| **PNP transistor (2N3906)** | C, B, E (arrow points in) | The same with all currents and voltages reversed: the base is pulled **below** the emitter to turn it on. |
| **N-channel MOSFET (2N7000)** | D (drain), G (gate), S (source) | A voltage between gate and source (above about 2.1 V) opens a channel from drain to source. The gate takes no current. |
| **P-channel MOSFET (BS250)** | D, G, S | On when the gate is about 2.2 V or more **below** the source. |
| **Op-amp (ideal)** | − (top-left), + (bottom-left), output (right tip) | Output = 1 000 000 × (V₊ − V₋). Needs no supply and has no limits: for learning the op-amp rules. |
| **Op-amp (LM358-type)** | −, +, output, **V+** (top), **V−** (bottom) | A real single-supply op-amp. It must be powered: connect V+ to the supply and V− to ground. |

**What the Inspector shows** (select the part; values update live, also while Run plays)

| Part | Values |
|---|---|
| Transistor | Collector current, base current, V_BE, V_CE, power, and **I_C / I_B** (the gain it really has now) |
| MOSFET | Drain current, V_GS, V_DS, power |
| Op-amp | Output voltage, **V₊ − V₋**, output current, and (LM358) the supply V+ − V− |

**Using a transistor as a switch.** Put a resistor in series with the base (or gate) — never connect
the base straight to a supply. With enough base current the transistor is **saturated**: V_CE falls
to about 0.1 V and the load gets almost the full supply. *I_C / I_B* is then much smaller than hFE,
which is normal for a switch.

*Example (the picture above):* 5 V → LED → 330 Ω → collector; 5 V → 10 kΩ → base; emitter to
ground. The LED gets **9.257 mA**, the base **427.5 µA**, V_BE **724.9 mV**, V_CE **92.63 mV**,
I_C / I_B **21.65**. Set hFE to **10** and the transistor can no longer saturate: 4.36 mA, V_CE 1.796 V,
the LED dims. Open the base switch and only **943 nA** of leakage flows.

**hFE (current gain β).** Real transistors of the same type differ a lot (a 2N3904 is anything from
about 100 to 300). Change it in the Inspector to see whether your circuit still works with a weak or a
strong transistor. A good switch works with any of them.

![The LM358-type op-amp as an amplifier with a gain of 11: 0.5 V in, 5.499 V out](images/opamp-amplifier-owner.png)

**Op-amp amplifiers.** With feedback from the output to the − input, the op-amp makes V₋ equal to
V₊ — the Inspector shows **V₊ − V₋** of only a few µV. Two classic circuits:

- **Non-inverting:** input on +, RF from output to −, RG from − to ground: gain = 1 + RF / RG.
- **Inverting:** + to ground, input through R_IN into −, RF from output to −: gain = −RF / R_IN.

*Example (the picture above):* V1 12 V on V+, V− to ground, V2 0.5 V into +, RF 100 kΩ, RG 10 kΩ:
gain 11, output **5.499 V** (V₊ − V₋ **55.02 µV**). Set V2 to **1 V** and the output stops at
**10.5 V**, not 11 V: an LM358 output only gets to about **1.5 V below V+** (and down to about
0.02 V above V−). V₊ − V₋ then jumps to **45.85 mV** — the sign that the output is at its limit.

**Good to know about the LM358-type**

- **Supply:** without V+ connected it cannot work (a warning tells you the pin is open). It draws
  about 1.2 mA from a 12 V supply.
- **Speed:** its gain–bandwidth is **1 MHz**, so a gain of 11 still works up to about 91 kHz. A large
  jump at the output is limited to **0.3 V per µs** (its slew rate): 0 → 5.5 V takes about 18 µs.
- **As a comparator** (no feedback): the output goes to whichever limit the inputs point at, and
  comes back from it at once when they change.

![The LM358-type op-amp as a comparator in Run: a 1 kHz sine (yellow, 0.5–4.5 V) on + against 2.5 V on −; the output (cyan) switches between about 0 V and 10.5 V with 35 µs edges](images/opamp-comparator-owner.png)

  To try it: a function generator (Sine, 1 kHz, Amplitude 2 V, Offset 2.5 V) on **+**, a 2.5 V
  source on **−**, 12 V on **V+**, **V−** to ground, and an oscilloscope with A on the input and B
  on the output (200 µs/div, trigger A rising at 2.5 V). Press **▶ Run**: the output is high
  while the sine is above 2.5 V and low while it is below, half the time each.
- **Output current:** more than **40 mA** (its short-circuit limit; *Max output current* in the
  Inspector) gives a warning — use a transistor for bigger loads.

**Warnings.** Every transistor and MOSFET warns when its current or power goes above its rating
(for example 5 V through 100 Ω into the base with 10 Ω on the collector: "Q1 is beyond its rating: 492 mA of 200 mA"). When a circuit with transistors cannot
settle on an answer, the message suggests checking the resistor at each base or gate; with op-amps,
the supply pins and the feedback wiring.

## 8.16 Output devices: motor, buzzer, relay and displays

![A DC motor at 6 V with 50 % shaft load: 4392 rpm and 802.1 mA](images/motor-load-owner.png)

These parts are in the **Outputs & displays** group (the relay is under **Switches & relays**).

| Part | Pins | What it does |
|---|---|---|
| **DC motor** | + (top), − (bottom) | Turns electrical power into rotation. More voltage, more speed; reversed, it turns the other way. |
| **Buzzer (active)** | + (left, marked), − (right) | Beeps when it gets enough DC voltage (it has its own oscillator). It only works the right way round. |
| **Buzzer (passive)** | + (left, marked), − (right) | No oscillator: it sounds at the frequency of the voltage you give it (`tone()`). A steady DC voltage only clicks. |
| **Relay (SPDT)** | A1, A2 (coil, left); COM, NC, NO (contact, right) | Current in the coil flips the contact from NC to NO. |
| **7-segment display** | a–g, dp (segments), COM | Eight LEDs shaped as a digit. The pin names are printed inside the part. |
| **RGB LED** | R, G, B, COM | A red, a green and a blue LED in one: mix them to make colours. |

**DC motor.** You set it up from datasheet values: rated voltage, no-load speed and current, stall
current, winding inductance and mechanical time constant (the defaults are a small 6 V hobby motor:
9000 rpm, 70 mA without load, 1.5 A when stalled). On the canvas a dashed ring turns while the shaft
turns (faster for a faster shaft; it stays still in Low-end mode), and the speed is shown under the
motor in **rpm**.

- **Shaft load** (the slider under the motor, also in the Inspector): how hard the shaft is braked,
  in % of the stall torque. The motor slows down and draws more current. At 100 % it stalls.
- The Inspector shows speed, current, voltage, **back-EMF** (the voltage the turning motor makes
  itself), torque, load torque and power.
- In **Run** the motor starts from rest and speeds up over a few hundredths of a second.

*Example (the picture above):* 6 V across the motor: **9000 rpm, 70 mA**, back-EMF 5.72 V. At 3 V:
**4392 rpm**; at 12 V: 18220 rpm; at −6 V: −9000 rpm. Back at 6 V with the shaft load at **50 %**:
4392 rpm and **802.1 mA**; at **100 %**: 0 rpm and **1.5 A** (stalled).

![PWM speed control: XFG1 (PWM, 500 Hz, 80 %) switches M1 through 2N7000 Q1, with flyback diode D1; at 30 % shaft load M1 turns at 3588 rpm](images/pwm-motor-owner.png)

*Example: PWM speed control (the picture above).* V1 6 V on the top rail; M1 **+** to the rail,
M1 **−** to the drain of an N-MOSFET Q1 (2N7000); flyback diode D1 (1N4007) across the motor,
**bar (cathode) to the 6 V rail**, anode to the drain; a function generator XFG1 (**PWM**, 500 Hz,
amplitude 5 V, offset 0 V) from gate to ground; Q1's source, V1 − and XFG1 − to ground. Press
**▶ Run** and change **Duty cycle** on XFG1 in the Inspector (the slider under the motor is its
shaft load, not the duty cycle). Run shows the motor getting up to speed (about 20 ms of circuit
time per second).

| Shaft load (duty 80 %, default motor) | 0 % | 20 % | 30 % | 40 % | 50 % | 60 % and more |
|---|---|---|---|---|---|---|
| Speed (settled) | 8664 rpm | 5368 rpm | 3677 rpm | 1936 rpm | about 110 rpm | 0 rpm (stalled) |

Above about 30 % load the 2N7000 is the limit: a small transistor (200 mA rated) with 5 V on its
gate passes at most about 0.9 A, so it drops up to 3 V itself, the motor gets too little voltage
to turn, and Q1 warns that it is beyond its rating (about 2 W of 400 mW), as a real one would before
burning out. For this motor use a logic-level power MOSFET; with the 2N7000, use a small motor (for
example no-load current `10m`, stall current `150m`).

If the flyback diode is wired the wrong way round, it short-circuits the supply every time Q1 turns
on, and the motor does not turn.

![A switch drives relay K1 (with flyback diode D1); the relay's NO contact switches 5 V to buzzer BZ1](images/relay-buzzer-owner.png)

**Buzzer (active).** It draws its rated current (30 mA at 5 V) and sounds from 3 V. Sound waves
appear beside it, more of them when it is louder; the Inspector shows its **loudness** (100 % at the
rated voltage). Connected the wrong way round it stays silent. Above 7 V you get a warning. While
**Run** plays, you also hear its tone (2.3 kHz; change it with *Tone*). Turn this off with
**View ▸ Play buzzer sound**.

**Relay (SPDT).** The coil (70 Ω, 5 V by default) pulls the contact over when it gets **75 %** of its
rated voltage, and lets go again below **10 %**. On the canvas the contact is drawn where it really
is. In Run it takes **10 ms** to switch on and **5 ms** to switch off, like a real relay.
- Always put a **diode across the coil** (cathode to the + side, as D1 in the picture). Without it,
  switching the coil off makes a high voltage spike (you can see it with the oscilloscope).
- The Inspector shows whether it is energised, the coil voltage and current, and the contact current
  (warning above 10 A).

*Example (the picture above):* switch SW1 on: the coil gets 5 V and **71.43 mA**, the contact moves to
NO, and the buzzer gets **4.997 V, 29.98 mA** (loudness 99.94 %; the contact itself takes 3 mV).
Press **▶ Run** and switch SW1 on and off: the buzzer beeps while the relay is pulled in.

![A 7-segment display showing 7: segments a, b and c through 220 Ω each, 69.97 % and 13.99 mA per segment](images/seven-segment-owner.png)

**7-segment display.** Each segment is an LED and needs its **own resistor** (220 Ω from 5 V gives
about 14 mA). Lit segments are drawn in the display's colour.

*Example (the picture above):* 5 V through three 220 Ω resistors into a, b and c, COM to ground:
the digit **7**; each segment **69.97 %**, **13.99 mA**; the common pin carries **41.98 mA**. With
100 Ω: 28.92 mA per segment (144.6 %), still under the 30 mA limit.
- **Common pin:** *Common cathode* (the default): COM goes to ground and a segment lights when its
  pin is driven high. *Common anode*: COM goes to + and a segment lights when its pin is pulled low.
- Segments you do not use can stay unconnected. The digits use these segments: 0 = a b c d e f,
  1 = b c, 2 = a b d e g, 3 = a b c d g, 4 = b c f g, 5 = a c d f g, 6 = a c d e f g, 7 = a b c,
  8 = all seven, 9 = a b c d f g.
- The Inspector shows every segment's brightness and the highest segment current; more than
  **30 mA** in a segment gives a warning.

![An RGB LED with 220 Ω on each colour: red 69.97 %, green and blue 44.39 %, a pinkish-white glow](images/rgb-led-owner.png)

**RGB LED.** Three LEDs with a common pin (common cathode by default). Red needs about **2.0 V**,
green and blue about **3.2 V**, so with the same resistor red gets more current. The LED glows in
the mix of the three colours: red + green = yellow, red + blue = magenta, all three = white. The
Inspector shows each colour's brightness.

*Example (the picture above):* 5 V and 220 Ω to each of R, G and B, COM to ground: red **69.97 %**
(13.99 mA), green and blue **44.39 %** (8.878 mA each), common pin **31.75 mA**. Remove the blue wire
and the glow turns yellow-orange; remove the green one instead and it turns magenta. Set *Common pin*
to *Common anode* and the symbol turns round: wired this way it stays dark.

## 8.17 Power parts: battery, voltage regulators and fuse

![A 9 V battery feeds a 7805 (5 V) and an AMS1117 (3.3 V) with a 66 Ω load; U1 is selected: 8.898 V in, 4.999 V out, 54.99 mA, heat 258.9 mW](images/power-rail-owner.png)

**Battery** is in the **Sources** group; the **regulators** and the **fuse** are in **Power & ground**.

| Part | Pins | What it does |
|---|---|---|
| **Battery** | + (top), − (bottom) | A real battery: its voltage drops a little as it delivers current. |
| **Voltage regulator 7805 (5 V)** | IN (left), GND (bottom), OUT (right) | Makes a steady 5 V from 7–35 V. |
| **Voltage regulator AMS1117-3.3** | IN, GND, OUT | Makes a steady 3.3 V (for an ESP32) from 4.5–15 V. |
| **Fuse** | 1, 2 | Melts and opens the circuit when too much current flows for too long. |

**Battery.** Set its **voltage (no load)**, **internal resistance**, **capacity** (mAh) and
**max current** in the Inspector. The default is a 9 V block: 1.7 Ω inside, 550 mAh, 1 A. The more
current it delivers, the lower its terminal voltage (current × internal resistance is lost inside
it as heat). The Inspector shows terminal voltage, current delivered, power delivered, the power
lost inside, and the **time to empty** at the present current. More than its max current (a short
circuit, for example) gives a warning.

**Voltage regulators.** A linear regulator keeps its output steady whatever the load and the input
voltage, as long as its input is high enough: the **7805** needs about **2 V** more on IN than its
output (it needs at least 7 V), the **AMS1117** (a low-dropout regulator) about **1.1 V** (at least
4.4 V). It uses about 5 mA itself (the **ground current**), and everything it drops becomes heat:
(IN − OUT) × output current.
- The Inspector shows input voltage, output voltage, output current, ground current, IN − OUT and
  **heat**.
- Warnings: input too low (it **cannot hold** its output, "U1 cannot hold 5 V: IN is 5.9 V, it
  needs at least 7 V."), more current than it is rated for (7805: 1.5 A; AMS1117: 0.8 A), too much
  heat for a part without a heat sink (7805: 2 W; AMS1117: 1.1 W), and too high an input (7805: 35 V;
  AMS1117: 15 V). On a short circuit the output current stops at its limit (7805: 2.2 A).

*Example: a 3.3 V rail (the picture above).* Battery BT1 (9 V) + to IN of U1 (7805); OUT of U1 to IN
of U2 (AMS1117-3.3); OUT of U2 through R1 (66 Ω) to ground; BT1 −, both GND pins and R1 to ground.
The tags show **8.9 V · 5 V · 3.3 V**.

| Part | Values |
|---|---|
| BT1 | terminal 8.898 V, 59.99 mA, 533.8 mW, 6.118 mW lost inside, 9.168 h to empty |
| U1 (7805) | in 8.898 V, out 4.999 V, 54.99 mA, ground 5 mA, IN − OUT 3.899 V, heat 258.9 mW |
| U2 (AMS1117) | in 4.999 V, out 3.299 V, 49.99 mA, ground 5 mA, IN − OUT 1.7 V, heat 110 mW |

![BT1 set to 6 V: U1 gives only 4.184 V and U2 3.224 V; two warnings say they cannot hold their outputs](images/power-dropout-owner.png)

Set BT1's voltage to **6 V** (the picture above): U1 can give only **4.184 V** and U2 **3.224 V**, and
the badge shows **DC · 2 warnings** ("U1 cannot hold 5 V…", "U2 cannot hold 3.3 V: IN is 4.18 V, it
needs at least 4.4 V."). Back at 9 V: "Circuit solved: all problems fixed."

![The 3.3 V rail with fuse F1 (1 A, fast) after the battery and a switch SW1 that can short the 5 V rail through R2 (1 Ω); F1 carries 59.99 mA](images/fuse-owner.png)

**Fuse.** Set its **rated current** (1 A by default) and its **speed**: **Fast (F)** or
**Slow-blow (T)** (a slow-blow fuse takes about six times longer to melt, so it lets short surges
such as a motor starting through). It carries up to 1.5 × its rating for good; above that it heats
up and melts, sooner the higher the current. A 1 A fast fuse blows in about **5 ms at 10 A** and
about **0.2 s at 2 A**.
- The Inspector shows current, voltage across (a 1 A fuse is 0.1 Ω), power, **load** (in % of its
  rating), **heat** (100 % melts) and **blown** (1 = yes).
- **DC:** more current than its rating gives a warning; more than 1.5 × its rating says it **would
  blow** ("F1 would blow: 2.2 A flows, its rating is 1 A.").
- **Run:** it really blows. It is drawn **broken**, the circuit after it goes dead, and the Console
  says "F1 blew at about t = … s: too much current for too long." It stays open until you press
  **■ Stop** (removing the fault does not mend it, as with a real fuse).
- A blown fuse means something draws too much current: find the fault (a short circuit, too small a
  load) before fitting a bigger fuse.

![In Run, closing SW1 shorts the 5 V rail: F1 has blown and is drawn broken; the rails after it show 0 V](images/fuse-blown-owner.png)

*Example: a fused rail (the pictures above).* The 3.3 V rail with fuse F1 (1 A, fast) between BT1 +
and U1 IN, and switch SW1 with R2 (1 Ω) from the 5 V rail to ground. With SW1 off, F1 carries
**59.99 mA** (load 5.999 %). Turn SW1 on without running: **DC · 5 warnings**, F1 would blow at
2.2 A (the 7805's current limit). Press **▶ Run** and turn SW1 on: about 0.14 s later F1 blows and
the tags after it show **0 V** (picture above). Turn SW1 off: the rails stay at 0 V. Press
**■ Stop**: the fuse is whole again and the tags show 8.9 V · 5 V · 3.3 V.

## 8.18 The breadboard view

The **Breadboard** panel shows the same project on a solderless breadboard, the way you would build
it on your desk. It is a tab beside **Canvas** (if you do not see it: **View ▸ Breadboard**, or
**Alt + 7**). Drag the tab to the side of the window to see the schematic and the breadboard at the
same time.

The board is a **half-size breadboard with 400 holes** at the real 2.54 mm (0.1 in) spacing:

- **Columns 1–30**, each with two strips of five connected holes: **a–e** above the middle channel
  and **f–j** below it. A chip with two rows of pins sits across the channel.
- **Four power rails**, two at the top and two at the bottom, marked **+** (red line) and **−**
  (blue line). All holes of one rail are connected.

Whatever is joined on the breadboard is joined in the circuit, so a circuit built only on the
breadboard simulates and gives the same values as when it is drawn in the schematic.

![The LED circuit on the breadboard: the pointer is on the top − rail (tag "top- 3"), so the whole rail and column 4, joined to it by the black jumper, are lit; LED1 shows 2.013 V and 21.06 mA](images/breadboard-strip-owner.png)

**Putting parts on the board**

1. Click an empty spot of the breadboard (new parts then go onto the breadboard).
2. In **Parts**, click a part (or drag it onto the board). A faded copy follows the mouse and jumps
   from hole to hole; its middle follows the pointer.
3. Press **R** to turn it a quarter turn while it follows the mouse; click to place it. **Esc**
   cancels.

A part placed on the breadboard is also added to the schematic, to the right of the drawing. Parts
that are only in the schematic are listed at the bottom left under **Not on the breadboard**: click
one, then click where it should go.

**Moving, turning and deleting**

| Action | How |
|---|---|
| Select | Click a part or a jumper (Shift + click adds to the selection) |
| Move | Drag a part; it snaps from hole to hole |
| Turn | **R** turns the selected parts a quarter turn about their middle |
| Delete | **Delete** removes the selected jumpers, and the selected parts from the whole project (the schematic too) |
| Take off the board | **Shift + Delete** takes the selected parts off the breadboard only: they stay in the schematic, with their wires, and go back to **Not on the breadboard** |
| Undo / Redo | **Ctrl + Z** / **Ctrl + Y** |
| Zoom | Mouse wheel, or the **− / + / ⛶** buttons at the bottom right |
| Pan | Drag the empty space around the board, or drag with the middle mouse button |

Each lead shows a ring: **green** means it is in a hole, **orange** means it is in no hole (so it
is not connected), **red** means two leads share one hole.

![R2 (1 kΩ) turned upright: both leads are in column 12 (f12 and j12), the same strip, so the Console warns that a breadboard strip joins its two pins](images/breadboard-turn-owner.png)

**Jumper wires**

- Pick a colour in **Jumper** at the top right (red, black, blue, green, yellow, orange, white,
  purple). The colour is only for you, as on a real kit; red for + and black for − are the usual
  choice.
- **Drag from a free hole to another hole** to draw a jumper. While you drag, the header says
  *release on a hole to place the jumper*.
- Click a jumper to select it; a colour swatch then recolours it, **Delete** removes it. To move a
  jumper, delete it and draw it again.

![A black jumper drawn from a4 to the top − rail completes the circuit: LED1 glows and shows 2.013 V, 21.06 mA, brightness 105.3 %; the Console says "Circuit solved: all problems fixed."](images/breadboard-jumper-owner.png)

**Reading the circuit on the board**

- **Hover over a hole**: a tag shows its name (for example **c3** or **top+ 5**) and the DC voltage
  of that strip, for example **e3 · 2.013 V**. Every hole joined to it — its strip, and other strips
  joined by jumpers — lights up.
- **Lit LEDs glow** on the board by their brightness (not in Low-end mode).
- Click a part to see its values in the **Inspector**, as in the schematic.

*Example: the breadboard LED (the pictures above).* A 9 V battery on the top rails; R1 (330 Ω)
from the + rail down to c3; a red LED from d3 to d4; a black jumper from a4 to the − rail; ground on
the − rail. LED1 shows **2.013 V · 21.06 mA**, R1 **6.951 V**, the battery **8.964 V**. Drag the LED
one hole to the right: its leads leave R1's column and it goes dark (**0 A**); **Ctrl + Z** puts it
back.

## 8.19 Keeping the schematic and the breadboard in step

The schematic and the breadboard are **two views of one circuit**. A part exists once: rename it,
change a value or delete it in one view and the other view shows the change at once; selecting a
part selects it in both. What each view has of its own is **where the parts sit** and **the
connections drawn there** (wires and labels in the schematic; strips and jumpers on the board).
The simulation joins both, so whatever is connected in either view is connected in the circuit.

When the two views do not connect the same pins, RoboSim draws **ratsnest lines**: thin dashed
straight lines between pins that one view connects and the other does not (yet). As few and as
short as possible: for a net spread over three strips you see two lines, never all three pairs.

| Line | Where | Means | Click it to |
|---|---|---|---|
| **Amber** dashed | Breadboard | The schematic connects these pins, the board not yet | add a **jumper** between free holes of the two strips (in the jumper colour picked at the top right) |
| **Amber** dashed | Schematic | The board connects these pins, the schematic not yet | draw the **wire** from pin to pin (one corner) |
| **Red** dotted (thicker) | Both | A **conflict**: the board joins two nets that the schematic wires to other things — usually a lead in the wrong row | read the message: it names both nets. Move the lead on the board, or draw the wire in the schematic if the board is right |

Hover a line: it gets thicker, the pointer becomes a hand and a label says what it is and what a click does (for example *To build: GND1.1 – LED1.k — click to add the jumper*). Every fix is one step for
**Ctrl + Z**. Only parts that are **on the breadboard** take part: a part that is only in the
schematic has no lines yet. Parts that are wired in the schematic but not on the board are listed
**first** under **Not on the breadboard**, marked with an amber dot — they are the next ones to
place.

**What the views tell you**

- Breadboard, below the title: **Matches the schematic** (green) only when both views connect the
  same pins. Otherwise: **N to build — click a dashed line to add its jumper** (amber), **N not in
  the schematic yet — draw them on the Canvas** (grey) and **N conflicts with the schematic** (red).
- Schematic title: **· N only on the breadboard** (and the number of conflicts) and **· N still to
  build on the breadboard**.

![The LED circuit built on the breadboard but not yet drawn: the schematic shows four amber dashed lines (BT1 + to R1, R1 to LED1, and the ground net) and "4 only on the breadboard"; LED1 already glows](images/sync-schematic-lines-owner.png)

*Example 1 — from the breadboard to the schematic.* Build the LED circuit of 8.18 on the board only.
The schematic shows **4 only on the breadboard** and four dashed lines. Click each one: the
Console says, for example, *"Wire drawn: BT1.+ – R1.1, as on the breadboard."* After the fourth,
the schematic is complete and the breadboard shows **Matches the schematic**. LED1 still shows
**2.013 V · 21.06 mA** — it is the same circuit.

![The same circuit wired in the schematic, but the jumper from the LED's cathode to the − rail is missing on the board: "1 to build — click a dashed line to add its jumper" and one amber dashed line from d4 to the − rail](images/sync-breadboard-to-build-owner.png)

*Example 2 — from the schematic to the breadboard.* With the schematic wired and the board missing
the ground jumper, the breadboard shows **1 to build** and one dashed line from LED1's cathode to
the − rail. Pick **black**, click the line: a jumper goes from **a4** to the − rail, the Console
says *"Jumper added: GND1.1 – LED1.k (GND)."* and the board shows **Matches the schematic**.

![After the click: a black jumper from a4 to the − rail, "Matches the schematic", and hole a4 reads 0 V](images/sync-breadboard-matches-owner.png)

*Example 3 — a conflict.* With the board matching the schematic, drag LED1 one hole to the right:
its anode lands in column 4, which the black jumper ties to ground. The board shows **2 to build ·
1 conflict with the schematic**, LED1 goes dark (**0 A**) and a red dotted line joins GND1 to
LED1's anode. Its label and its message name both nets: *GND* and *N_LED1_a*. Drag the LED back
(or **Ctrl + Z**) and the board matches again.

![A conflict: LED1 moved one hole right, its anode is now in the grounded column; the red dotted line from GND1 to LED1's anode and its label "Conflict: the board joins GND and N_LED1_a (GND1.1 – LED1.a) — click for details"; LED1 shows 0 V, 0 A](images/sync-conflict-owner.png)

When a fix cannot be made, a message says why and what to do: a lead that is in no hole (*"…is not
in a hole: move it onto the board first"*), a strip with no free hole left, or a schematic pin that
another wire passes over (a new wire ending there would join that wire's net too, so move the part
or the wire first).

**Seeing a whole net in both views**

Select one **wire** or **net label** in the schematic, or one **jumper** on the breadboard: its
whole net lights up in **both** views — the wires and pins in the schematic, the pins and strips on
the board — and both titles show its name, for example **· net GND**.

## 8.20 Pin names, wire colours and datasheets

### Pin names on hover
Point at the end of any pin, in the schematic or on the breadboard, and a label names it:

`LED1 · k · Cathode · net N_LED1_k · 3.147 V`

That is the part, the pin, the pin's name, its **net**, and the net's **DC voltage**. The voltage
appears once the circuit is solved and the DC results are switched on. On the breadboard the hole
comes first (`e6 · LED1 · k · …`); an empty hole shows only its name (`e14`). Resistor pins have no
name, so the label shows just `R1 · 1 · net …`. When a dashed sync line ends on the pin, the pin's
label wins.

![Pointing at LED1's cathode in the schematic: the label "LED1 · k · Cathode · net N_LED1_k · 3.147 V"](images/pin-tooltip-schematic-owner.png)

![On the breadboard: pointing at LED1's leg in e6 shows "e6 · LED1 · k · Cathode · net N_LED1_k · 3.147 V"](images/pin-tooltip-breadboard-owner.png)

### Wire colours
Colour helps a reader follow a circuit (for example red for the supply, blue for a signal). It never
changes what is connected.

1. Select one wire, or hold **Shift** and click several.
2. In the Inspector, **Colour** row: click a dot (red, orange, yellow, green, blue, purple), or
   **Auto** for the theme's usual wire colour.
3. **Ctrl + Z** undoes it. The colour is saved with the project. When a wire is split (another wire
   ends on it), both halves keep its colour.

Every colour has a light-theme and a dark-theme shade that stays easy to see on its canvas.

![The base wire coloured blue and the collector wire red; the Inspector's Colour row with Auto and six dots, blue selected](images/wire-colour-owner.png)

### Datasheets
Select a real, numbered part and the Inspector shows a **Datasheet** row, for example
**onsemi PDF ↗** for the 2N3904. Click it to open the manufacturer's PDF in a new browser tab; the
Studio stays open. Parts with a datasheet: 1N4007, 1N4148, Zener diode (1N47xx series), 2N3904,
2N3906, 2N7000, BS250, LM358 and 7805. Generic parts (resistor, LED, capacitor, sources,
instruments…) have none, because no single datasheet describes them.

![Q1 selected: the Inspector's Datasheet row "onsemi PDF ↗" below Type](images/datasheet-link-owner.png)

### Breadboard zoom
The breadboard's zoom bar works like the Canvas's (8.1):

| Control | Key | What it does |
|---|---|---|
| **−** / **+** | **−** / **+** | One zoom step out / in |
| The **%** box | — | Click it, type a zoom (10 %–3 200 %) and press **Enter**. **Esc** cancels |
| **Zoom to fit** (⛶) | **F** or **Home** | Fits the whole board in the panel |

Hover a button to see its name and key. The keys work while the board has the keyboard (click an
empty spot on it first).

At 400 % the parts show their shading: the resistor is wider at its ends than in the middle, with a
soft light along the top, and the LED is a dome with a highlight. In Low-end mode the bodies are
drawn flat, which keeps the board light on slower computers.

![The breadboard at 400 %: R1 with its colour bands and wider ends, LED1 lit, the zoom bar showing 400 %](images/breadboard-shading-owner.png)

## 8.21 SPICE export, DC sweep and Bode plot

RoboSim Studio solves circuits with its own engine. On every change, our engine is checked against
**ngspice**, the free reference SPICE simulator: the same circuits give the same voltages to within
a few microvolts, and the same gain and phase to within 0.00001 dB.

### Export SPICE netlist
**File ▸ Export SPICE netlist** (or **Ctrl + K**, type *spice*) downloads the circuit as a standard
SPICE netlist, `<project-name>.cir`. It opens unchanged in ngspice, LTspice or any SPICE 3 tool.

- Every part with an exact SPICE equivalent is written with its real values and models (resistors,
  capacitors, inductors, sources, battery, switches, sensors, diodes, Zener, LEDs, transistors,
  MOSFETs, ideal op-amp, function generator).
- Parts that are behavioural models in the Studio (LM358, voltage regulators, fuse, relay, motor,
  buzzer, displays, instruments) have no SPICE equivalent. They are left out and named in a comment,
  and the status bar says so: *Exported power-rail.cir. Left out (no SPICE equivalent): U1, U2.*

![The exported transistor switch opened in Notepad: V1, RB, R1, Q1, LED1 and their .model lines](images/spice-export-owner.png)

### The Analysis panel
Open the **Analysis** tab beside Console and Oscilloscope (or **View ▸ Analysis**). Click **⤢** to
give it the whole window. Choose **DC sweep** or **AC · Bode** at the left.

| Control | What it does |
|---|---|
| **Sweep** / **Input** | The DC voltage source or DC current source to step (DC) or to drive the circuit from (AC) |
| **Start**, **Stop** (DC) | First and last value, typed like any value: `0`, `12`, `500m`, `20 mA`. Stop is empty at first: the source's own value |
| **Points** (DC) | Number of steps, both ends included (2–1 001) |
| **From**, **To** (AC) | Frequency range, for example `10 Hz` to `100 kHz` |
| **Points / decade** (AC) | Points in every ×10 of frequency (1–100); 20 draws a smooth curve |
| **Output** (AC) | The net whose gain and phase are plotted. It is chosen for you: a net labelled OUT, else the one whose gain changes most |
| **Run** (or **Enter** in a field) | Solves and plots. Afterwards, every change to the circuit solves it again |

The line under the controls says what was run. In AC it also gives the output's peak gain and its
**−3 dB** points, the classic corner or bandwidth of a filter or amplifier. The line above the plot
reads the values under the pointer: move along a curve to read it point by point.

**DC sweep.** Every net's voltage is plotted against the swept source, each in its own colour. Use
it to see where a diode starts to conduct, a Zener starts to regulate, or a transistor switches on.

![DC sweep of the Zener regulator: N_R1_1 rises with V1, N_DZ1_k stops near 5.1 V](images/analysis-dc-sweep-owner.png)

**AC · Bode.** The input source drives the circuit with a 1 V (or 1 A) sine wave, small enough for
every part to behave linearly around its DC operating point. Every other source counts as 0 V or
0 A. One plot is the gain in **dB** (20·log₁₀ of output ÷ input: 0 dB = same size, −20 dB =
one tenth), the other the **phase** in degrees, both on a log frequency axis with one shared
pointer. In a tall panel they are stacked, gain on top; in a wide, low panel they sit side by side
so neither is squashed.

![Bode plot of the RC filter: −3 dB and −45° at 1.59 kHz](images/analysis-bode-owner.png)

Example: the RC filter (R1 1 kΩ, C1 100 nF) has its corner at 1/(2π·R·C) = **1.59 kHz**: gain
−3 dB and phase −45° there, then −20 dB for every ×10 in frequency.

## 8.22 Exporting a schematic image and a bill of materials

### Schematic image (SVG or PNG)
**File ▸ Export schematic image…** (or **Ctrl + K**, type *image*) opens the **Export schematic
image** window. The preview on the left is exactly the file you will get: a clean drawing of the
schematic, with no grid, selection, pin hover or live values.

| Choice | What it does |
|---|---|
| **Format** | **SVG**: a vector drawing at its real size in mm, sharp at any zoom; opens in Inkscape, KiCad, LibreOffice, Word and every browser. **PNG**: a picture, for slides, chat and documents |
| **Theme** | **Light** (dark lines on white, for printing) or **Dark** (light lines, like the dark canvas) |
| **Background** | **Solid**, or **Transparent**: no background, so the drawing sits on your page or slide. The preview shows a transparent background as a checkerboard |
| **Symbols** | **As canvas** uses the symbol style set in View (IEC or ANSI); **IEC** (box resistors) or **ANSI** (zigzag resistors) chooses one for this file only |
| **PNG resolution** | 150, 300 or 600 dpi (PNG only). 300 dpi is print quality |

Under the preview: the file name (from the project name) and the size: in mm for SVG, in pixels
and dpi for PNG. Example: the LED indicator is **77.6 × 55.2 mm**, or **917 × 653 px** at 300 dpi
and **1833 × 1305 px** at 600 dpi.

Click **Export SVG** / **Export PNG** to download it. The status bar confirms it: *Exported the
schematic of "LED indicator (Day 29)" as led-indicator-day-29.png, 1833 × 1305 px.* Your choices
are remembered for the next export. **Cancel** or **Esc** closes the window without a file.
In the command palette, **Export schematic as SVG…** and **…as PNG…** open the same window with
that format chosen.

![The Export schematic image window: SVG, Light, Solid](images/export-window-light-owner.png)

![PNG, Dark, Transparent, IEC symbols, 600 dpi: the preview shows the checkerboard](images/export-window-dark-owner.png)

![The exported 600 dpi PNG with no background, opened in Photos](images/export-png-dark-owner.png)

A very large drawing would make a PNG wider than 8192 px; then the resolution is lowered to fit and
the status bar says so: *(reduced to … dpi to stay under 8192 px)*. An empty schematic is not
exported: *Nothing to export: the schematic has no parts, wires or labels yet.*

### Bill of materials (CSV)
**File ▸ Export bill of materials** (or **Ctrl + K**, type *bom*) downloads
`<project-name>-bom.csv`, the shopping list of the circuit. Parts with the same type and value are
grouped on one line: **Item**, **Quantity**, **Designators** (R2, R3), **Part**, **Value**,
**Details** and **Datasheet**. Grounds and instruments (multimeter, oscilloscope) are not parts you
buy, so they are left out.
The file opens directly in Excel, LibreOffice Calc or Google Sheets, with Ω and µ shown correctly.

![The LED indicator's bill of materials opened in Excel](images/export-bom-owner.png)

## 8.23 Examples

RoboSim Studio comes with **50 example circuits**, a learning path from Ohm's law to an active
filter. Every example is checked automatically on every change against the textbook formula, and
ten of them against **ngspice**, so the values you see are the values you would measure.

### Opening an example
Open the **Examples** window in any of these ways:
- **File ▸ Examples…** or **Help ▸ Examples…**
- **Ctrl + K**, type *examples*
- **Examples** on the empty studio, or **Try an example** on the home page

| Control | What it does |
|---|---|
| **Search** | Narrows the list by title, topic and description: *LED*, *filter*, *op-amp*… The cursor starts here |
| **All / Beginner / Intermediate / Advanced** | Shows one level only |
| **A card** | Click it (or **Tab** to it and press **Enter**) to open the example |

![The Examples window: each card shows the drawing, the level and what the example is about](images/examples-gallery-owner.png)

![Typing "zener" leaves one card](images/examples-search-owner.png)

An example always opens as a **copy** in a new tab: change it freely, the original never changes.
Opening the same example again gives a second, fresh copy. The status bar says: *Opened the example
"Voltage divider": a copy you can change freely.*

### Project notes
An example opens with its **notes** in **Inspector ▸ Project ▸ Notes**: what it shows and what to
try. Notes are part of every project: write your own in any project (plain text, up to 4 000
characters). They are saved with the project, exported in the .rsim file and travel in share links.
An edit to the notes is one Undo step.

![The voltage divider: OUT = 12 V · 4.7 kΩ / 14.7 kΩ = 3.84 V, its notes in the Inspector](images/example-divider-owner.png)

### The 50 examples

| # | Example | Level | What you should see |
|---|---|---|---|
| 1 | Ohm's law | Beginner | The ammeter reads 9 mA (9 V ÷ 1 kΩ) |
| 2 | Voltage divider | Beginner | OUT = 3.84 V; with R2 = 10 kΩ, 6 V |
| 3 | Series and parallel | Beginner | 5 mA through R1, 2.5 mA in each of R2 and R3 |
| 4 | LED and its resistor | Beginner | About 15 mA in the red LED, about 1.9 V across it |
| 5 | Push button | Beginner | The LED lights only while you hold SW1: about 13 mA |
| 6 | Potentiometer dimmer | Beginner | Slide RV1 up: the LED gets brighter |
| 7 | Light sensor (LDR) | Beginner | OUT ≈ 4.17 V at 100 lx, ≈ 0.83 V at 1 lx |
| 8 | Arduino: Blink | Beginner | Press Run: the LED on D13 on for 1 s (12.6 mA), off for 1 s; its sketch is in the Code panel (chapter 9.3) |
| 9 | Arduino: Serial Monitor | Beginner | Press Run: the Uno greets you in the Serial Monitor and sends back what you type (chapter 9.6) |
| 10 | Arduino: Serial Plotter | Beginner | Press Run: a sine and a triangle wave, live in the Serial Plotter (chapter 9.6) |
| 11 | Arduino: LED fade (PWM) | Beginner | Press Run: the LED on D9 fades in and out; the Inspector shows the PWM duty, 490.2 Hz (chapter 9.8) |
| 12 | Arduino: Melody (tone) | Beginner | Press Run: the C major scale on a passive buzzer; BZ1 sounds at 262.6 Hz for C4 (chapter 9.9) |
| 13 | Arduino: Potentiometer (analogRead) | Beginner | Press Run and drag RV1: A0 reads 0 to 1023, 512 half way, and the meter agrees (chapter 9.10) |
| 14 | Arduino: Night light (LDR) | Beginner | Press Run and dim LDR1: 853 at 100 lx, 170 at 1 lx, and the LED gets brighter (chapter 9.10) |
| 15 | Arduino: Servo and knob | Beginner | Press Run and drag RV1: the servo turns to the same angle, 0° to 180° (chapter 9.13) |
| 16 | Arduino: LCD text (I2C) | Beginner | Press Run: *Hello, RoboSim!* and the seconds on a 16×2 text display (chapter 9.14) |
| 17 | Arduino: Traffic light | Beginner | Press Run: red 3 s, red and yellow 1 s, green 3 s, yellow 1 s |
| 18 | Arduino: Colour mixer (RGB LED) | Beginner | Press Run and drag the three knobs: any colour; three curves in the Serial Plotter |
| 19 | Arduino: Temperature alarm | Beginner | Press Run and warm TH1 above 30 °C: siren and red light; quiet again below 28 °C |
| 20 | Blocks: Blink | Beginner | Press Run: LED1 on for 1 s, off for 1 s; the program is made of blocks (chapter 9.19) |
| 21 | Blocks: Button and LED | Beginner | Hold SW1: LED1 lights, 12.64 mA (chapter 9.19) |
| 22 | Blocks: Knob and dimmer | Beginner | Drag RV1: the LED follows; *reading* is a curve in the Serial Plotter (chapter 9.19) |
| 23 | Blocks: Servo and knob | Beginner | Drag RV1: the arm turns with it, 0° to 180° (chapter 9.19) |
| 24 | RC charging | Intermediate | Press Run: C1 climbs to 63 % of 5 V in 1 ms (τ = R·C), then to 5 V |
| 25 | RC low-pass filter | Intermediate | Analysis ▸ AC · Bode: −3 dB and −45° at 1.59 kHz |
| 26 | Half-wave rectifier | Intermediate | Press Run: a smoothed DC between about 7.5 V and 9.2 V (10 V peak minus one diode drop) |
| 27 | Zener regulator | Intermediate | OUT ≈ 5.15 V from 12 V, and still near 5.1 V from 15 V |
| 28 | Transistor switch | Intermediate | SW1 closed: Q1 saturated, the LED on (≈ 9 mA); open: off |
| 29 | 5 V regulator | Intermediate | The 7805 gives 5.0 V from a 9 V battery, 50 mA into 100 Ω |
| 30 | Arduino: button and LED | Intermediate | Press Run and hold SW1: the Uno reads D2 LOW and lights the LED, 12.64 mA (chapter 9.7) |
| 31 | Arduino: Button interrupt (debounce) | Intermediate | Press Run and press SW1: each press is counted once, with its time in µs, although the contact bounces (chapter 9.11) |
| 32 | Arduino: Motor speed (PWM) | Intermediate | Press Run: M1 follows the duty through a MOSFET — ≈ 5180 rpm at 49 % (chapter 9.8) |
| 33 | Arduino: OLED text (I2C) | Intermediate | Press Run: *Hello from RoboSim* and the seconds on a 128×64 display (chapter 9.12) |
| 34 | Arduino: OLED with a library (SPI) | Intermediate | The same text over SPI; its sketch uses Adafruit's display library (chapter 9.12) |
| 35 | Arduino Nano: button and LED | Intermediate | The sketch of example 30 on a Nano: the same 12.64 mA; it also sits on the breadboard (chapter 9.16) |
| 36 | Arduino Mega 2560: button and LED | Intermediate | The same sketch on a Mega: the same 12.64 mA (chapter 9.16) |
| 37 | Raspberry Pi Pico: Blink in Python | Intermediate | Press Run: the LED on the board and LED1 blink, 5.79 mA (chapter 9.17) |
| 38 | Raspberry Pi Pico: Button in Python | Intermediate | Hold SW1: GP14 falls to 0 V and LED1 lights (chapter 9.17) |
| 39 | Raspberry Pi Pico: Knob and dimmer (ADC, PWM) | Intermediate | The knob half way: 1.65 V, 32776, duty 50 % (chapter 9.17) |
| 40 | Raspberry Pi Pico: Servo, in Python and in C++ | Intermediate | The knob at 25 %: a pulse of 1.008 ms, the arm at 45° (chapter 9.17) |
| 41 | ESP32: Blink | Intermediate | Press Run: the blue LED on the board and LED1, on for 0.5 s and off for 0.5 s, 6.01 mA (chapter 9.18) |
| 42 | ESP32: Button | Intermediate | Hold SW1: IO13 falls to 0 V and LED1 lights (chapter 9.18) |
| 43 | ESP32: Reading a 5 V signal | Intermediate | Press Run and close SW1: 3.33 V at GPIO 34, LED1 lights, *signal on* in the Serial Monitor (chapter 9.18) |
| 44 | ESP32: LED fade (PWM) | Intermediate | Select A1: IO4 frequency stays at 5 kHz, its PWM value goes from 0 to 256 and back (chapter 9.18) |
| 45 | ESP32: Servo sweep | Intermediate | The arm turns from 0° to 180° and back in about 5.4 s (chapter 9.18) |
| 46 | Arduino: Counter on a 7-segment display | Intermediate | Press Run and press SW1: each press counts one up, 0 to 9 |
| 47 | Arduino: Reaction game | Intermediate | Press Run, wait for the light, press SW1: your time in the Serial Monitor |
| 48 | Arduino: Staircase light (relay timer) | Intermediate | Press Run and press SW1: K1 pulls in, the 12 V lamp is on for 3 s |
| 49 | Non-inverting amplifier | Advanced | OUT = 0.5 V × 11 = 5.5 V; clips near 10.5 V |
| 50 | Active low-pass filter | Advanced | OUT = −1 V; Bode: 20 dB, −3 dB at 1.59 kHz |

The *Traffic light*, *Colour mixer*, *Temperature alarm*, *Counter*, *Reaction game* and *Staircase light*
are small projects to build on: only a sketch and its circuit. The first **▶ Run** compiles the sketch and
puts it on the board (chapter 9.3).

![The traffic light at 19.54 s: red and yellow together, 12.64 mA from D8 and 12.25 mA from D9](images/example-traffic-light-owner.png)

![The temperature alarm at 35 °C: A0 reads 620, LED1 is lit with 12.64 mA and the buzzer sounds](images/example-alarm-owner.png)

![The staircase light after a press: K1's coil takes 70.1 mA, its contact switches the 12 V lamp on with 10.03 mA](images/relay-staircase-owner.png)

![Push button: while SW1 is held, 13.14 mA flows and the LED lights](images/example-button-owner.png)

![RC charging while Run plays: 4.69 V at 2.77 ms, as 5 V · (1 − e^(−2.77)) predicts](images/example-rc-running-owner.png)

![The active low-pass filter's Bode plot: 20 dB in the pass band, −3 dB at 1.59 kHz](images/example-filter-bode-owner.png)

### Example links
Every example has its own link: `…/studio#example=` followed by its name, for example
`/studio#example=voltage-divider`. Teachers can put these links in a worksheet. The names are:
`ohms-law`, `voltage-divider`, `series-parallel`, `led-resistor`, `push-button`, `pot-dimmer`,
`light-sensor`, `rc-charging`, `rc-low-pass`, `half-wave-rectifier`, `zener-regulator`,
`transistor-switch`, `regulator-5v`, `non-inverting-amplifier`, `active-low-pass`; and for the Arduino:
`arduino-blink`, `arduino-serial`, `arduino-plotter`, `arduino-fade`, `arduino-melody`,
`arduino-potentiometer`, `arduino-night-light`, `arduino-button`, `arduino-interrupt`, `arduino-motor-pwm`,
`arduino-oled`, `arduino-oled-spi`, `arduino-servo`, `arduino-lcd`, `arduino-nano`, `arduino-mega`; with blocks: `blocks-blink`, `blocks-button`, `blocks-knob`, `blocks-servo`; and for the
Raspberry Pi Pico: `pico-blink`, `pico-button`, `pico-knob`, `pico-servo`; and for the ESP32: `esp32-blink`, `esp32-button`, `esp32-5v-signal`, `esp32-fade`, `esp32-servo`. The library examples (9.15) have
links too, for example `library-i2c-scanner`.
A link with an unknown name opens nothing and says: *This example link names no example. Open File ▸
Examples… to see them all.*

# 9. Microcontroller Lab: the Arduino boards

![An Arduino Uno running Blink: the LED on pin 13 lights, the Inspector shows D13 at about 4.68 V and 12.64 mA](images/arduino-blink-owner.png)

An **Arduino Uno R3** can sit in your circuit like any other part. Its chip, the ATmega328P, runs a
real compiled program, instruction by instruction, and its pins drive the parts you wire to them:
an LED on pin 13 blinks because the program switches pin 13 on and off. It also reads them: a
button on pin 2 tells the program whether it is pressed.

This chapter uses the Uno. The **Arduino Nano** and the **Arduino Mega 2560** work the same way; section
9.16 says what is different.

## 9.1 Placing and wiring the board

1. In the **Parts** panel, open **Microcontroller boards** (or type *arduino*) and place
   **Arduino Uno R3**. It is named **A1**, A2, …
2. The board's pins are drawn like its headers: **RESET, IOREF, AREF, 3V3, 5V, VIN, A0–A5, GND** on
   the left, **D0–D13** on the right.
3. Wire your parts to the pins you use, and **always wire the board's GND** to your circuit's 0 V,
   exactly as on a real board. Only GND must be wired; the other pins may stay open.

| Pin | What it gives the circuit |
|---|---|
| **D0–D13, A0–A5** | What the program sets: **HIGH** (5 V through the pin's 25 Ω driver, which gives at most about 100 mA even into a short), **LOW** (0 V the same way), **INPUT_PULLUP** (5 V through 35 kΩ) or nothing (an input). Every pin has the chip's protection diodes: a pin fed more than 5 V or less than 0 V through a resistor stays about 0.6 V outside that range. |
| **5V** | 5 V from USB. |
| **3V3** | 3.3 V from the board's regulator. |
| **GND** | The board's 0 V. In a circuit without a ground symbol it is the circuit's 0 V. |

> An LED from pin 13 to a **ground symbol** stays dark until the board's **GND** is wired to that
> ground too — the current must find its way back to the board, as on a real one.

## 9.2 Running a program

Select the board: the Inspector's **Program** chooses what the chip runs.

| Program | What runs |
|---|---|
| **Blink (built-in)** | The Arduino *Blink* example: the LED on pin 13 on for one second, off for one second, again and again. |
| **Button (built-in)** | The Arduino *Button* example with the pull-up: pin 2 is INPUT_PULLUP, a button from pin 2 to GND, and the LED on pin 13 is on while the button is held (9.7). |
| **Serial echo (built-in)** | Starts the serial port at 9600 baud, greets you in the **Serial Monitor**, then sends back every character you type (9.6). |
| **Serial plotter (built-in)** | Prints a sine and a triangle wave at 9600 baud, one point per line (`sine:0.71,triangle:-0.50`), for the **Serial Plotter** (9.6). |
| **Fade, PWM on pin 9 (built-in)** | The Arduino *Fade* example: `analogWrite(9, …)` from 0 to 255 and back in steps of 5 every 30 ms, about 3 s a round (9.8). |
| **Melody, tone() on pin 8 (built-in)** | The C major scale (C4 to C5) with `tone()` and `noTone()` on pin 8, for a passive buzzer: 250 ms a note, then 1 s of silence (9.9). |
| **Potentiometer on A0 (built-in)** | Reads the voltage on A0 with `analogRead`, sets the LED on pin 9 to match, and prints `value:512,mV:2500` at 9600 baud (9.10). |
| **Night light, sensor on A0 (built-in)** | The darker the light sensor on A0, the brighter the LED on pin 9; prints `light:853,led:42` (9.10). |
| **Button interrupt on pin 2 (built-in)** | Counts presses of a button from pin 2 to GND with `attachInterrupt`, ignores its bounce, switches the LED on pin 13 at each press and prints `press:1,changes:7,at_us:1234568` (9.11). |
| **OLED text over I2C (built-in)** | Writes a greeting and the seconds since the start on an OLED display at address 0x3C: SDA on A4, SCL on A5 (9.12). |
| **OLED text over SPI (built-in)** | The same on the SPI version: CLK on 13, MOSI on 11, CS on 10, DC on 9, RES on 8 (9.12). |
| **Servo knob, A0 to pin 9 (built-in)** | Reads a potentiometer on A0 and turns a servo on pin 9 to the same angle, 0° to 180° (9.13). |
| **LCD text over I2C (built-in)** | Writes a greeting and the seconds since the start on a 16×2 text display at address 0x27 (9.14). |
| **Sketch (Code panel)** | The sketch you write in the **Code** panel, as you last **uploaded** it (9.3). Saved with the project. |
| **From file (.hex or .ino)** | A sketch file (.ino), compiled for you, or a program you compiled yourself (.hex), kept until you close the page (9.4). |
| **No program** | Nothing: every pin stays an input. |

Press **▶ Run**. A circuit with a board runs in **real time**: the Console says *Circuit simulation
from t = 0, real time.*, and one second of the program is one second of the clock. While it runs,
the Inspector's **Simulation** rows show each pin the program drives, for example **D13 voltage
4.682 V** and **D13 current (out) 12.64 mA** with a red LED and 220 Ω.

The program's own time (*millis()*, *delay()*) comes from the chip's clock and is always exact. If
your computer cannot run the chip as fast as a real one, the status bar shows **Speed 80 %**: the
blink then takes 1.25 s of *your* clock, but still exactly 1 s of the program's. Close other heavy
tabs, plug in the charger, or try another browser to get closer to 100 %.

## 9.3 Writing a sketch: the Code panel

![The Code panel: Blink.ino with a typo marked on line 11, the Problems list and the Console line that leads to it](images/code-panel.png)

The **Code** panel is RoboSim's Arduino editor. Each board has its own **sketch**: one or more
files, saved with the project like the circuit itself.

**Open it.** Select the board and click **Write a sketch** (or **Edit sketch**) in the Inspector,
or click the **Code** tab beside Canvas (**Alt+8**). A board without a sketch shows **Create
sketch**: it makes **A1.ino** with an empty *setup()* and *loop()*. With several boards, choose
which one in the box at the top left.

**Write.** The editor knows Arduino C++:

| You see | What it means |
|---|---|
| Arduino words in their own colours | Functions such as *pinMode*, *digitalWrite*, *delay* (teal), constants such as *HIGH*, *OUTPUT*, *LED_BUILTIN* (orange), types such as *String*, *byte* (blue). |
| Suggestions while you type | Arduino words and C++ keywords, each with a one-line explanation. After *Serial.* you get its functions (*begin*, *println*, …). **Enter** or **Tab** takes one; for a function you then type each value and press **Tab** to go to the next, and after the last one past the closing bracket. |
| Brackets and indents | Brackets close by themselves; a new line after *{* is indented. Click a bracket to see its partner. |

Useful keys: **Ctrl+F** find and replace, **Ctrl+Z / Ctrl+Y** undo / redo your typing,
**Ctrl+/** comment a line, **Ctrl+Space** suggestions, **F8** next error. **Tab** indents; to leave
the editor with the keyboard press **Esc**, then **Tab**.

**Files (tabs).** The first tab is the main file: it names the sketch and stays a **.ino** file.

- **+** adds a file. Type a name such as *motor* (it becomes *motor.h*), *motor.cpp* or *notes.ino*:
  letters, digits, *_* or *-*, then **.ino**, **.h**, **.hpp**, **.c** or **.cpp**. A wrong or
  duplicate name is explained under the tabs at once. Use a header with *#include "motor.h"*.
- **Double-click** a tab (or press **F2**) to rename it. **×** (or **Delete**) removes a file:
  **Edit ▸ Undo** (Ctrl+Z, outside the editor) brings it back.
- At most 16 files, 100 000 characters each.

**Verify and Upload.** As in the Arduino IDE:

| Button | Key | What it does |
|---|---|---|
| **✓ Verify** | **Alt+R** | Compiles the sketch on the compile server and reports: *A1: A1.ino compiled in 2.1 s (0.9 KB of 32 KB flash). Upload puts it on the board.* The board is not changed. |
| **⇧ Upload** | **Alt+U** | Compiles it and puts the program on the board: **Program** changes to **Sketch (Code panel)**, the program is saved with the project, and a running circuit starts again from t = 0. **Edit ▸ Undo** puts the previous program back. |

(**Ctrl+R** belongs to the browser — it reloads the page — so RoboSim uses **Alt**.) Both are in the
command palette too (**Ctrl+K**: *Verify sketch*, *Upload sketch to the board*).

![After Upload: Blink.ino compiled and uploaded, Program is Sketch (Code panel), the LED lit with D13 at 4.682 V and 12.64 mA](images/code-upload-owner.png)

**Run uploads for you, the first time.** When the board has no program yet, **▶ Run** compiles and uploads
its sketch first, then the circuit starts. This needs the internet once; after that the program is on the
board. If the sketch has an error, nothing starts: the mistakes are marked, and the Console says *Not
started: A1 has no program yet. Press Run to try again.* A sketch you **changed** after an upload is not
uploaded by itself: press **Upload**, as with a real board.

While it compiles, a bar shows how far it is, for example **Compiling and uploading… ≈ 60 %**. The
percentage is an estimate from how long earlier compiles took: a sketch with a library takes longer
the first time (often 15 to 35 s), and the bar may then wait near 95 %. A sketch that was compiled
before is ready at once.

![While a sketch compiles: the bar under the editor with Compiling and uploading, about 25 %](images/code-progress-owner.png)

The line under the editor says what the board runs:

| Status line | Meaning |
|---|---|
| *Not uploaded yet …* | The sketch has never been uploaded. |
| *Uploaded: A1 runs this sketch (0.9 KB of 32 KB flash).* (green) | The board runs exactly what you see. |
| *Edited since the upload: A1 still runs the uploaded version …* (amber) | Like a real board, it runs what was last uploaded. Press Upload to update it. |
| *A1 is set to another program …* (amber) | You chose another Program in the Inspector. Upload switches it back to the sketch. |

**Errors.** When a sketch does not compile, nothing on the board changes and the mistakes are shown
three ways:

1. In the editor: a **red wavy line** under the word and a **red dot** beside the line number.
   Point at either to read the message.
2. In **Problems** under the editor: each error as **file:line:column** with the compiler's message
   and its hint (*suggested alternative: 'delay'*). **Click a problem** and the editor opens that
   file with the cursor at that line and column.
3. In the **Console**: the same lines, underlined. Clicking one opens the Code panel there too.

Fix the line and **Verify** again. If you change a file after compiling, its marks move with your
typing; Problems says *from the last compile; the sketch has changed since*.

**Examples.** The Arduino examples come with their sketches. In most of them, such as *Arduino: Blink* (8), the
board runs the matching **built-in** program, so the example works at once, even offline; press
**Upload** to compile the sketch and run it instead — then change it and see what happens.

> **What leaves your computer.** To compile C++, the text of that sketch goes to RoboSim's compile service, which
> sends the program back and keeps no copy of the sketch. Everything else stays in your browser: the circuit, the
> simulation, your projects, and Python programs.

> **Saved and shared.** Sketches and their uploaded programs are saved with the project, in .rsim
> files and in share links. A share link that would be too long leaves the uploaded programs out
> (the sketches are always in it): the person who opens it presses Upload.

## 9.4 Loading a program file (.ino or .hex)

Select the board and set **Program** to **From file (.hex or .ino)**. The button **Load .hex or
.ino…** takes either kind of file.

### An Arduino sketch (.ino)

1. Save your sketch as a **.ino** file (in the Arduino IDE: **File → Save**; the file is in your
   sketch folder). One file only: for a sketch with **.h** / **.cpp** tabs, use the Code panel (9.3).
2. Click **Load .hex or .ino…** and pick the **.ino** file. The button shows **Compiling…** and the
   Console says *A1: compiling Blink.ino…*. RoboSim sends the sketch to its **compile server**,
   which builds it exactly as the Arduino IDE does for the board you have placed (arduino-cli 1.6.0,
   Arduino AVR core 1.8.8).
3. A few seconds later: *A1: Blink.ino compiled in 4.6 s (0.9 KB of 32 KB flash).* The Inspector
   shows the file's name (**Program file**) and size (**Flash used**). The same sketch again is
   answered at once: *… compiled from the compile cache …*.
4. Press **▶ Run**.

![A sketch compiled and running: FastBlink.ino on the Uno, the LED lit (D13 4.682 V, 12.64 mA)](images/arduino-sketch-owner.png)

If the sketch has mistakes, nothing is changed on the board and the Console lists each one in red
with its **file:line:column**, as the Arduino IDE does, for example:

*A1: Blink.ino has 2 errors; the program was not changed.*
*Blink.ino:3:1: error: expected ';' before '}' token*
*Blink.ino:6:3: error: 'blinkk' was not declared in this scope*

Fix the lines in your editor, save, and load the file again. At most 8 errors are listed, then
*… and N more errors.*

| Message | What it means / what to do |
|---|---|
| *Still compiling. If the compile server was asleep …* | Nobody has compiled for a while: the server is waking up. The first compile can take up to a minute; the next ones take seconds. |
| *… The compile service cannot be reached …* | No internet connection, or the server is down. Try again later, or load a .hex (below). |
| *Too many compiles in a short time. Please wait 10 s.* | Each visitor may compile 6 new sketches a minute (sketches already compiled do not count). Wait the time shown. |
| *The compile service is busy …* | Several people are compiling at once. Try again in a few seconds. |
| *… #include "/etc/…" is not allowed …* | A sketch may include its own files and library headers by name, but not files of the server (a safety rule). |
| *The compiler ran out of memory …* | A very large macro, table or template: make it smaller. |
| *The compile service is not set up for this site …* | This copy of RoboSim has no compile server. Load a .hex instead. |

> **Privacy.** Your sketch is sent to RoboSim's compile server only to build it. The server keeps
> the result in memory for a while (so the same sketch is fast the next time) and does not store
> your sketch or log its text.

### A program you compiled yourself (.hex)

1. In the Arduino IDE choose the same board as in your circuit, then **Sketch → Export Compiled
   Binary**. The IDE puts the files in your sketch folder under **build** (for an Uno in
   **arduino.avr.uno**): use
   **YourSketch.ino.hex** (the one *without* "with_bootloader").
2. Click **Load .hex or .ino…** and pick the file. It is checked at once: the Console says, for
   example, *A1: blink.ino.hex loaded (0.9 KB of 32 KB flash).*
3. Press **▶ Run**. Loading another file while the circuit runs starts it again from t = 0.

| Message | What to do |
|---|---|
| *… cannot be loaded. Checksum error in line 12: the file is damaged.* | Export the file again from the Arduino IDE. |
| *… This is not an Intel HEX program file …* | Pick the **.hex** file (or the **.ino** sketch), not another file. |
| *… does not fit in the chip's 32 KB flash* | The program is for a larger board; it cannot run on an Uno. |
| *A1 is set to run a program file, but none is loaded …* | Load the file again (see below). |

> **Program files are not saved with the project.** After you reopen a project, load the .ino or
> .hex again — or write the program as the board's sketch in the Code panel (9.3), which is saved.

## 9.5 Reset board

While the circuit runs, **Reset board** in the Inspector works like the board's reset button: the
program starts again from the beginning — every pin an input for a moment, then the program's own
start — while the rest of the circuit carries on. **■ Stop** instead starts everything again from
t = 0.

## 9.6 Talking to the board: Serial Monitor and Serial Plotter

A sketch talks to the computer through its serial port: `Serial.begin(9600)` opens it,
`Serial.println(…)` sends a line, `Serial.read()` takes what you send. On the Uno the port uses
pins **D0 (RX)** and **D1 (TX)**: while it is open, D1 sits at 5 V and D0 is an input, so leave both
unwired, as on a real board. Two panels, tabs beside the Console, show the traffic.

### The Serial Monitor (View ▸ Serial Monitor, Alt+9)

![The Serial echo example: the greeting, then "hello robot" sent back](images/serial-monitor.png)

| Part of the panel | What it does |
|---|---|
| **Board** (left) | Which board you are listening to (a list when the circuit has several). |
| **Status** | *Not running: press Run to start the program.* · *Serial is off: the sketch has not called Serial.begin().* · *Serial.begin(9600) · sending and receiving* (or *· sending* when the sketch never reads). |
| **Clock** | Shows the sketch's own time before every line, as `00:12.345 →`. |
| **Arrow** (autoscroll) | On: the newest line stays in view. Off: the text stays where you scrolled. |
| **Eraser** | Clears the text (the text otherwise stays after **■ Stop**, as in the Arduino IDE). |
| **Baud rate** | What the monitor listens at, 300 to 250 000. It must match `Serial.begin(…)`. |
| **Message box** | Type and press **Enter** (or **Send**): the text goes to the sketch. **↑ / ↓** bring back earlier messages. |
| **Line ending** | What is added after your message: *New line* (default), *Carriage return*, *Both NL & CR* or *No line ending*. |

**Try it:** open **File ▸ Examples… ▸ 9 · Arduino: Serial Monitor**, open the **Serial Monitor**
tab and press **▶ Run**. The board writes *Hello from the Uno! Type a message and press Send: I send
it back.* Type `hello robot` and press **Enter**: `hello robot` comes back on the next line.

**The wrong baud rate garbles the text, as on a real board.** Set the monitor to 115200 while the
sketch sends at 9600: the lines turn into � signs and an orange bar says *The sketch sends at 9600
baud and the monitor listens at 115200: the text comes out garbled, as on a real board.* Click
**Use 9600** to fix it.

![A sketch at 115200 heard at 9600: garbled text, the orange bar and its Use 115200 button](images/serial-baud-mismatch-owner.png)

If you send while the circuit is stopped, or to a sketch that has not called `Serial.begin()`,
the panel says that nothing was sent and why.

### The Serial Plotter (View ▸ Serial Plotter, Alt+0)

![The Serial Plotter example after 10 s: sine and triangle, named curves with their last values](images/serial-plotter-owner.png)

The plotter draws the numbers in the lines a sketch prints, one point per line, as the Arduino
IDE 2 plotter does. It reads the same lines as the Serial Monitor (and the same baud rate):

| The sketch prints | You get |
|---|---|
| `Serial.println(t);` | One curve, *value 1* |
| `Serial.print(a); Serial.print(" "); Serial.println(b);` (or a comma, or a tab, between them) | Two curves, *value 1* and *value 2* |
| `Serial.print("temp:"); Serial.print(t); Serial.print(",hum:"); Serial.println(h);` | Two named curves, *temp* and *hum* |

Words that are not numbers are skipped, and a line with no number (a greeting) adds no point. Up to
8 curves; the x axis is the sketch's time.

| Control | What it does |
|---|---|
| **Legend** | Each curve with its colour and last value. Click a name to hide its curve, again to show it. |
| **Pause / Resume** | Freezes the picture; new points are still kept (*Paused · 41 new points kept*). Resume shows them live again. |
| **Eraser** | Clears the curves and starts again. |
| **Points** | How many points are in view: 50 to 2 000 (200 by default). |

**Try it:** open **File ▸ Examples… ▸ 10 · Arduino: Serial Plotter**, open the **Serial Plotter**
tab and press **▶ Run**: a yellow *sine* and a cyan *triangle*, both between −1 and 1, about 22
points a second (one line of 26 characters plus `delay(20)` at 9600 baud), one period every 1.9 s.

Both panels keep up with a sketch that prints as fast as the port allows (115 200 baud, about 700
lines a second) without slowing the studio down. In **Low-end** mode the plotter redraws about 8
times a second.

## 9.7 Reading a button (digitalRead)

![The Button example while SW1 is held: D2 at 0 V, D13 at 4.68 V, the LED lit](images/arduino-button-owner.png)

The program reads its input pins from the circuit: every millisecond, each input pin's voltage goes
through the chip's input stage, which reads **HIGH above about 2.6 V** and **LOW below about 2.2 V**
and keeps its last reading in between, like the real ATmega328P.

1. Open **File ▸ Examples… ▸ 21 · Arduino: button and LED** (or the link
   `/studio#example=arduino-button`). A1 runs **Button (built-in)**.
2. Press **▶ Run** and select **A1**: **D2 voltage 5 V** (the pull-up holds the open pin HIGH),
   **D13 voltage 0 V**, the LED dark.
3. Press and hold **PRESS** on SW1: pin 2 is joined to GND, the program reads LOW and switches pin
   13 on — **D13 voltage 4.682 V**, **D13 current (out) 12.64 mA**, the LED lights. Let go: it goes
   dark again.

Selecting SW1 while it is held shows **142.9 µA** through it: the pull-up's current, 5 V ÷ 35 kΩ.

## 9.8 Dimming and speed: PWM (analogWrite)

![The fade example at analogWrite 190: D9 switches between 4.682 V and 0 V, the Inspector shows the PWM duty 74.51 %, 490.2 Hz and the average 3.163 V](images/pwm-fade.png)

`analogWrite(pin, value)` does not make a voltage between 0 and 5 V. The pin switches **fully on and
off** many times a second, HIGH for *value* / 255 of each period (the **duty**). An LED, a meter and
a motor all respond to the average.

| Pins (marked ~ on the board) | Frequency |
|---|---|
| **D5, D6** | **976.6 Hz** |
| **D3, D9, D10, D11** | **490.2 Hz** |

`analogWrite(pin, 0)` and `analogWrite(pin, 255)` simply hold the pin LOW or HIGH (no switching),
as on a real Uno. Other pins cannot do PWM.

**What you see while it runs:**
- **On the canvas** the LED glows at its *average* brightness, as your eye sees it, and a
  **multimeter** shows the *average* voltage, as a real one does. They do not flicker. The **Brightness** of a selected LED and its **Average current** are averages, too.
- **In the Inspector** (select the board) the pin's real, instantaneous values — **D9 voltage**
  jumps between **4.682 V** and **0 V** — and four rows for every PWM pin:

| Row | Example | Meaning |
|---|---|---|
| **D9 analogWrite** | 190 | The value the sketch wrote (0–255). |
| **D9 PWM duty** | 74.51 % | The share of each period the pin is HIGH (190 ÷ 255). |
| **D9 frequency** | 490.2 Hz | How often it switches on. |
| **D9 average** | 3.163 V | The pin's mean voltage — what a meter on it reads. |

- The **oscilloscope** shows the real square wave: add one (Parts ▸ Instruments), channel A on D9,
  COM on GND.

**Try it:** **File ▸ Examples… ▸ 11 · Arduino: LED fade (PWM)**, press **▶ Run**, select **A1**.
The LED fades in and out about every 3 s; *D9 analogWrite* counts 0, 5, 10 … 255 and back.

**A motor:** **23 · Arduino: Motor speed (PWM)** runs the same program into a MOSFET (2N7000) that
switches a small gear motor from its own 6 V, with a flyback diode. The motor's inertia averages the
pulses: **≈ 5180 rpm at 49 %**, ≈ 7870 rpm at full; below about 20 % the load holds it (a dead
zone). With no load a motor runs near full speed at almost any duty — it needs hardly any current,
and short pulses keep it turning; real motors do the same. Every PWM edge is solved through the
motor's coil and the diode, so this example runs **slower than real time** (see **Speed** in the
status bar); the program's own time stays exact.

## 9.9 Sound: tone() and the passive buzzer

![The melody example during the note E4: BZ1 (passive) sounds at 330.7 Hz, 2.855 V and 17.13 mA while the pin is HIGH](images/tone-melody-owner.png)

`tone(pin, frequency)` makes a square wave of that frequency on **any** pin; `noTone(pin)` stops it.
The Uno's Timer2 makes it in steps, so the note you get is the nearest the timer can make:
**262 Hz plays 262.6 Hz**, **440 Hz plays 440.1 Hz** — exactly what a real Uno plays.

You need a **Buzzer (passive)** (Parts ▸ Outputs & displays): it has no oscillator, so it sounds at
the frequency you drive it with. Select it while it plays: **Sounds at** shows that frequency, and
sound waves appear beside it on the canvas; while **▶ Run** plays you also hear the note
(**View ▸ Play buzzer sound**). Between notes it is silent. The *active* buzzer is different: it
beeps at its own fixed tone from a steady DC voltage, whatever you feed it.

**Try it:** **File ▸ Examples… ▸ 12 · Arduino: Melody (tone)**: eight rising notes, C4 to C5, then a
pause. The buzzer is in series with **100 Ω** so the pin stays under 20 mA (≈ 17 mA).

## 9.10 Reading a voltage: analogRead

![The potentiometer example with the knob at 75 %: A0 analogRead 768, A0 voltage 3.75 V, the meter on the same wire 3.750 V, the LED at 75 %](images/analog-read-owner.png)

`analogRead(A0)` turns the voltage on an analog pin (**A0** to **A5**) into a whole number from
**0 to 1023**: *value = voltage ÷ 5 V × 1024*, rounded down. One step is **4.88 mV**. This is how a
sketch reads a knob, a light sensor or a battery.

Select the board while it runs; for every analog pin the sketch has read, the Inspector shows:

| Row | Example | Meaning |
|---|---|---|
| **A0 analogRead** | 768 | The number the sketch got last. |
| **A0 voltage** | 3.75 V | The voltage on the pin at that very moment. |
| **A0 reference** | 1.1 V | Only when the sketch chose another reference than 5 V (below). |

**Try it:** **File ▸ Examples… ▸ 13 · Arduino: Potentiometer (analogRead)**, press **▶ Run**, select
**A1** and drag the slider of **RV1**:

| Slider | A0 analogRead | Meter M1 |
|---|---|---|
| 0 % | 0 | 0 V |
| 25 % | 256 | 1.250 V |
| 50 % | 512 | 2.500 V |
| 75 % | 768 | 3.750 V |
| 100 % | 1023 | 5.000 V |

The sketch also prints both numbers. Open the **Serial Plotter** (Alt+0) and the curves follow your
hand:

![The Serial Plotter while the knob moves: value and mV](images/analog-read-plotter-owner.png)

**A meter changes what it measures.** Set M1's *Input resistance (V)* to `10M`, as on a real
multimeter: at 50 % the Arduino now reads **511** and the meter **2.499 V**, because the meter draws a
little current from the potentiometer.

**A sensor:** **14 · Arduino: Night light (LDR)**. The light sensor and a 10 kΩ resistor make a voltage
that rises with the light; the sketch turns it round, so the LED gets brighter as it gets darker. Drag
the light slider of **LDR1**:

| Light | A0 analogRead | LED (*D9 analogWrite*) |
|---|---|---|
| 100 lx (a lit room) | 853 | 42 (faint) |
| 10 lx (dim) | 512 | 127 |
| 1 lx (dusk) | 170 | 213 (bright) |

![The night light at 1.1 lx: A0 analogRead 180, D9 analogWrite 210, the LED bright; in the Serial Plotter light and led move against each other](images/night-light-owner.png)

### Small voltages: analogReference()

The reading compares the pin with a **reference**, normally the board's 5 V. A smaller reference
gives finer steps for a small voltage. For 0.5 V on A0:

| In `setup()` | Reference | Reading | One step |
|---|---|---|---|
| (nothing) or `analogReference(DEFAULT);` | the board's 5 V | 102 | 4.88 mV |
| `analogReference(INTERNAL);` | 1.1 V inside the chip | 465 | 1.07 mV |
| `analogReference(EXTERNAL);` | the voltage on the **AREF** pin, 1 to 5 V (here 3.3 V) | 155 | 3.22 mV |

A voltage above the reference reads 1023. Wiring the AREF pin needs care on a real board, so the
Console warns you (once per run):

| Console message (example) | What to do |
|---|---|
| *A1's AREF pin is wired to 3.3 V, but the sketch reads with the DEFAULT reference: … a short circuit that can damage it …* (in red) | Call `analogReference(EXTERNAL)` before the first `analogRead()`, or unwire AREF. |
| *A1 reads with analogReference(EXTERNAL), but nothing drives its AREF pin …* | Wire your reference voltage to AREF. |
| *A1's AREF pin is at 0.5 V: a reference below 1 V gives unreliable readings …* | Use 1 V to 5 V. |
| *A1's AREF pin is at 9 V: it must stay between 0 V and the 5 V supply …* (in red) | Never put more than 5 V on AREF. |

![AREF wired to 3.3 V while the sketch reads with the DEFAULT reference: the red Console message, A0 analogRead 102 at 500 mV](images/aref-warning-owner.png)

A real Uno's readings also jump by a step or two (noise), and a pin wired to nothing wanders; here
the readings are steady, and an unwired pin reads 0.

## 9.11 Catching short events: attachInterrupt

An interrupt stops the program for a moment and runs a function of yours as soon as a pin changes, so
nothing is missed while `loop()` is busy.

```cpp
attachInterrupt(digitalPinToInterrupt(2), onChange, CHANGE);   // pin 2 or 3 of the Uno
```

The last word says when: **RISING** (LOW to HIGH), **FALLING** (HIGH to LOW), **CHANGE** (both) or
**LOW** (as long as the pin is LOW). Variables the function changes must be `volatile`.

**A button that is counted right**

1. Open **File ▸ Examples… ▸ 22 · Arduino: Button interrupt (debounce)** (or the link
   `/studio#example=arduino-interrupt`). Open the **Serial Monitor** tab and press **▶ Run**.
2. Press **PRESS** on SW1 for a moment, again and again. Every press switches the LED and prints one line:

   ```
   press:1,changes:7,at_us:2100356
   press:2,changes:21,at_us:2950120
   ```

   **press** counts your presses. **changes** counts every change of the pin: 7 for a press and 7 for
   letting go, because SW1's *Contact bounce* is 5 ms. **at_us** is the time of the press in millionths
   of a second since the start (yours will differ).

   ![The button interrupt example after three presses: press 1, 2, 3 with changes 7, 21, 35 in the Serial Monitor, the LED lit](images/button-interrupt-owner.png)

3. In the **Code** panel change `QUIET_US` to 0 and press **Upload**: now one press counts several
   times, and letting go counts too. That is why a sketch waits for some quiet (20 ms here) before it
   believes a new press: this is called **debouncing**.
4. Put `QUIET_US` back to 20000, upload, and set SW1's **Contact bounce** to 0: a perfect button,
   *changes* grows by 1.

**Good to know**

- Pins 2 and 3 have *attachInterrupt*. Every pin can use a **pin-change interrupt** (`PCICR`,
  `PCMSK0` to `PCMSK2`), as many libraries do.
- `pulseIn` measures how long a pulse lasts, down to about 10 µs.
- The edges of a square wave or another pin arrive exactly on time. A voltage that rises or falls
  slowly is seen up to 20 µs late.
- `millis()`, `micros()` and `delay()` follow the chip's clock, exact to better than 0.1 %.

## 9.12 A graphic display: OLED over I2C or SPI

![The OLED example running: Hello from RoboSim and Seconds: 2 on the display, with its supply current and the number of lit pixels in the Inspector](images/arduino-oled-owner.png)

Under **Parts ▸ Outputs & displays** there are two versions of a 0.96" graphic display with 128 × 64
pixels and the SSD1306 controller. Everything the sketch sends is carried out as in the real
controller, so your code works on a real module too.

| Module | Wires to the Uno | Good to know |
|---|---|---|
| **OLED display 128×64 (I2C)** | GND, VCC → 5V, **SCL → A5**, **SDA → A4** | Only two signal wires, shared by many devices. Each device has an **address** (0x3C or 0x3D here). |
| **OLED display 128×64 (SPI)** | GND, VCC → 5V, **CLK → 13**, **MOSI → 11**, and CS, DC and RES on any pins (10, 9 and 8 in the example) | More wires, but up to 8 million bits a second instead of 400 000. **CS** LOW means "I am talking to you"; **DC** tells commands from pixels; **RES** resets the display. |

**Try it.** Open example 33, *Arduino: OLED text (I2C)*, and press **▶ Run**: the text appears and the
seconds count up. Select **DS1**: with *Seconds: 2* it shows **1.616 mA** and **322** *Pixels lit*. More
lit pixels need more current, as in a real OLED. Select **A1** to see the clock of the bus: **400 kHz**
on I2C, **8 MHz** on SPI (example 34).

**Your own text.** Example 33 comes with a sketch that needs no library. In the **Code** panel change
the text `"Hello from RoboSim"` (up to 19 letters) and press **Upload**:

![The same display after an upload: Robo is Fine, Seconds: 5](images/arduino-oled-text-owner.png)

**With a library.** Most projects use a library, and so does the sketch of example 34. The compile
server has **Adafruit SSD1306**, **Adafruit GFX** and **Adafruit BusIO** installed:

```cpp
#include <SPI.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
Adafruit_SSD1306 display(128, 64, &SPI, 9, 8, 10);  // DC, RES, CS

void setup() {
  display.begin(SSD1306_SWITCHCAPVCC);
  display.setTextColor(SSD1306_WHITE);
  display.println("Hello");
  display.drawCircle(100, 40, 10, SSD1306_WHITE);
  display.display();  // nothing is shown before this line
}
void loop() {}
```

The sketch of example 34 after adding one line, `display.drawCircle(100, 50, 10, SSD1306_WHITE);`, just
above `display.display();`:

![Example 34 with the added line: the text, Seconds: 12 and a circle at the lower right; SPI clock 8 MHz in the Inspector](images/arduino-oled-library-owner.png)

For the I2C module write `Adafruit_SSD1306 display(128, 64, &Wire, -1);` and
`display.begin(SSD1306_SWITCHCAPVCC, 0x3C);`. The library's own examples that ship with it work too,
also with "software SPI" on any pins (a little slower than real time).

**When the screen stays dark**, look in the **Console**. It says what to check:

| Console message (example) | What to do |
|---|---|
| *A1 calls 0x3C on I2C and nobody answers: DS1 is at 0x3D …* | Use the same address in the sketch and in the Inspector's **I2C address**. |
| *… SDA and SCL of DS1 are swapped …* | Exchange the two wires. |
| *A1's I2C lines are not HIGH …* | Something holds SDA or SCL LOW: remove that connection. |
| *A1 sends data over SPI and DS1 does not take it: wire CS of DS1 …* | Wire the pin it names (CS, DC, CLK or MOSI). |
| *… RES of DS1 is LOW, which holds it in reset …* | Wire RES to the pin the sketch uses for it. |
| *… wire VCC and GND of DS1* | The display needs 3 V to 5.5 V between VCC and GND. |

On I2C and SPI the bits are too fast to draw one by one, so an oscilloscope shows the bus lines at
rest while the chip's own I2C or SPI hardware sends.

## 9.13 A servo motor

![The servo example at 100 %: the arm at 180°, a pulse of 2.4 ms in the Inspector](images/arduino-servo-owner.png)

A hobby servo turns its arm to an angle and holds it there. It has three wires: **SIG** (the signal),
**V+** (5 V) and **GND**. The signal is a pulse 50 times a second, and its length is the angle:
0.544 ms is 0°, 1.472 ms is 90°, 2.4 ms is 180°.

**Try it.** Open example 15, *Arduino: Servo and knob*, and press **▶ Run**. With RV1 at 25 % the arm
turns to **45°**. Drag the slider: 0 % is **0°**, 100 % is **180°**. Select **M1** to see its angle, the
pulse it measures and its current: about **6 mA** at rest and about **160 mA** while it turns.

**With the Servo library.** The example's sketch uses Arduino's own library. Press **Upload** in the
**Code** panel to run it:

```cpp
#include <Servo.h>
Servo servo;
void setup() { servo.attach(9); }
void loop() {
  int value = analogRead(A0);               // 0 to 1023
  servo.write(map(value, 0, 1023, 0, 180));  // the same as an angle
  delay(15);
}
```

- Before the first pulse the arm stands at 90°. (A real servo stands where it was left.)
- **Time for 60°** in the Inspector is its speed, 0.12 s at 4.8 V; with more volts it turns faster.
  Below 3.5 V it does not move.
- The load on the arm is not part of the simulation yet. A real servo that pushes against something
  can draw more than 500 mA: give it its own 5 V supply and join the grounds.
- While a sketch uses the Servo library, `analogWrite` does not work on pins 9 and 10, as on a real Uno.

## 9.14 A text display: LCD 16×2

![The LCD example: Hello, RoboSim! and Seconds: 4](images/arduino-lcd-owner.png)

**Parts ▸ Outputs & displays ▸ LCD 16×2 (I2C)** shows two lines of 16 characters. The small I2C board on
its back needs only two signal wires: **SDA → A4** and **SCL → A5**, with **VCC → 5V** and **GND**.

**Try it.** Open example 16, *Arduino: LCD text (I2C)*, and press **▶ Run**. The display draws **21.5 mA**,
nearly all of it for its backlight.

**Your own text.** In the **Code** panel change the words in `lcd.print("Hello, RoboSim!")` (up to 16
characters) and press **Upload**:

![After an upload: My first LCD, Seconds: 4](images/arduino-lcd-text-owner.png)

The sketch uses the library **LiquidCrystal_I2C**: `lcd.init()`, `lcd.backlight()`,
`lcd.setCursor(column, line)` (both start at 0) and `lcd.print(…)`.

**An empty display** nearly always means a wrong address. Some of these displays answer at 0x27, others at
0x3F. The Console says which one it is:

![DS1 at 0x3F while the sketch calls 0x27: the display stays empty and the Console says so](images/arduino-lcd-address-owner.png)

## 9.15 Arduino libraries

A library is ready-made code for a motor, a display or a sensor. RoboSim has the common ones on its
compile server, so there is nothing to install.

Press **Libraries** in the bar of the **Code** panel (or **Ctrl+K**, *Arduino libraries…*). For each
library you see its version and licence, what it is for and what it does in the studio.

![The Libraries window: search, Add and Example](images/code-libraries-owner.png)

| Button | What it does |
|---|---|
| **+ Add** | Writes the library's `#include` lines into the sketch file you see, below those already there. **✓ Added** means the file has them. **Edit ▸ Undo** takes them out again. |
| **Example** | Opens a small project that uses the library, in a new tab. Your own project stays as it is. |

| Library | What for | In the studio |
|---|---|---|
| **Servo** | Hobby servos | Part *Servo motor* (9.13) |
| **ESP32Servo** | Hobby servos on an ESP32 | Part *Servo motor* (9.18) |
| **LiquidCrystal_I2C** | Text display with an I2C board | Part *LCD 16×2 (I2C)* (9.14) |
| **Adafruit SSD1306**, **Adafruit GFX** | OLED displays | Parts *OLED display* (9.12) |
| **Wire**, **SPI** | I2C and SPI devices | The displays; the example of *Wire* lists who is on the bus |
| **Bounce2** | Push buttons without bounces | Part *Push button* |
| **Stepper** | Stepper motors | Four LEDs show the steps; the motor is not a part yet |
| **RTClib** | Date and time | The clock made from *millis()*; clock chips are not parts yet |
| **DHT sensor library**, **DallasTemperature**, **OneWire** | Temperature and humidity sensors | *No part yet* |
| **LedControl**, **LiquidCrystal** | LED matrix, text display on six wires | *No part yet* |

**No part yet** means: the sketch compiles and runs, so you can prepare it for a real board, but nothing
in the circuit answers it.

These examples have no built-in program: **▶ Run** compiles and uploads the sketch first. Most of them write to
the **Serial Monitor** (Alt + 9). The example of **Wire** lists both displays on its bus, *Found a device at
0x27* and *0x3C*. The example of **Bounce2** counts each press once, although the contact bounces for 5 ms:

![The Bounce2 example after three presses: Presses 1, 2, 3 and the LED on](images/library-bounce2-owner.png)

## 9.16 The other boards: Nano and Mega 2560

Both are under **Parts ▸ Microcontroller boards**. A sketch that names its pins by number runs on all
three boards unchanged: examples 30, 35 and 36 are the same sketch on an Uno, a Nano and a Mega.

| | Uno R3 | Nano | Mega 2560 |
|---|---|---|---|
| Chip | ATmega328P | ATmega328P | ATmega2560 |
| Digital pins | 0–13 | 0–13 | 0–53 |
| Analog inputs | A0–A5 | A0–A7 | A0–A15 |
| PWM (`analogWrite`) | 3, 5, 6, 9, 10, 11 | 3, 5, 6, 9, 10, 11 | 2–13, 44–46 |
| `attachInterrupt` | 2, 3 | 2, 3 | 2, 3, 18–21 |
| I2C: SDA, SCL | A4, A5 | A4, A5 | **20, 21** |
| SPI: MOSI, MISO, SCK | 11, 12, 13 | 11, 12, 13 | **51, 50, 52** |
| Program memory, RAM | 32 KB, 2 KB | 32 KB, 2 KB | 256 KB, 8 KB |
| Built-in programs | all | all | *Blink*, *Button*, *Serial echo* |

**Verify** and **Upload** build the sketch for the board it belongs to, and all the libraries of 9.15 work
on each of them. When you move a circuit with an I2C or SPI display to a Mega, move those wires too.

**The Nano** plugs into the breadboard across the middle channel:

![The Nano on the breadboard, its USB socket to the left](images/arduino-nano-breadboard-owner.png)

- **A6** and **A7** are for `analogRead` only: they are no digital pins, as on the real chip.
- Both **GND** pins are one, and so are both **RST** pins.

**The Mega** has pins on all four sides of its symbol: 0–13 to the right as on the Uno, A0–A7 to the left,
A8–A15 and 14–21 above, 22–53 below.

![The button example on the Mega: 12.64 mA from pin 13 while the button is pressed](images/arduino-mega-owner.png)

The sketch of example 16 on a Mega, its text changed. The display's SDA goes to 20 and SCL to 21, here with
net labels:

![A text display on the Mega: Hello, Mega! and the I2C clock of 100 kHz](images/arduino-mega-lcd-owner.png)

- `Serial` goes to the Serial Monitor. `Serial1`, `Serial2` and `Serial3` work in the sketch, but what
  they send reaches nothing yet.
- Besides 5 V and 1.1 V (`INTERNAL1V1`) its analog reference can be 2.56 V (`INTERNAL2V56`).
- Wire it on the **Canvas**: it has more leads than the breadboard has columns.

## 9.17 The Raspberry Pi Pico: Python and C++

The **Raspberry Pi Pico** (**Parts ▸ Microcontroller boards**) is a small board with the RP2040 chip. It
runs **Python**: MicroPython 1.29.0, the same file you would copy onto a real Pico, is already on it. Nothing
has to be compiled, so it also works when the compile service does not. It also runs **Arduino sketches in
C++**; see *An Arduino sketch on the Pico* below.

![Blink on the Pico: its own LED and LED1 light together, GP15 at 3.067 V and 5.787 mA](images/pico-blink-owner.png)

**Try it.** Open example 37, *Raspberry Pi Pico: Blink in Python*, and press **▶ Run**. The green LED on the
board and LED1 blink, half a second on, half a second off.

### What is different from an Arduino

| | Raspberry Pi Pico | Arduino Uno |
|---|---|---|
| Language | Python, or C++ | C++ |
| Pins give | **3.3 V** | 5 V |
| Pin names | `Pin(15)` is **GP15** | `13`, `A0` |
| LED on the board | `Pin("LED")` | pin 13 |
| Analog inputs | GP26, GP27, GP28 (0 to 3.3 V) | A0–A5 (0 to 5 V) |
| PWM | every GP pin | six pins |
| Pull resistors | `Pin.PULL_UP` and `Pin.PULL_DOWN` | `INPUT_PULLUP` |

Its pins take **no 5 V**: a wire from **VBUS** (5 V from USB) to a GP pin would damage a real Pico, and the
Console says so. All pins together may give 50 mA.

### Your own program: main.py

1. Click the Pico. In the Inspector press **Write main.py** (or open **Code**, Alt + 8, and press **Create
   main.py**). It begins with the program the board has now.
2. Change it, for example `sleep(0.5)` to `sleep(0.1)`.
3. Press **Upload** (Alt + U). The files go to the board's disk and a running circuit starts again with
   them. If nothing runs, press **▶ Run**.

The line under the editor says what the board does: *A1 runs these files*, or *Edited since the start* when
the screen is newer than the board. **+** adds another file: `lamp.py` is used in main.py with
`import lamp`. The files are saved with the project.

**When there is a mistake**, Python stops the program and tells where. The line is marked in the editor
and listed under **Problems**, and the Console has a link to it:
*main.py:4: NameError: name 'speeed' isn't defined*.

![A mistake in main.py: the line is marked, Problems names it, and the prompt shows Python's own report](images/pico-error-owner.png)

### The >>> prompt

The **Serial Monitor** (Alt + 9) is connected to the board's USB port. It shows what `print()` writes and,
when no program runs, Python's prompt `>>>`. There you can try a line at once:

1. Press **Ctrl+C** (the button, or the keys in the message box). A running program stops with
   *KeyboardInterrupt* and `>>>` appears.
2. Type `6 * 7` and Enter: 42. Names of the stopped program still work: `led.on()`.
3. A line that ends with `:` begins a block; the prompt becomes `...` and is indented for you. An **empty
   line** ends the block and runs it.
4. **Ctrl+D** restarts MicroPython: main.py runs from the beginning.

![The prompt after Ctrl+C: reading the knob and setting the LED by hand to 10 %](images/pico-prompt-owner.png)

With **Program: No program: only the >>> prompt** the board starts without a main.py.

### Dimming and reading a voltage: PWM and ADC

Example 39, *Raspberry Pi Pico: Knob and dimmer*, has both:

- `ADC(Pin(26)).read_u16()` gives 0 to 65535 for 0 to 3.3 V. The Inspector shows **GP26 read_u16** and **GP26
  voltage**: at half way 32776 and 1.65 V, as the meter M1. (The chip has 4096 steps; MicroPython stretches
  them to 65535.)
- `PWM(Pin(15))` with `freq(1000)` and `duty_u16(32768)` switches GP15 a thousand times a second, on for half
  the time. The Inspector shows **duty_u16**, **PWM duty**, **frequency** and **average**; the Logic Analyzer
  draws the pulses.

![The knob at half way: 32776, 1.65 V on the meter, and GP15 as a 1 kHz square wave](images/pico-knob-owner.png)

### An Arduino sketch on the Pico (C++)

A Pico can have **both** programs in your project: its Python files and a sketch. The switch **Python | C++**
at the top of the Code panel shows one or the other; **Upload** puts the one you see on the board. The other
stays as it is.

1. Click the Pico and press **Write a sketch** in the Inspector, or choose **C++** in the Code panel. Press
   **Create sketch**: *Blink.ino* begins with the same blink as main.py.
2. Press **Upload**. The compile server builds it, which takes longer than for an Uno the first time; the same
   text again is ready at once. Then: *Uploaded: A1 runs this sketch*.
3. Press **▶ Run**.

![Blink in C++ on the Pico: 100 %, 3.067 V and 5.787 mA, the same as in Python](images/pico-sketch-owner.png)

A mistake is marked on its line, as for the Arduinos, and the board keeps the program it had:

![A missing semicolon: line 12 is marked, Problems names it, the old program runs on](images/pico-sketch-error-owner.png)

Back to Python: choose **Python** and press **Upload**. The sketch is still there when you return:

![Python runs on the board; the C++ side keeps Blink.ino](images/pico-sketch-python-owner.png)

Example 40, *Raspberry Pi Pico: Servo, in Python and in C++*, does the same task in both languages:

![Python turns the servo to 45°: a pulse of 1.008 ms every 20 ms on GP15](images/pico-servo-owner.png)

![The Arduino sketch does the same: the knob at 100 %, the arm at 180°, angle:180 on the Serial Monitor](images/pico-servo-sketch-owner.png)

**What is different in a sketch for the Pico:**

| | Raspberry Pi Pico | Arduino Uno |
|---|---|---|
| Pin numbers | `15` is **GP15**; `A0`, `A1`, `A2` are GP26, GP27, GP28 | `13`, `A0`–`A5` |
| `LED_BUILTIN` | the LED on the board, not pin 13 | pin 13 |
| `analogRead` | 0–1023 for 0–**3.3 V** | 0–1023 for 0–5 V |
| `analogWrite` | every pin, 1000 times a second | six pins, 490 or 980 |
| `attachInterrupt` | every pin | pins 2 and 3 |
| `Servo` | 0–180° is **1000–2000 µs**; write `servo.attach(15, 544, 2400)` for the whole turn | 544–2400 µs |
| `Serial` | USB, any speed | the speed must match |

- What `setup()` prints at once is **lost**: the computer has not found the USB port yet, as with a real Pico.
  Write `while (!Serial);` after `Serial.begin` to wait for it.
- All the libraries of 9.15 compile and run. Those for I2C and SPI (**Wire**, **SPI**, the displays) find
  nothing on the bus yet; the Libraries window says so.

### Good to know

- `print("value:", x)` also feeds the **Serial Plotter** when a line looks like `value:12,mV:34`.
- A file your program writes (`open("log.txt", "w")`) stays on the board's disk until **Stop**. **Reset
  board** keeps it.
- A loop without any `sleep` keeps the chip busy all the time and runs slower than real time here; a
  `sleep(0.01)` in the loop helps a real Pico too.
- On the breadboard the Pico sits across the channel, its USB socket to the left; eight of its pins are GND.

## 9.18 The ESP32

The **ESP32 DevKit** (**Parts ▸ Microcontroller boards**) is a small board with an ESP32, the chip of many
Wi-Fi projects. You program it in C++ like an Arduino, with sketches or blocks.

![Blink on the ESP32: the blue LED on the board and LED1 light together, GPIO 4 at 3.119 V and 6.006 mA](images/esp32-blink-owner.png)

**Try it.** Open example 41, *ESP32: Blink*, and press **▶ Run**. The blue LED on the board (GPIO 2) and LED1 on
GPIO 4 are on for half a second and off for half a second.

### What is different from an Arduino
| | ESP32 | Arduino Uno |
|---|---|---|
| Voltage of its pins | **3.3 V** | 5 V |
| Pin names | The GPIO number: `digitalWrite(4, HIGH)` switches the pin **IO4** | 0 to 13, A0 to A5 |
| Current of a pin | About 20 mA | 20 mA |
| Pull resistors | `INPUT_PULLUP` and `INPUT_PULLDOWN`, about 45 kΩ | `INPUT_PULLUP`, about 35 kΩ |
| `LED_BUILTIN` | GPIO 2, blue | 13 |
| Usual Serial speed | 115200: the Serial Monitor starts with it | 9600 |

![The button on GPIO 13: while SW1 is held, the pin is at 0 V and LED1 lights](images/esp32-button-owner.png)

### Your own sketch
1. Click the ESP32. In the Inspector press **Write a sketch** (or open **Code**, Alt + 8).
2. Write the sketch and press **Upload** (Alt + U). Errors are marked on their lines, as in 9.3.
3. Press **▶ Run**. The sketch and its program are saved with the project.

The status line says how large the program is *for the virtual ESP32*: a real board's program is larger.

### Pins that need care
Not every pin of an ESP32 can do everything. The **Console** says so when a circuit or a sketch gets it wrong:

| Pins | What is special | What the studio tells you |
|---|---|---|
| All | They take 3.3 V, **never 5 V** | *A1 pin IO34 is at 3.89 V: a real ESP32 allows 3.6 V at most …* Use a voltage divider. |
| **34, 35, 36, 39** | Can only read; no pull resistors | *A1 pin IO34 can only read …* · *A1 pin IO35 has no pull resistor …* |
| **6 to 11** | Belong to the board's own flash memory | *A1 pin IO6 belongs to the board's own flash memory …* |
| **0** | LOW at the start: the board waits for an upload | *A1 pin IO0 is LOW (0 V) when the board starts …* |
| **12** | HIGH at the start: most boards do not start | *A1 pin IO12 is HIGH (3.3 V) when the board starts …* |
| **1, 3** | Serial to the computer | Leave them free when the sketch uses `Serial`. |

Good pins to begin with: **4, 13, 16 to 19, 21 to 23, 25 to 27, 32, 33**.

**A 5 V signal.** Example 43, *ESP32: Reading a 5 V signal*, brings 5 V down with two resistors:
5 V × 2 kΩ ÷ (1 kΩ + 2 kΩ) = 3.33 V. Set R2 to 20 kΩ and the Console warns; set it to 500 Ω and the pin is at
1.67 V, neither HIGH nor LOW.

### PWM: you choose the frequency
On an ESP32 every output pin can do PWM, and the sketch says how:

```cpp
void setup() {
  ledcAttach(4, 5000, 8);  // GPIO 4, 5000 pulses a second, 8 bits = 256 steps
  ledcWrite(4, 64);        // HIGH for 64 of 256 parts: 25 %
}
```

![ledcWrite(4, 64) at 5 kHz: 50 µs HIGH in every 200 µs, and the average current of LED1](images/esp32-pwm-owner.png)

**Try it.** Open example 44, *ESP32: LED fade (PWM)*, press **▶ Run** and select **A1**: **IO4 PWM value** goes from 0
to 256 and back, **IO4 frequency** stays at **5 kHz**. Select **LED1**: **Average current** and **Brightness** are what a
meter and your eye see. *Current* is the value of this very moment, often 0 A.

| Function | What it does |
|---|---|
| `ledcAttach(pin, frequency, bits)` | Gives the pin PWM. More bits make finer steps: at 5 kHz at most 13 |
| `ledcWrite(pin, duty)` | 0 is always off, 2^bits (256 at 8 bits) always on |
| `ledcFade(pin, from, to, ms)` | Fades by itself, while the sketch goes on |
| `analogWrite(pin, 0…255)` | As on an Arduino, at 1 kHz; no `ledcAttach` needed |
| `tone(pin, frequency)`, `noTone(pin)` | A sound for the passive buzzer (9.9), one pin at a time |

| Console message (example) | What to do |
|---|---|
| *ledcAttach(4, 5000, 16) fails …: at 5000 Hz its 80 MHz clock can count at most 13 bits* | Fewer bits, or a lower frequency |
| *ledcWrite(4, …) does nothing: GPIO 4 has no PWM* | Call `ledcAttach` first. In old sketches the first number is a *channel*; now it is the pin |
| *digitalWrite(4, …) does nothing: GPIO 4 has PWM* | `analogWrite(4, 0)`, or `pinMode(4, OUTPUT)` first |
| *PWM at … Hz is too fast to follow edge by edge* | Above 100 kHz the studio draws a slower wave with the same duty: brightness and averages stay right |

Fast PWM into a **capacitor, a coil or a motor** runs much slower than real time; the status bar shows the speed.

### A servo motor
Open example 45, *ESP32: Servo sweep*, and press **▶ Run**: the arm turns from 0° to 180° and back.

![The servo sweep on the ESP32](images/esp32-servo.png)

- The red wire (**V+**) goes to **5V**. The signal wire is content with the 3.3 V of a pin.
- An ESP32 has its own library: `#include <ESP32Servo.h>` instead of `#include <Servo.h>`. The rest of the sketch stays as it
  is. The compiler says so when you forget it, and **blocks** choose the right one by themselves.
- Up to 16 servos, each on any output pin.

### Good to know
- On the breadboard the ESP32 leaves one free hole beside each pin, on both sides.
- What works today: digital pins, PWM, sound, servos, time, text and Serial. **Analog, touch, I2C, SPI, interrupts and Wi-Fi
  do not work yet**: the compiler says *not available on the virtual ESP32 yet*.
- Of the libraries (9.15), **ESP32Servo**, **Bounce2**, **Stepper** and **LiquidCrystal** work; the window marks the others.
- The simulation is right about what a sketch does, not about every microsecond of its computing. Waiting
  (`delay`) is exact.

![The ESP32 on the breadboard, with a free hole beside each pin](images/esp32-breadboard-owner.png)

## 9.19 Coding with blocks

With **blocks** you put a program together like a puzzle, without typing. The studio writes the Arduino C++ for
you, right beside them. It works on the Uno, the Nano, the Mega, the ESP32 and the Raspberry Pi Pico.

**Try it.** Open example 20, *Blocks: Blink*, and press **▶ Run**. Then open the **Code** panel (Alt + 8): there
are the blocks.

![The Blocks view: groups to the left, the program in the middle, its C++ to the right](images/blocks-repeat-owner.png)

### Your first program

1. Place a board and click it. In the Inspector press **Write a sketch**, then **Start with blocks**. (On a
   board that has a typed sketch, choose **Blocks** at the top of the Code panel.)
2. The program begins with a blinking LED. What is under **when the board starts** runs once; what is under **then
   again and again** runs for ever, from top to bottom.
3. Click a group to the left, for example **Pins**, and drag a block into the program. It snaps in where it
   fits. The shape tells: steps have a notch, round blocks are numbers, pointed ones are true or false.
4. Click a number or a menu in a block to change it.
5. Press **Upload** (Alt + U), then **▶ Run**.

![Blink from blocks running: 4.682 V on D13 and 12.64 mA through the LED](images/blocks-running-owner.png)

### The groups

| Group | What is in it |
|---|---|
| **Control** | wait, repeat, if … then, if … then … else, repeat while |
| **Pins** | the board's LED, switch a pin, button on a pin, is a pin on, dim a pin (PWM), read a pin (0–1023) |
| **Servo & sound** | turn a servo, play a note, play a tone, stop the sound |
| **Logic** | compare, and / or, not, on / off |
| **Numbers** | a number, + − × ÷, remainder, change from one range to another, random number, seconds since the start |
| **Variables** | a name for a number: make one with **New variable…**, then set it, change it, use it |
| **Serial** | write to the Serial Monitor; write a name and its number, a curve in the Serial Plotter |

### Good to know

| To do this | Do that |
|---|---|
| Take a block out | Drag it to the bin, or click it and press **Delete** |
| Copy one | Click it, **Ctrl + C**, **Ctrl + V** |
| Undo | **Ctrl + Z**: blocks, wires and parts have one history |
| More room | The arrows at the top right of the panel |
| Use the keyboard | Arrow keys go from block to block and into its fields, **Enter** opens a field, **Delete** removes a block, **T** goes to the groups |

- A block that hangs on nothing looks faded and does nothing.
- The pin menus show only pins that can do it: for *dim*, those with PWM.
- **A button needs no resistor**: the block switches the pin's own pull-up on. Wire the button from the pin to
  GND.
- 5 ÷ 2 is 2.5, and 300 × 200 is 60 000. (In plain Arduino code both would go wrong.)

### When something is wrong

A **yellow sign** on a block means there is a hint. It stands in words under the blocks; a click there shows the
block, and a click on the sign shows the words. For example, on an Uno a servo takes the timer that dims
pins 9 and 10. An error of the compiler stands on its block too; a click in the list under the blocks leads
there.

![A hint: the yellow sign on the block, its words in the bubble and under the blocks](images/blocks-hint-owner.png)

### From blocks to C++

**C++** at the top of the panel shows the whole code. The blocks write it, so you cannot type in it. With **Edit
as C++** it becomes an ordinary sketch. That is one way only: typed code does not become blocks. **Undo** brings
them back.

![The C++ side of a program made of blocks, with Edit as C++](images/blocks-code-owner.png)

## 9.20 Watching the pins: the Logic Analyzer

![The Logic Analyzer with the knob at 25 %: D9 is HIGH for a quarter of each period](images/logic-analyzer-owner.png)

A program switches its pins faster than you can see. The **Logic Analyzer** (tab **Logic** under the canvas,
or **Alt + L**) draws the level of each pin over time: up is HIGH, down is LOW. The board records every
change by itself, to the clock cycle (62.5 ns), whether or not the panel is open.

**Try it.** Open example 13, *Arduino: Potentiometer (analogRead)*, open **Logic** and press **▶ Run**. Move
the knob and watch **D9**: the frequency stays 490.2 Hz, the HIGH part gets wider or narrower. At 25 % the
row says **490.2 Hz · 25.1 %**, at 100 % just **HIGH**.

### The timeline

The pins your program uses get a line by themselves. To the right of each line stand its **frequency** and
how much of the time it is HIGH (its **duty**), measured over the periods on screen.

| To do this | Do that |
|---|---|
| Measure one pulse | Point at it. Below the lines you read, for example, *D9 HIGH for 512 µs · period 2.04 ms · 490.2 Hz · 25.1 % HIGH*. |
| Measure between two moments | Click for cursor **A**, **Shift + click** for cursor **B**. Close to a change they jump exactly onto it. The bar shows the time between them and the frequency that makes: *A–B 2.04 ms · 490.2 Hz*. **✕** removes them. |
| Zoom | Mouse wheel, the two magnifiers, or **+** and **−** |
| Move in time | Drag sideways, **Shift + wheel**, or the arrow keys |
| Hold the picture still | The pause button in the panel's own bar. The program runs on and is still recorded. Press it again (or **End**) to follow live. |

Changes closer together than the screen can show are drawn as a shaded band: zoom in to see them.

### Step by step

![Stopped at a change: D9 went HIGH, cursors A and B mark this change and the one before](images/logic-step.png)

The button **▷|** in the panel's bar (or **N** in the timeline) runs the program **to the next change** of a
pin on the timeline and pauses exactly there. The circuit stands still at that moment too, so you can look
at every voltage. The status says what happened, for example *D9 went HIGH at 1.234568 s*, and the cursors
mark this change and the one before: **A–B** is the length of the last pulse. **▶ Run** goes on from there.

- Only the pins on the timeline stop it. Take away the others under **Pins**.
- If nothing changes for 5 s, it pauses and the Console says so. A program waiting for a button does that.
- **Step** at the top of the window goes on by exactly 1 ms instead.

### All pins at once

![The Pins view: D1 and D9 are outputs, the others inputs](images/logic-pins-owner.png)

**Pins** shows every pin as it is now: **IN**, **PULL-UP** or **OUT**, and HIGH, LOW or the frequency. Click
a pin to put it on the timeline or take it off; **Pins in use** goes back to the automatic choice.

### Good to know

- **D1** shows no data bits: read them in the Serial Monitor. The pins of the I2C and SPI ports stay flat as
  well while their hardware works.
- An analog pin shows what `digitalRead` would give, not its voltage: use a multimeter or the oscilloscope.
- After **Stop** the recording stays until the next Run. At fast PWM about the last 25 s are kept.

## 9.21 Pin warnings

While the circuit runs, RoboSim checks every pin against the datasheet of the board's chip and writes a line
in the **Console** the first time something is wrong (once per run; **■ Stop** and **▶ Run** check
afresh):

| Console message (example) | What it means | What to do |
|---|---|---|
| *A1 pin D13 supplies 23.6 mA: more than the 20 mA a pin should carry for long (40 mA damages it). Use a larger resistor.* | Works, but the chip runs hot over time. | A larger series resistor (220 Ω for an LED). |
| *A1 pin D13 supplies 63.4 mA: above its 40 mA absolute maximum. A real ATmega328P would be damaged …* (in red) | A real board would be damaged. | Add a series resistor; never wire an LED or a motor straight to a pin. |
| *A1: pins … together carry … above the 100 mA the ATmega328P allows.* | Too many loads on one group of pins (or more than 200 mA on all pins). | Drive fewer loads at once, or switch them with transistors. |
| *A1 pin D2 is driven above 5 V (…): its protection diode carries … mA.* | A higher voltage reaches the pin through a resistor. | Keep that current under 1 mA: a larger resistor, or a voltage divider. |
| *A1 pin D2 is at 2.4 V, between 1.5 V and 3 V: a real chip may read it as HIGH or LOW.* | The input voltage is neither clearly HIGH nor clearly LOW (warned after 0.1 s there). Not shown for a pin the sketch reads with `analogRead`. | Pull it clearly towards 0 V or 5 V. |
| *A1 pin IO34 is at 3.89 V: a real ESP32 allows 3.6 V at most.* | Too much voltage for a 3.3 V board (ESP32, Pico). | A voltage divider, for example 1 kΩ and 2 kΩ. |
| *The GND (0 V) pin of A1 is not connected to anything.* (as soon as you draw it) | The board's GND joins nothing: no current can flow back into the board, so its pins drive nothing while it runs (an LED stays dark, the pins' wires show 0 V). | Wire the board's GND to your circuit's ground. |

## 9.22 What the boards do not do yet

A display, or anything else on I2C, SPI or a second serial port, does not answer a Raspberry Pi Pico yet, and
`_thread` (its second core) does not work. The ESP32 has digital pins, PWM and Serial so far (9.18).

Only the libraries of 9.15 can be used; you cannot install others yet. Code of your own can go in extra
files of the sketch (9.3). An input pin wired to nothing
reads LOW (a real one picks up noise). On the breadboard the Uno and the Mega are shown as rows of leads
for now.

# 10. If something goes wrong

RoboSim Studio tries hard never to leave you with a blank or frozen page.

| What you see | What it means | What to do |
|---|---|---|
| **A panel says "The … panel stopped working"** | Only that panel failed. The rest of the studio and your project are fine. | Click **Try again** in the panel. |
| **"The studio stopped working"** | The studio itself failed. Your projects are saved in this browser. | Click **Try again**, or **Reload the studio** (your projects open again; changes from the last second may be missing). |
| **"Something went wrong"** | Another page failed. | **Try again**, or go to the **Home page**. |
| **"Page not found"** | The address does not exist (for example a mistyped link). | **Open the studio** or go to the **Home page**. |

![The studio's error screen](images/studio-error.png)

Every error screen has **Report a problem**, which opens a new issue on GitHub. If the screen shows
an **Error code**, include it in your report. The studio never shows or sends technical details
about your computer or your projects.

# Coming soon

These parts of the manual will be written as each feature is finished:

- One chapter for each of the 10 labs

# Version history of this manual

| Version | Date | Changes |
|---|---|---|
| 0.0.0 | 2026-11-21 | First edition: about RoboSim Studio, requirements, home page preview. |
| 0.0.0 · Day 05 | 2026-11-22 | New logo on the home page; chapters on themes, engineering number fields and the workspace (panels, toolbar, inspector). |
| 0.0.0 · Day 06 | 2026-11-22 | New chapter 7, the studio workspace: docking panels, saved layout, menus, project tabs, status bar, Low-end mode, command palette and keyboard shortcuts. Home page links to the studio. |
| 0.0.0 · Day 07 | 2026-11-23 | New section 7.4: project name in the Inspector, Undo / Redo (Edit menu, Ctrl + Z, Ctrl + Y). Shortcut table updated. |
| 0.0.0 · Day 08 | 2026-11-23 | New section 7.5: automatic saving, Recent projects, `.rsim` export / import and share links. Sections 7.6–7.8 renumbered; Alt + O added. |
| 0.0.0 · Day 09 | 2026-11-24 | New section 7.6: running a simulation (Run / Pause, Step, Stop, speed, live values, "Behind"). Sections 7.7–7.9 renumbered; simulation shortcuts added. |
| 0.0.0 · Day 10 | 2026-11-24 | Chapter 3 rewritten for the new home page; automatic Low-end mode and **System information** (7.7); Delete closes a project tab; new chapter 8, *If something goes wrong*. |
| 0.0.1 | 2026-11-24 | **First public release (v0.0.1).** Version numbers updated throughout; no other changes. |
| 0.0.1 · Day 12 | 2026-11-24 | New chapter 8, *Drawing a schematic*: zoom and pan, placing parts, selecting and editing, the Inspector, IEC / ANSI symbols and units. Canvas, Inspector and pointer position updated in chapter 7; *If something goes wrong* is now chapter 9. |
| 0.0.1 · Day 13 | 2026-11-25 | New sections 8.6–8.8: wires (wire tool, what connects), moving and editing wires (wires follow parts, the wire's net in the Inspector), net labels, copy / paste / duplicate. |
| 0.0.1 · Day 15 | 2026-11-26 | New section 8.9: live DC results — voltage tags on wires, voltage / current / power in the Inspector, the DC chip, warnings (power rating, loose pins) and problems with what to do, SPICE signs, switch and potentiometer notes, View → Show DC results. |
| 0.0.1 · Day 14 | 2026-11-26 | Section 8.2 rewritten: the **Parts** panel (search, search by value, drag and drop, Add part, recently used) and the list of parts, with the new potentiometer and switch. Section 8.4: every property in the Inspector, editing several parts at once. Tool palette, window parts and shortcuts (Alt + 5, A) updated. |
| 0.0.1 · Day 16 | 2026-11-26 | Section 8.9: a part not connected to ground is now left out (warning, "Not grounded") instead of stopping the whole circuit; new warnings for short circuits, short-circuited parts and parts with no wire; rings on problem pins and highlight on pointing at a message; clearer wording when a circuit cannot be solved; two new screenshots. |
| 0.0.1 · Day 17 | 2026-11-30 | New section 8.10: diodes (1N4148, 1N4007), Zener diode and LED — how they behave, choosing an LED resistor, the LED glow and brightness, burn-out warnings; four new parts in the parts table (8.2); two new screenshots. |
| 0.0.1 · Day 20 | 2026-12-02 | New section 8.13: the function generator (waveforms, edges, DC average, Run speed) and the oscilloscope (inputs and COM, the Oscilloscope panel, time / volts per division, trigger, Auto / Normal / Single), with the RC and square-wave examples; two parts in the parts table (8.2); shortcut Alt + 6; screenshots updated for the new tab; two new screenshots from the owner's own test. |
| 0.0.1 · Day 21 | 2026-12-04 | New section 8.14: interactive parts — on-canvas controls (toggle, press pad, sliders with mouse, wheel and keyboard), live changes while Run plays without a restart, undo of a whole gesture; new parts push button (NO / NC), LDR and NTC thermistor in the parts table (8.2); four new screenshots from the owner's own test. |
| 0.0.1 · Day 19 | 2026-12-02 | New section 8.12: the multimeter (V, A, Ω, display and OL, no ground needed, warnings for wrong use, internal resistances) and current-flow dots (View → Show current flow); multimeter in the parts table (8.2); four new screenshots (one from the owner's own test). |
| 0.0.1 · Day 23 | 2026-12-10 | New section 8.16: output devices — DC motor (speed, shaft load, rpm on the canvas), active buzzer (sound while Run plays, View ▸ Play buzzer sound), relay (pull-in / drop-out, flyback diode), 7-segment display and RGB LED; five parts in the parts table (8.2); five screenshots from the owner's own test (PWM speed control example). Section 8.14: on-canvas controls can be dragged by their grip. |
| 0.0.1 · Day 27 | 2026-12-13 | New section 8.20: pin names on hover (both views), wire colours, datasheet links, the breadboard zoom bar (typable %, F / + / − keys); the breadboard parts have soft shading (off in Low-end mode); five screenshots from the owner's own test. |
| 0.0.1 · Day 28 | 2026-12-14 | New section 8.21: **File ▸ Export SPICE netlist**, and the **Analysis** panel: DC sweep and AC · Bode plot (gain, phase, −3 dB points, values under the pointer), checked against ngspice; screenshots from the owner's own test. Section 7: a long project name shows in full when you point at its tab. |
| 0.0.1 · Day 26 | 2026-12-13 | New section 8.19: keeping the schematic and the breadboard in step — ratsnest lines (to build, to draw, conflicts), a click adds the jumper or draws the wire, the sync status, the tray order, seeing a whole net in both views; 8.18: Shift + Delete takes a part off the breadboard only; four screenshots from the owner's own test (including a conflict). Maximize / Restore now give the keyboard back to the panel, so **F** fits at once. |
| 0.0.1 · Day 25 | 2026-12-12 | New section 8.18: the breadboard view — the board and its strips, placing, moving and turning parts, jumper wires and colours, lead rings, the voltage tag on hover, lit LEDs; Alt + 7 in the shortcuts (7.9); three screenshots from the owner's own test. |
| 0.0.1 · Day 24 | 2026-12-12 | New section 8.17: power parts — battery (internal resistance, time to empty), 7805 and AMS1117-3.3 regulators (dropout warning, heat), fuse (blows in Run and is drawn broken, DC warnings); four parts in the parts table (8.2); four screenshots from the owner's own test (3.3 V rail, weak battery, fused rail). |
| 0.0.1 · Day 18 | 2026-11-30 | New section 8.11: running a circuit in time — Run, the automatic time scale, Pause / Step / Stop, restarting after a change, capacitors and inductors, the RC example; capacitor and inductor in the parts table (8.2); 7.6 updated (Run plays the circuit); one new screenshot. |
| 0.0.1 · Day 22 | 2026-12-08 | New section 8.15: transistors (2N3904, 2N3906), MOSFETs (2N7000, BS250) and op-amps (ideal, LM358-type) — pins, Inspector values, the transistor switch and the gain-11 amplifier, hFE, output limits, slew rate and warnings; six parts in the parts table (8.2); three new screenshots from the owner's own test. Section 8.6: a wire joins another wire only where you click on it. |
| 0.0.1 · Day 29 | 2026-12-15 | New section 8.22: **File ▸ Export schematic image…** (SVG or PNG; theme, transparent background, IEC / ANSI symbols, 150 / 300 / 600 dpi, live preview, remembered choices) and **File ▸ Export bill of materials** (CSV); four screenshots from the owner’s own test. |
| 0.0.1 · Day 30 | 2026-12-16 | New section 8.23: the **Examples** window (15 checked example circuits, search, levels, opens a copy), project **notes** in Inspector ▸ Project, example links (`/studio#example=…`); six screenshots from the owner’s own test. |
| 0.0.1 · Day 31 | 2026-12-16 | Section 2.1: supported browser versions and the notice in older browsers. Section 7.7: **View → Show frame rate** in the status bar; Low-end mode no longer trusts Brave's made-up memory size. New section 7.10, *Speed on slower computers*. |
| 0.1.0 | 2026-12-16 | **Release v0.1.0 (Phase 1 — Circuit Lab).** Section 2.2: the public website and the Docs page; chapter 3 updated for the new home page (Docs link, release line, Circuit Lab available); new home-page screenshot; version numbers updated. |
| 0.1.1 | 2026-12-16 | 7.1: the studio logo goes to the home page; **Help → Home page** and **Help → Documentation**. |
| 0.1.1 · Day 34 | 2026-12-17 | New chapter 9, **Microcontroller Lab: the Arduino Uno** (placing and wiring the board, the built-in Blink, loading a compiled .hex, Reset board, the Speed readout); screenshot from the owner’s own test. 7.6: **Speed NN %** in the status bar. *If something goes wrong* is now chapter 10. |
| 0.1.1 · Day 35 | 2026-12-18 | Chapter 9: the pins' real limits (9.1), the built-in **Button** program (9.2), new **9.5 Reading a button** with the owner's screenshot and **9.6 Pin warnings**; example 14 *Arduino: button and LED* (16 examples). |
| 0.1.1 · Day 36 | 2026-12-19 | 9.3 (now 9.4): Arduino sketches (.ino) compiled by the compile service, errors with file:line:column, owner screenshot. |
| 0.1.1 · Day 37 | 2026-12-20 | New **9.3 Writing a sketch: the Code panel** (editor, file tabs, Verify / Upload, error marks, Problems, Console links); program *Sketch (Code panel)* (9.2); sections 9.4–9.8 renumbered; example 8 *Arduino: Blink* (17 examples). |
| 0.1.1 · Day 38 | 2026-12-21 | New **9.6 Talking to the board: Serial Monitor and Serial Plotter**; programs *Serial echo* and *Serial plotter* (9.2); sections 9.7–9.9 renumbered; examples 9 *Arduino: Serial Monitor* and 10 *Arduino: Serial Plotter* (19 examples). |
| 0.1.1 · Day 39 | 2026-12-22 | New **9.8 Dimming and speed: PWM (analogWrite)** (the pins and their frequencies, glow and meter show the average, Inspector rows *analogWrite*, *PWM duty*, *frequency*, *average*; motor speed) and **9.9 Sound: tone() and the passive buzzer**; programs *Fade* and *Melody* (9.2); new part *Buzzer (passive)*; sections 9.10–9.11 renumbered; examples 11 *LED fade (PWM)*, 12 *Melody (tone)* and 20 *Motor speed (PWM)* (22 examples). |
| 0.1.1 · Day 40 | 2026-12-23 | New **9.10 Reading a voltage: analogRead** (Inspector rows, the potentiometer and night-light examples, *analogReference* and the AREF pin with its warnings; two owner screenshots); programs *Potentiometer* and *Night light* (9.2); sections 9.11–9.12 renumbered; examples 13 *Potentiometer (analogRead)* and 14 *Night light (LDR)* (24 examples). |
| 0.1.1 · Day 41 | 2026-12-26 | New **9.11 Catching short events: attachInterrupt** (interrupts, debouncing, *pulseIn*); push buttons have **Contact bounce** (8.14); program *Button interrupt* (9.2); sections 9.12–9.13 renumbered; example 22 *Button interrupt (debounce)* (25 examples). |
| 0.1.1 · Day 42 | 2026-12-27 | New **9.12 A graphic display: OLED over I2C or SPI** (two new parts, the Adafruit display library, what the Console says when the screen stays dark; three owner screenshots); progress in percent while compiling (9.3); programs *OLED text* over I2C and SPI (9.2); sections 9.13–9.14 renumbered; examples 24 *OLED text (I2C)* and 25 *OLED with a library (SPI)* (27 examples). |
| 0.1.1 · Day 43 | 2026-12-27 | New **9.13 A servo motor**, **9.14 A text display: LCD 16×2** and **9.15 Arduino libraries** (the Libraries window, fourteen libraries, their examples; owner screenshots); two new parts (8.2); programs *Servo knob* and *LCD text* (9.2); sections 9.16–9.17 renumbered; examples 15 *Servo and knob* and 16 *LCD text (I2C)*, later ones moved by two (29 examples). |
| 0.1.1 · Day 44 | 2026-12-28 | New **9.16 The other boards: Nano and Mega 2560** (what differs, the Nano on the breadboard, the Mega's pins; owner screenshots); two new parts (8.2); chapter 9 renamed; Verify and Upload for each board; sections 9.17–9.18 renumbered; examples 28 *Arduino Nano* and 29 *Arduino Mega 2560*, the op-amp examples are now 30 and 31 (31 examples). |
| 0.1.1 · Day 45 | 2026-12-29 | New **9.17 Watching the pins: the Logic Analyzer** (timeline, measuring, cursors, stepping from change to change, all pins; owner screenshots); Alt + L; sections 9.18–9.19 renumbered. |
| 0.1.1 · Day 46 | 2026-12-30 | New **9.17 The Raspberry Pi Pico: Python on a board** (main.py in the Code panel, the >>> prompt, PWM and ADC; owner screenshots); new part (8.2); examples 30 to 32, the op-amp examples are now 33 and 34 (34 examples); sections 9.18–9.20 renumbered. |
| 0.1.1 · Day 47 | 2026-12-31 | 9.17 is now **The Raspberry Pi Pico: Python and C++**: Arduino sketches on the Pico, the switch *Python \| C++*, what differs from an Uno (owner screenshots); example 33 *Servo, in Python and in C++*, the op-amp examples are now 34 and 35 (35 examples). |
| 0.1.1 · Day 48 | 2026-12-31 | New **9.18 Coding with blocks** (the groups, hints on the blocks, from blocks to C++; owner screenshots); examples 17 to 20 are made of blocks, later ones moved by four (39 examples); sections 9.19–9.21 renumbered. |
| 0.1.1 · Day 49 | 2026-12-31 | Six new examples in 8.23: 17 *Traffic light*, 18 *Colour mixer*, 19 *Temperature alarm*, 41 *Counter*, 42 *Reaction game*, 43 *Staircase light*; the others moved (45 examples; owner screenshots). 9.3: **Run uploads for you, the first time**. A relay's unused NC or NO contact is no longer reported as not connected. |
| 0.2.0 | 2026-12-31 | Release v0.2.0, the **Microcontroller Lab**. 9.3: what leaves your computer when you compile. 8.23: the *Staircase light* running (owner screenshot). |
| 0.2.0 · Day 53 | 2027-01-02 | New **9.18 The ESP32** (what differs from an Arduino, your own sketch, pins that need care; owner screenshots); new part (8.2); examples 41 to 43, the later ones moved by three (48 examples); sections 9.19–9.22 renumbered. 9.21: a warning for too much voltage on a 3.3 V board. |
| 0.2.0 · Day 54 | 2027-01-03 | 9.18 The ESP32: **PWM: you choose the frequency** (`ledcAttach`, `ledcWrite`, `analogWrite`, `tone`, what the Console says) and **A servo motor** (`ESP32Servo`); examples 44 and 45, the later ones moved by two (50 examples). 9.8: an LED's brightness and average current in the Inspector. 9.15: ESP32Servo. |
