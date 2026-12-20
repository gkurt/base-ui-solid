// Port of packages/react/src/internals/getStateAttributesProps.ts
// Solid: the state is often a proxy (`merge`d state, a store's state), where `for...in` asks each
// key's descriptor and the prototype as well. Its own keys are listed with `ownKeys` alone, as
// Solid's own spread does; plain objects keep `for...in`.
import { $PROXY } from 'solid-js';

export type StateAttributesMapping<State> = {
  [Property in keyof State]?: (state: State[Property]) => Record<string, string> | null;
};

export function getStateAttributesProps<State extends Record<string, any>>(
  state: State,
  customMapping?: StateAttributesMapping<State>,
) {
  const props: Record<string, string> = {};

  if ((state as any)[$PROXY] !== undefined) {
    const keys = Reflect.ownKeys(state);
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      if (typeof key === 'string') {
        addStateAttribute(props, state, key as keyof State & string, customMapping);
      }
    }
    return props;
  }

  /* eslint-disable-next-line guard-for-in */
  for (const key in state) {
    addStateAttribute(props, state, key, customMapping);
  }

  return props;
}

// Solid: the loop body, shared by both key walks.
function addStateAttribute<State extends Record<string, any>>(
  props: Record<string, string>,
  state: State,
  key: keyof State & string,
  customMapping?: StateAttributesMapping<State>,
) {
  const value = state[key];

  if (customMapping?.hasOwnProperty(key)) {
    const customProps = customMapping[key]!(value);
    if (customProps != null) {
      Object.assign(props, customProps);
    }

    return;
  }

  if (value) {
    props[`data-${key.toLowerCase()}`] = value === true ? '' : value.toString();
  }
}
