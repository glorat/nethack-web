import type { FunctionComponent } from "preact";
import { useLayoutEffect, useRef } from "preact/hooks";
import { type AllowedComponentProps, type Component, type VNodeProps, createApp, h, shallowReactive } from "vue";

type PropsOf<C> = C extends abstract new (...args: never) => { $props: infer P } ? Omit<P, keyof VNodeProps | keyof AllowedComponentProps> : never;

/** A Vue component that a Preact page can show, taking the same props. Only while pages move to Vue. */
export function island<C extends Component>(component: C): FunctionComponent<PropsOf<C>> {
  return function Island(props) {
    const host = useRef<HTMLDivElement>(null);
    const live = useRef(shallowReactive<Record<string, unknown>>({ ...props }));
    useLayoutEffect(() => {
      for (const key of Object.keys(live.current)) if (!(key in props)) delete live.current[key];
      Object.assign(live.current, props);
    });
    useLayoutEffect(() => {
      const app = createApp({ render: () => h(component, live.current) });
      app.mount(host.current!);
      return () => app.unmount();
    }, []);
    // its box is the Vue component's own, so layout and styles are as if Preact drew it
    return <div ref={host} style={{ display: "contents" }} />;
  };
}
