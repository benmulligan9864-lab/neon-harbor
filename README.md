# Neon Harbor

A small browser-based 3D cyberpunk city-building toy. You stack blocks on an irregular grid floating over a dark, reflective sea, and the city adds the detail for you. Built with Three.js. There is no build step.

## Run locally

ES modules need an HTTP server. Opening the file directly won't work.

```bash
python3 -m http.server 5173
```

Then open http://localhost:5173. `npm run dev` runs the same server.

## Controls

| Input | Action |
| --- | --- |
| Left-click water or a block face | Build (on top of a roof, or beside a wall) |
| Right-click a block | Demolish |
| Drag / right-drag / wheel | Orbit / pan / zoom |
| `1`–`4` or the bottom palette | District: Kabuki Slums, Japantown, Corpo Plaza, Watson Industrial |
| `T` | Cycle time of day (Midnight Rain, Toxic Sunset, Overcast Noon) |
| `M` | Ambient synth and rain audio |
| `H` | Hide HUD (photo mode) |

Your city saves to `localStorage` automatically.

## How it works

- **`src/grid.js`**: builds the Townscaper-style organic grid. It starts with a hex lattice, splits it into triangles, merges random pairs into quads, subdivides everything into quads, then relaxes each quad toward a square.
- **`src/builder.js`**: city state and the adjacency rules. Each block checks its neighbours above, below and on the same level. Walls appear only on exposed sides. Roofs appear only on top-most blocks. Ground blocks get seawalls. Floating blocks become skybridges (two or more side neighbours) or supported overhangs.
- **`src/props.js`**: per-district detail. This covers windows, shopfronts, vending machines, noodle stalls, steam vents, pipes, AC units, fire escapes, balconies, kanji signs, pagoda roofs, water tanks, dishes, helipads, spires, gardens, cherry-blossom holograms and tangled cables.
- **`src/atmosphere.js`**: the reflective water shader, gradient sky, GPU rain, steam particles, instanced flying AVs and time-of-day presets.
- **`src/audio.js`**: Web Audio synthesis for the build clunk, the demolish hiss, the ambient drone/pad and the rain bed. There are no audio files.

For performance, the whole city is merged into seven draw calls, one per material, and rebuilt on each edit. Flying cars use `InstancedMesh`. Rain and steam are animated entirely in shaders.
