HYDRO HOME DESIGNER — iPad PWA V2

This version is designed to run in Safari as an installable Progressive Web App.
No Mac, Xcode, Swift Playgrounds, or Apple app signing is required.

FILES
- index.html        app shell
- styles.css        iPad layout and touch-canvas styling
- app.js            room/plumbing drawing + hydraulic model
- manifest.webmanifest
- sw.js             offline cache
- icons/            Home Screen icons

IMPORTANT
For Add to Home Screen + offline/PWA behavior, the folder must be hosted on an HTTPS website.
Opening index.html directly from the Files app is not equivalent to hosting it.

EASIEST IPAD WORKFLOW
1. Upload this folder to any static HTTPS host (GitHub Pages is a good free option).
2. Open the hosted URL in Safari.
3. Safari Share button -> Add to Home Screen.
4. Launch Hydro Home Designer from the Home Screen.

TOUCH DESIGN
The canvas uses Pointer Events and CSS touch-action:none. Finger and Apple Pencil drawing are owned by the canvas rather than Safari page scrolling.

V2 FEATURES
- Freehand room footprint drawing
- Finger / Apple Pencil plumbing drawing
- 2D and pseudo-3D views
- Multiple pipe runs with diameter, flow, and elevation
- Drag/tap component placement
- Select and move installed parts
- Reservoir, pump, intake strainer, filter, UV-C, valves, check valve, unions, overflow, vent, gauge, flow meter, reducer, tee, manifold, drain, bypass
- Darcy-Weisbach conceptual friction calculation
- Static head distinction for open waterfall vs flooded closed loop
- Simplified pump curve / operating-flow estimate
- Stability checklist
- Local save to browser storage
- JSON project export/import
- Offline cache after installation

ENGINEERING WARNING
This app is a learning/design sandbox. Do not use its calculations as the sole basis for a real installed hydraulic system.
