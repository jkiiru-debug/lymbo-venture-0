# Kinetix Engineering Studio

A full-stack engineering workspace for **Mechanical**, **Structural**, and **Product Design** combining parametric 3D CAD, 2D sketching, deterministic engineering calculations, FEA simulation, DFM checks, BIM/IFC coordination, and traceable AI assistance.

## Key Capabilities

- **Guided 6-Stage Workflow & Discipline Presets**: Step smoothly from *Setup & Specs* → *Sketch & Parameters* → *Calculations & Checks* → *Simulation & Alternatives* → *Manufacturing & Standards* → *Export & Revision* with 9 starter templates across Mechanical, Structural, and Product Design.
- **Interactive 3D CAD Viewport & 2D Sketch Studio**: Orbit/pan/zoom Three.js viewport with `RoomEnvironment` PBR materials, Section Cut Planes (X/Y/Z), Exploded Assembly View, Interference Highlights, Stress Heatmap mode, and Design-History Timeline Playback.
- **Deterministic Engineering Kernel**: Closed-form stress, deflection, buckling, torsion, Lewis gear bending, snap-fit strain, interference clearance, 21-node beam/modal simulation, bounded mass optimizer, and DFM rules—kept strictly separate from AI text generation.
- **CAD & BIM Exports**: Generate and download `.step` (ISO-10303-21), `.iges`, binary `.glb` (glTF 2.0), `.ifc` (IFC4), and `.json` specification bundles.
- **Traceable Provenance**: Every output displays its source (`Deterministic Calc`, `CAD / Interference`, `Simulation`, `Standards / Material Table`, `Uploaded Document`, `Web Research`, or `AI Suggestion`) alongside plain-language takeaways and *"What this means"* explanations.

## Local Development

1. Copy `.env.example` to `.env` (leave `ADMIN_INITIAL_PASSWORD` blank to use the inline first-run admin setup form, and optionally add `GEMINI_API_KEY` for server-side AI Assistant & Web Research grounding).
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start the full-stack dev server on port 3000:
   ```bash
   npm run dev
   ```
4. Run automated verification:
   ```bash
   npm run lint
   npm test
   npm run build
   ```

## Docker Deployment

```bash
docker compose up --build
```
