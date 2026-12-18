# Browser test page

`index.html` + `harness.js` stand in for Scriptable's APIs so `../random-game.js` can run in a browser.
Serve the **repo root** (the page loads the script from the parent folder), then open `dev/index.html`:

    python3 -m http.server 8765      # from the repo root
    open http://localhost:8765/dev/

The dropdowns fake the weekday or game state; **Re-roll** picks again. Layout only approximates iOS.
