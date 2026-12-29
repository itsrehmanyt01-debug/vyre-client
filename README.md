# VYRE CLIENT

A cross-platform Minecraft Java launcher project for Android, Windows and Linux.

## Current milestone
This repository starts with the VYRE interface and app shell. It is not yet a game-launching engine: Minecraft downloads, Microsoft authentication, Java runtime management, loader installation and native launch integration are separate milestones and must be implemented and tested per platform.

## Development
- Node.js 20+
- `npm install`
- `npm run dev`

## Build
- `npm run build`

## Planned milestones
1. Responsive launcher UI and settings persistence.
2. Version manifest and version selection.
3. Java runtime provisioning and game file downloads.
4. Fabric/Forge/NeoForge/Quilt installation with compatibility checks.
5. Microsoft account authentication and offline profiles.
6. Android, Windows and Linux native launch adapters.
7. Modrinth integration, modpacks, resource packs and shaders.
8. Performance profiles with clear compatibility and no fake FPS promises.

## Safety
Never commit access tokens, OAuth secrets, Firebase private credentials or personal account data.