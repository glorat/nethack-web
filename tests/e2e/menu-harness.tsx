import { createApp, h } from "vue";
import MenuDialog from "../../src/ui/dialogs/MenuDialog.vue";
import type { MenuHow, MenuItem, MenuSelection } from "../../src/protocol";

/** Mounts the real menu component for a request from the real core, for browser tests. */
export function mountMenu(request: { how: MenuHow; prompt: string; items: MenuItem[]; unlisted: string }) {
  const root = document.createElement("div");
  root.id = "qa-menu";
  document.body.append(root);
  const sheet = { image: new Image(), width: 32, height: 32, columns: 1 };
  const app = createApp({
    render: () =>
      h(MenuDialog, {
        ...request,
        sheet,
        onDone: (selection: MenuSelection[] | null) => {
          (window as unknown as { __qaSelection: unknown }).__qaSelection = selection;
          app.unmount();
          root.remove();
        },
      }),
  });
  app.mount(root);
}
