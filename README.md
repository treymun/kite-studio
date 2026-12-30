<h1 align="center"><img src="web/kite.svg" width="35" alt=""> Kite Studio</h1>

<p align="center">Remix nine games in your browser. Connect a Windows PC to build games and apps with OpenCode.</p>

<p align="center">
  <strong><a href="https://treymun.github.io/kite-studio/">Open browser app</a></strong>
  &nbsp; · &nbsp; <a href="https://github.com/treymun/kite-studio/releases/latest">Downloads</a>
  &nbsp; · &nbsp; <a href="windows/HOST.md">Host setup</a>
</p>

[![Breakwater in Kite Studio with the code on the left and a moonlit harbor on the right. Open the game to try it.](docs/editor.png)](https://treymun.github.io/kite-studio/#game=wreck)

## Light up the harbor

1. Open [**Breakwater**](https://treymun.github.io/kite-studio/#game=wreck) and choose **Make your own version** in the play guide.
2. Pick **Moonlight** and choose **Turn on & run**. Watch the harbor change, then choose **Show code** to see how it works.
3. Choose **Save** to download your game as a single HTML file. Open it in a browser to play offline.

The games, editor and sample chat commands work without a host or API key. Save your edits before you close the tab.

## Pick a game

Choose a cover to play. In Kite, open **Projects → How it works** to see what each engine does and jump to the code for a move like drifting or dashing.

<table>
  <tr>
    <td width="33%" align="center" valign="top">
      <a href="https://treymun.github.io/kite-studio/#game=ridge"><img src="web/ridge.jpg" alt="Drifting past palm trees at sunset" width="288"><br><strong>Sunset Ridge</strong></a><br>
      Babylon.js
    </td>
    <td width="33%" align="center" valign="top">
      <a href="https://treymun.github.io/kite-studio/#game=sample"><img src="web/sample.jpg" alt="A fox leaping across the rooftops" width="288"><br><strong>Starcatcher</strong></a><br>
      Canvas 2D
    </td>
    <td width="33%" align="center" valign="top">
      <a href="https://treymun.github.io/kite-studio/#game=farm"><img src="web/farm.jpg" alt="An island farm with a windmill and a white cottage" width="288"><br><strong>Clover Cove</strong></a><br>
      SVG.js
    </td>
  </tr>
  <tr>
    <td width="33%" align="center" valign="top">
      <a href="https://treymun.github.io/kite-studio/#game=vault"><img src="web/vault.jpg" alt="A mechanical guard in the foundry" width="288"><br><strong>Cinder Vault</strong></a><br>
      Three.js
    </td>
    <td width="33%" align="center" valign="top">
      <a href="https://treymun.github.io/kite-studio/#game=ink"><img src="web/ink.jpg" alt="A golden koi escaping a sea dragon" width="288"><br><strong>Ink Garden</strong></a><br>
      Canvas 2D
    </td>
    <td width="33%" align="center" valign="top">
      <a href="https://treymun.github.io/kite-studio/#game=orbit"><img src="web/orbit.jpg" alt="A whale gliding under a ringed planet" width="288"><br><strong>Orbit Garden</strong></a><br>
      Three.js
    </td>
  </tr>
  <tr>
    <td width="33%" align="center" valign="top">
      <a href="https://treymun.github.io/kite-studio/#game=ember"><img src="web/ember.jpg" alt="A spellcaster facing a dungeon guardian" width="288"><br><strong>Ember Hollow</strong></a><br>
      Phaser
    </td>
    <td width="33%" align="center" valign="top">
      <a href="https://treymun.github.io/kite-studio/#game=signal"><img src="web/signal.jpg" alt="A diver patrolling a flooded corridor" width="288"><br><strong>Dead Signal</strong></a><br>
      ROT.js
    </td>
    <td width="33%" align="center" valign="top">
      <a href="https://treymun.github.io/kite-studio/#game=wreck"><img src="web/wreck.jpg" alt="A tower of gold bells in the harbor" width="288"><br><strong>Breakwater</strong></a><br>
      Matter.js
    </td>
  </tr>
</table>

[Controls, alternate routes and drawing tools](docs/PLAY.md) · [Artwork and library credits](ARTWORK.md#game-artwork)

## Build a game or app from a prompt

Choose **Start with a prompt** in the play guide. Try different controls and cameras, then describe what you want to build.

> Make a sailing game where I deliver mail to three lighthouses. Let me steer by tapping the water.

For live changes, [set up Kite Host on a Windows PC](windows/HOST.md) and keep it running. OpenCode works on the host while you play and inspect the result from your device.

- **On the host** choose OpenAI, Claude or OpenCode Go, pick a model and set a daily limit. [Host controls](controller/README.md) explain reasoning levels, optional images and approvals.
- **In the browser** choose **Connect to host** and enter the [remote host’s HTTPS address and one-time code](docs/CONNECT.md#pair-a-browser). Reloading the tab requires a new code. For older hosts, use the [downloadable client](https://github.com/treymun/kite-studio/releases/latest).
- **In the project** describe a change, try it in **Preview** and use **Version history** to revisit earlier builds.

Keep API keys on the host. Only pair people you trust. Live requests may incur charges, and shell commands you approve run with your Windows account’s permissions.

[Pairing and live projects](docs/CONNECT.md) · [Windows client](windows/README.md) · [Experimental Android app](android/tools/README.md) · [Build and test](docs/CONNECT.md#build-and-verify)
