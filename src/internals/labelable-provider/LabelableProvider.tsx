// Port of packages/react/src/internals/labelable-provider/LabelableProvider.tsx
// Solid: state lives in signals; the context value exposes the changing fields as getters.
// `getDescriptionProps` returns live props (built with `mergeProps`) instead of a copy.
// `messageIds` also includes the ids registered with the Solid-only `registerMessageId`.
import { createMemo, type Accessor } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { signal } from '../../base-utils/signal';
import { mergeProps } from '../../merge-props';
import type { HTMLProps } from '../types';
import { useBaseUiId } from '../useBaseUiId';
import { LabelableContext, useLabelableContext } from './LabelableContext';
import { registerAfterHydration } from '../../utils/ssr';

export const LabelableProvider = function LabelableProvider(props: LabelableProvider.Props) {
  // Solid: the generated id is fixed at setup.
  const defaultId = useBaseUiId()();

  const [controlIdState, setControlIdState] = signal<string | null | undefined>(defaultId);
  const [labelId, setLabelId] = signal<string | undefined>();
  const [messageIdsState, setMessageIds] = signal<string[]>([]);
  // Solid-only: messages register their id as a source (see `registerMessageId` in
  // `LabelableContext`) and the ids are derived from the registrations, in registration order,
  // after any set with `setMessageIds`.
  const [messageSources, setMessageSources] = signal<Accessor<string | undefined>[]>([]);
  const messageIds = createMemo(
    () => {
      const ids = messageIdsState().slice();
      for (const source of messageSources()) {
        const id = source();
        if (id) {
          ids.push(id);
        }
      }
      return ids;
    },
    { equals: (a, b) => a.length === b.length && a.every((id, index) => id === b[index]) },
  );
  const registerMessageId = (source: Accessor<string | undefined>) =>
    registerAfterHydration(() => {
      setMessageSources((sources) => [...sources, source]);
      return () => {
        setMessageSources((sources) => sources.filter((item) => item !== source));
      };
    });

  // `undefined` only survives until the React 17 fallback id is assigned. Do not use `??`:
  // `null` deliberately suppresses `htmlFor`.
  const controlId = () => {
    const state = controlIdState();
    return state === undefined ? defaultId : state;
  };

  const registrationsRef = { current: new Map<symbol, string | null>() };

  const parentContext = useLabelableContext();

  const registerControlId = (source: symbol, nextId: string | null | undefined) => {
    const registrations = registrationsRef.current;

    if (nextId === undefined) {
      registrations.delete(source);
    } else {
      registrations.set(source, nextId);
    }

    setControlIdState((prev) => {
      if (registrations.size === 0) {
        // A hidden subtree (React Activity, a re-suspending Suspense) destroys effects but keeps
        // its DOM, so preserve its selected control.
        return prev;
      }

      let nextControlId: string | null | undefined;

      for (const id of registrations.values()) {
        // Keep the current selection while it is still registered, so rapid unmount/remount
        // cycles don't churn it.
        if (id === prev) {
          return prev;
        }

        if (nextControlId === undefined) {
          nextControlId = id;
        }
      }

      return nextControlId;
    });
  };

  const resetControlId = () => {
    if (registrationsRef.current.size === 0) {
      setControlIdState(defaultId);
    }
  };

  const getDescriptionProps = (externalProps: HTMLProps): HTMLProps =>
    mergeProps<HTMLProps>(externalProps, {
      get 'aria-describedby'() {
        const ids = externalProps['aria-describedby']
          ? externalProps['aria-describedby'].split(' ')
          : [];
        ids.push(...parentContext.messageIds, ...messageIds());

        return Array.from(new Set(ids)).join(' ') || undefined;
      },
    });

  const contextValue: LabelableContext = {
    get controlId() {
      return controlId();
    },
    registerControlId,
    resetControlId,
    get labelId() {
      return labelId();
    },
    setLabelId,
    get messageIds() {
      return messageIds();
    },
    setMessageIds,
    registerMessageId,
    getDescriptionProps,
  };

  return <LabelableContext value={contextValue}>{props.children}</LabelableContext>;
};

export interface LabelableProviderState {}

export interface LabelableProviderProps {
  children?: JSX.Element;
}

export namespace LabelableProvider {
  export type State = LabelableProviderState;
  export type Props = LabelableProviderProps;
}
