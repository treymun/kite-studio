# Working on Kite Studio

## Design rule

Keep Kite distinctive, calm, and useful. Avoid the generic AI dashboard look. Apply this to the Windows host, web client, setup screens, and sample projects.

- Let the fox and kite own the opening scene. In the workspace, the project gets the most space and color. Reserve artwork for places where it identifies a choice or illustrates an idea.
- Use plain surfaces, restrained separators, aligned type, and a single obvious next action. Remove duplicate headings, stacked cards, decorative gradients, glowing controls, sparkle icons, and badges that repeat visible text.
- Give controls specific names and tooltips. Show useful states for offline, building, disconnected, empty, and failed requests. Keep instructions short and concrete.
- Check real screenshots at desktop and narrow widths, light and dark, with long titles. Exercise keyboard focus, pointer, touch targets, and reduced motion. Preserve the preview when a user inspects code.

## Changes and releases

- Keep API keys, pairing details, device state, installed copies, and personal builds out of version control and public artifacts. Use synthetic data in screenshots.
- Keep remote previews sandboxed. Test providers with local fixtures unless live usage was requested. Never silently fall back to a billable provider.
- Run the relevant tests in `test/` and the Windows verification scripts before a release. Build public packages from a clean checkout.
