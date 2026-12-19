# Tablet support

For anyone making the game play on tablets: what's still to do, and what isn't supported.

The aim is a game that plays on an iPad or similar tablet in landscape, by touch alone or with a keyboard. In landscape every iPad is at least 1133px wide, so it gets the desktop layout, inventory sidebar included. Nothing has been tried on a real device yet.

## To do

- [ ] **Every prompt gets a dialog, on desktop as well.**
  - This includes the prompts with no answer list or more than nine answers, which Cocoa asks in the message window.
  - "Press a key" prompts (`#adjust`, the crystal ball, `&`) have a Cancel button, but still need a way to answer by touch, such as a one-character field that brings up the on-screen keyboard. Whether iOS's on-screen keyboard sends key events the dialog can read needs a device.
- [ ] **A long press on the map does what a right-click does**: the context menu with the wiki search.
  - iOS Safari doesn't send `contextmenu` for a long press, so it needs its own timer on touch pointer events.
  - The timer must be cancelled when the finger moves or a second finger joins, so panning and pinching still work.
  - The tap that ends a long press must not also reach the core as a click, or the hero moves.
  - It must not affect the mouse, so check `pointerType`.
- [ ] **Bigger equipment slots on a touch screen.** They stay 32px, under Apple's 44px minimum that buttons and menu rows meet, as making them bigger means laying out the top bar again.
- [ ] **A count before a command** (`n20s`, search 20 turns) by touch. Not a priority, as the toolbar's Search and Rest cover the common cases.

### Check on a device

- [ ] **Storage:** Safari deletes a site's stored data after 7 days without a visit, unless the site is on the Home Screen. Offline games and the options file would be lost.
  - Find out whether that applies here.
  - If it does, decide between asking players to add it to the Home Screen and relying on online mode's server copy.
- [ ] **Wasm on iOS Safari:** memory, and the speed of ASYNCIFY, on a long game and a long replay.
- [ ] **The on-screen keyboard:** whether it covers the dialog that opened it.
- [ ] **A pinch on the map** zooms the map and not the page.

## Not supported

- **Phones, and portrait on a tablet.** Below 900px the inventory sidebar is hidden, and the map sits in a corner. The homes say so before a game (`docs/design-system.md`, Layout).
- **Map tooltips by touch.**
