# Playing and editing games

[Open Kite Studio](https://treymun.github.io/kite-studio/) · [All nine games](../README.md#pick-a-game) · [Build a project with OpenCode](CONNECT.md)

Open the browser app while connected to the internet so it can load the games and editor. You can play, try sample chat commands and save an edited game without pairing or entering an API key. Download the HTML file before closing the tab to keep your changes and play offline.

## Try it offline

Download the [Windows client](https://github.com/treymun/kite-studio/releases/latest) and open **Kite-Studio.exe** on Windows 10 or 11 x64 with [WebView2](https://developer.microsoft.com/microsoft-edge/webview2/). Click the project name to browse the games. If you see the pairing screen, choose **Explore demos**. All nine games, their sample chat commands and the editor work without a host or API key. Choose **Appearance** to enable sound effects.

## Try your first change

1. Press **Ctrl+K** or click the project name. Type “physics” to find [**Breakwater**](https://treymun.github.io/kite-studio/#game=wreck). You can also filter the library by style or pin a favorite.
2. Open **Play guide** for controls, or **Guide** on a phone. Try sending a tower into the sea. Open **Chat** anytime to see sample requests.
3. While offline, choose **Make your own version**. Select **Moonlight** in the editor and choose **Turn on & run**. Press **Show code** to see the exact setting you changed. Undo brings it back. Press **Save** to keep your copy as a standalone HTML file.
4. For a different idea, choose **Start with a prompt**. Switch between tools or choose **Let Kite choose**. Connecting to an OpenCode host lets you build from that message.

| Change a working game | Choose a tool for your idea |
|---|---|
| [![Breakwater in the editor with Moonlight enabled](editor.png)](editor.png) | [![Planning with illustrated engine choices](planner.png)](planner.png) |

To try just the games, download **Kite-Arcade.zip** from the [latest release](https://github.com/treymun/kite-studio/releases/latest), extract it and open any game in Edge or Chrome.

## How the games work

| Choose a game | Explore its code |
|---|---|
| [![Nine games with their drawing tools and engines](games.png)](games.png) | [![How Cinder Vault handles a dash](how-it-works.png)](how-it-works.png) |

Click the project name to open **Projects → How it works**. Pick a game from the menu. All nine use JavaScript for their rules. Each lesson shows what the game engine or drawing tool handles. In **Sunset Ridge**, choose **How steering and drifting work** to jump straight to that part of the code. Each game has its own code link.

| Game | What the tool does | Try this |
|---|---|---|
| **Sunset Ridge** | Babylon.js builds the 3D road, cars and camera that follows you. | Choose **Start race**. The car accelerates for you. Steer with the arrows. Hold Space or **Drift** on a bend and release for a boost. |
| **Dead Signal** | ROT.js finds paths on a flat map. JavaScript measures the distance to each wall to draw a first-person view on Canvas 2D. | Choose **Go below**. Walk with WASD, turn with the arrows or drag, and follow the receiver to the fuses. Press Space or **Pulse** to repel the diver. Try **Quiet watch** to explore without a chase. |
| **Ember Hollow** | Phaser runs the 2D game and draws each frame. JavaScript picks weapons and rewards. | Drag or use the arrows to move. Spells fire automatically. Use Space or **Dash** to dodge and choose an upgrade between rooms. |
| **Breakwater** | Matter.js works out how blocks fall, spin and push against one another. Canvas 2D draws the result. | Tap a low support to knock the gold bells into the sea, or aim with the arrows and fire with Space. Try **Free play → Build** to stack your own tower. |
| **Clover Cove** | SVG.js draws the island as separate shapes that stay sharp at any size. | Tap a ripe crop to harvest it. Pick seeds, tap an empty plot to plant, then tap again to water. Send three boat orders to restore the lighthouse. |
| **Cinder Vault** | Three.js draws a 3D arena from your character’s point of view. | Dash into an incoming fireball to send it back. |
| **Starcatcher** | Canvas 2D draws layers of pixel art that scroll at different speeds to create depth. | Run through Stormbreak and watch the distant skyline move more slowly than the rooftops. |
| **Ink Garden** | Canvas 2D draws your brush strokes. JavaScript checks what they cross or surround. | Draw a loop around the golden koi in Ink Tide to shield it. |
| **Orbit Garden** | Three.js draws planets and rings. Canvas 2D adds surface patterns and flight markers. | Drag to turn the view, then choose **Fly** and tap a destination. |

In a lesson, **Use this prompt** opens an idea you can rewrite. **Make your own version** starts with the game's actual code. Offline, choose **Save** or press Ctrl+S to keep your edits as an HTML file. With remixing available on a live host, Kite creates a separate project without sending a model request.

## Three games to start with

| [![First-person combat in a mechanical foundry](vault-run.png)](vault-run.png) | [![A fox jumps between platforms above a city at sunset](stormbreak.png)](stormbreak.png) | [![Defending a golden koi against a shadow fish](tide.png)](tide.png) |
|---|---|---|
| **Cinder Vault** · Choose **Enter vault**. Fight through three arenas, use the blue gates and face the Warden. | **Starcatcher** · Choose **Play** for Stormbreak. Run through three regions, break the Sun Engine and race your previous fox. | **Ink Garden** · Choose **Play Ink Tide**. Protect the golden koi and fight a sea dragon. Win to unlock Hard mode. |

**Cinder Vault** uses Three.js and requires WebGL 2. Move with WASD, aim with the mouse and hold the mouse button to shoot. If the pointer stays visible, drag to aim or use the arrow keys and hold F to fire. Use Q to swap the close-range scattergun for a plasma launcher. Space jumps. Shift dashes and reflects fireballs. P pauses. Esc releases the mouse. On touch, move on the left, aim on the right and hold Fire. Select Easy for extra armor and slower enemies. Try **Low gravity** or **Overdrive** in Chat.

**Stormbreak** uses the arrow keys to run, Space to jump and X to dash. Tap jump again in the air for a second jump. Dash through guards and hit the Sun Engine when it opens. Finish a run to unlock a ghost race for this visit.

**Ink Tide** lets you swipe through shadow fish or draw a barrier in their path. Circle the koi to raise a shield. On a keyboard, press Space to slash, Q to shield or E to use a charged wave. Cut across the dragon’s red line and strike the exposed pearl. Use **Free draw** to return to your sketch.

Kite saves records on this device, including race times, dungeon scores, cleared towers and your island in Clover Cove. Replays stay in memory until the game reloads.

## More ways to play

| [![A dragon wakes over the valley](dragon-awake.png)](dragon-awake.png) | [![A whale under an aurora](whale-night.png)](whale-night.png) | [![A butterfly wearing a hand-painted design](butterfly-finish.png)](butterfly-finish.png) |
|---|---|---|
| **Star dragon** · Open the route selector under Play and pick Star dragon. Take nine stars to the blue lights, or use Help and Send. No timer. | **Whale rescue** · Tap gold pearls to guide three calves home. Choose Night flight at the reunion to fly a second route. | **Butterfly flight** · Paint and choose Fly. Visit five flowers to color your wings. Trace one continuous path for gold ribbons. Choose Draw on it to keep painting. |

| [![Orbit Garden ring flight](warp.png)](warp.png) | [![Ink Garden's final butterfly](garden.png)](garden.png) |
|---|---|
| **Orbit Garden** · Fly to six worlds, then line up eight gates in 25 seconds. Complete a clean run to race a ghost of your best flight this session. | **Ink Garden** · Trace the constellations to grow three illustrations. Draw on the final butterfly, or try vines and a kaleidoscope on a fresh canvas. |

- **Starcatcher** — In Moon meadow, use the arrow keys or drag. Pulse a red meteor in Meteor rush to turn it into fireworks. Catch 18 stars to unlock Sky ride. Chase 30 lanterns across the sky. Change the landscape with Twilight, Sunset or Aurora. Once you unlock Sky ride, choose it in the route selector or press F from the title screen.
- **Orbit Garden** — Drag to orbit the planets, then choose Fly. Tap a destination or steer with WASD. Collect three bonus stars during the survey. Return to Ring run from the orbital view after you unlock it. Press G on the race results screen for a ghost rematch after a clean finish.
- **Ink Garden** — Press V for vines, K for the kaleidoscope and P to watch your strokes grow. Try a pressure-sensitive pen. In Star Bloom you can trace the stars, tap them or press Space. Use the illustrated chooser to revisit unlocked constellations.
- **Photos** — Press C or tap the camera for a clean PNG of the game. Find Photos in Projects. Save a file, set a project cover or reopen a saved Ink Garden drawing with **Open drawing**. Very large drawings and captures during playback may be PNG only. The album holds 48 photos on this device. Export favorites before uninstalling or clearing app data.

<details>
<summary>See the other flight scenes, ghost race and kaleidoscope</summary>

| [![Moonlit village in Sky ride](sky-moon.png)](sky-moon.png) | [![Aurora above the fjord](sky-aurora.png)](sky-aurora.png) |
|---|---|
| [![Racing a ghost ship on the first gate](ghost.png)](ghost.png) | [![Eightfold ink vines](prism.png)](prism.png) |

</details>
