import type { FunctionComponent } from "preact";
import { useLayoutEffect, useRef } from "preact/hooks";
import { type AllowedComponentProps, type Component, type ComponentInternalInstance, type VNodeProps, createApp, getCurrentInstance, h } from "vue";

type PropsOf<C> = C extends abstract new (...args: never) => { $props: infer P } ? Omit<P, keyof VNodeProps | keyof AllowedComponentProps> : never;

/** A Vue component that a Preact page can show, taking the same props. Only while pages move to Vue. */
export function island<C extends Component>(component: C): FunctionComponent<PropsOf<C>> {
  return function Island(props) {
    const host = useRef<HTMLDivElement>(null);
    const live = useRef<{ props: object; root: ComponentInternalInstance | null }>({ props, root: null });
    useLayoutEffect(() => {
      live.current.props = props;
      // drawn now, as Preact would, so a key the page replays next reaches it with these props
      live.current.root?.update();
    });
    useLayoutEffect(() => {
      const app = createApp({
        setup() {
          live.current.root = getCurrentInstance();
          return () => h(component, live.current.props);
        },
      });
      app.mount(host.current!);
      return () => {
        live.current.root = null;
        app.unmount();
      };
    }, []);
    // its box is the Vue component's own, so layout and styles are as if Preact drew it
    return <div ref={host} style={{ display: "contents" }} />;
  };
}
