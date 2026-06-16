# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

A browser-based interactive 3x3 Rubik's Cube simulator. No build system, bundler, or package manager — plain HTML/CSS/JS served directly. Open `index.html` in a browser to run.

## Architecture

All source files are self-contained IIFEs that share state through `window.RubiksCube` (aliased as `RC` internally). **Load order matters** — scripts are loaded in sequence via `<script>` tags in `index.html`:

1. **Vendor** (no imports, provide globals):
   - `three.min.js` — THREE namespace
   - `tween.umd.js` — TWEEN namespace
   - `OrbitControls.js` — THREE.OrbitControls
   - `RoundedBoxGeometry.js` — THREE.RoundedBoxGeometry
2. **App modules** (depend on prior scripts):
   - `src/scene.js` — Scene, camera, renderer, lights, OrbitControls, animation loop. Exports `RC.scene`, `RC.camera`, `RC.renderer`, `RC.controls`, `RC.animate`.
   - `src/cube.js` — Creates 27 cubies (THREE.Group) with rounded bodies and canvas-textured stickers. Exports `RC.cubies`, `RC.interactiveMeshes`, palette constants.
   - `src/interaction.js` — Pointer-based face dragging with raycasting, gesture recognition (projects 3D axes to screen to match drag direction), pivot-based layer rotation, snap-to-90° on release. Exports `RC.rotateLayer`, `RC.initInteraction`, busy state accessors.
   - `src/controls.js` — Scramble (24 random non-consecutive-axis moves) and Reset buttons. Exports `RC.initControls`, `RC.updateButtons`.
   - `src/main.js` — Entry point. Calls `RC.initInteraction()`, `RC.initControls()`, `RC.animate()`.

### Key mechanic: pivot-based layer rotation

Layer turns work by creating a temporary `THREE.Object3D` pivot, calling `pivot.attach(cubie)` for all cubies in the layer (preserving world transforms), rotating the pivot, then `scene.attach(cubie)` to bake the result back. After each turn, `cleanCubieTransforms()` snaps all positions/rotations to integer/90° multiples to prevent floating-point drift.

## Running

Open `index.html` directly in a browser. No server required (no ES modules, no fetch-based imports).

## Conventions

- ES5 syntax throughout (`var`, no arrow functions, no template literals) for maximum compatibility
- Each module file is one IIFE: `(function () { ... })();`
- Shared state via `window.RubiksCube` namespace, not ES modules
- Sticker textures are generated procedurally via Canvas2D (gradients, rounded rects) then used as `THREE.CanvasTexture`
- OrbitControls: left-click reserved for cube interaction; right-click orbits camera; scroll zooms; two-finger touch for orbit+zoom on mobile
