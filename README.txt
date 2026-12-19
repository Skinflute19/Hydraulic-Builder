HYDRO BUILDER 3D — V3.1 iPAD HOTFIX

Fixes:
- Browser-resolvable Three.js import map for GitHub Pages/Safari.
- iPad touch UI no longer selects text on taps/long-presses.
- Service-worker cache bumped so the broken V3 build is replaced.
- Startup diagnostic appears if the 3D engine fails to load.

HYDRO BUILDER 3D — V3

This is the game-style rebuild.

RUN IT
1. Replace the files in your GitHub Pages repository with this folder's contents.
2. Keep index.html at the repository root.
3. Make sure the icons folder is uploaded too.
4. GitHub Pages: main branch / (root).
5. Open your GitHub Pages URL in Safari.
6. Share -> Add to Home Screen.

IMPORTANT
- First launch requires internet because Three.js is loaded from jsDelivr.
- After successful loading, the service worker attempts to cache resources for later use.
- The hydraulic calculations are conceptual/educational and are NOT engineering certification.

CONTROLS
ROOM: finger/Pencil freehand floor-plan drawing, automatically extruded into walls.
PIPE: draw a pipe route at the selected elevation. Use the height HUD to move between floor/wall/ceiling.
PARTS: open the game-style parts inventory. Drag parts into the 3D scene, or tap a part then tap the scene.
INSPECT: orbit/pan/zoom the camera and tap placed equipment to edit it.
TEST: run the hydraulic concept check and view warnings/scores.

CAMERA
- Inspect mode: one-finger orbit, two-finger pinch zoom/pan.
- Build modes: drawing owns the touch gesture so the page never scrolls.
