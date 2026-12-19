@echo off
rem Builds js/game3d.js (Range Run's 3D world) from src/game3d.js, bundled with the parts of three.js it uses
rem (vendor/three, MIT licence). Uses the esbuild that comes with the community server's tools
rem (run "npm install" in community\ once if it's missing).
"%~dp0..\community\node_modules\.bin\esbuild.cmd" "%~dp0..\src\game3d.js" --bundle --format=esm --minify --legal-comments=none ^
  --banner:js="/* (c) 2026 VoltYonder. All rights reserved. Range Run 3D (built from src/game3d.js). Includes three.js, (c) 2010-2026 three.js authors, MIT licence: vendor/three/LICENSE */" ^
  --outfile="%~dp0..\js\game3d.js"
