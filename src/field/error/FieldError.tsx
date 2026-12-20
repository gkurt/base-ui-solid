// Port of packages/react/src/field/error/FieldError.tsx
// Solid:
// - the element is rendered while `mounted` inside `<Show>` (upstream returns `null`), and
//   `errorRef` is released when it unmounts.
// - `lastRendered` keeps the last rendered error data (upstream: the React node), derived while
//   rendered instead of set during render; the message element is created from it.
import { createMemo, For, omit, onCleanup, Show, untrack } from 'solid-js';
import type { JSX } from '@solidjs/web';
import type { FieldRootState } from '../root/FieldRoot';
import { useFieldRootContext } from '../../internals/field-root-context/FieldRootContext';
import { fieldValidityMapping } from '../../internals/field-constants/constants';
import { useFormContext } from '../../internals/form-context/FormContext';
import type { BaseUIComponentProps } from '../../internals/types';
import type { StateAttributesMapping } from '../../internals/getStateAttributesProps';
import { useRenderElement } from '../../internals/useRenderElement';
import { useBaseUiId } from '../../internals/useBaseUiId';
import { resolveRenderedId } from '../../internals/resolveRenderedId';
import { useOpenChangeComplete } from '../../internals/useOpenChangeComplete';
import { transitionStatusMapping } from '../../internals/stateAttributesMapping';
import { useTransitionStatus } from '../../internals/useTransitionStatus';
import type { TransitionStatus } from '../../internals/useTransitionStatus';
import { getFormError } from '../utils/getFormError';
import { useFieldMessageId } from '../utils/useFieldMessageId';

const stateAttributesMapping: StateAttributesMapping<FieldErrorState> = {
  ...fieldValidityMapping,
  ...transitionStatusMapping,
};

type ErrorValue = string | string[] | null | undefined;

/**
 * An error message displayed if the field control fails validation.
 * Renders a `<div>` element.
 *
 * Documentation: [Base UI Field](https://base-ui.com/react/components/field)
 */
export function FieldError(componentProps: FieldError.Props): JSX.Element {
  const defaultId = useBaseUiId(() => componentProps.id);

  const fieldRootContext = useFieldRootContext(false);
  const fieldState = fieldRootContext.state;

  const formContext = useFormContext();

  const formError = () => getFormError(formContext.errors, fieldRootContext.name);
  const hasSpecificMatch = () => typeof componentProps.match === 'string';

  const rendered = createMemo(() => {
    const match = componentProps.match;
    const validityData = fieldRootContext.validityData;
    return (
      match === true ||
      (!fieldState.disabled &&
        (typeof match === 'string'
          ? Boolean(validityData.state[match])
          : !!formError() || validityData.state.valid === false))
    );
  });

  const { mounted, transitionStatus, setMounted } = useTransitionStatus(rendered);

  // Resolve only while mounted: unwrapping a pending lazy render element suspends.
  const id = () =>
    mounted() ? resolveRenderedId(componentProps, defaultId()) || undefined : undefined;

  useFieldMessageId(() => (rendered() ? id() : undefined));

  const errorRef = { current: null as HTMLDivElement | null };

  const error = createMemo((): ErrorValue => {
    const validityData = fieldRootContext.validityData;
    let currentError: ErrorValue = validityData.error;
    const currentFormError = formError();
    if (!hasSpecificMatch() && currentFormError) {
      currentError = currentFormError;
    } else if (validityData.errors.length > 1) {
      currentError = validityData.errors;
    }
    return currentError;
  });

  const errorKey = (value: ErrorValue) => (Array.isArray(value) ? JSON.stringify(value) : value);

  const lastRendered = createMemo(
    (prev?: [key: string | null | undefined, message: ErrorValue]) => {
      const previous = prev ?? [null, null];
      const currentError = error();
      const key = errorKey(currentError);
      if (rendered() && key !== previous[0]) {
        return [key, currentError] as [string | null | undefined, ErrorValue];
      }
      return previous;
    },
  );

  useOpenChangeComplete({
    get open() {
      return rendered();
    },
    ref: errorRef,
    onComplete() {
      // Solid: may run inside an effect callback, so the read is untracked.
      if (!untrack(rendered)) {
        setMounted(false);
      }
    },
  });

  // Solid: a plain object of getters (cheaper than a `merge` view over the field's state).
  const state: FieldErrorState = {
    get disabled() {
      return fieldState.disabled;
    },
    get touched() {
      return fieldState.touched;
    },
    get dirty() {
      return fieldState.dirty;
    },
    get valid() {
      return fieldState.valid;
    },
    get filled() {
      return fieldState.filled;
    },
    get focused() {
      return fieldState.focused;
    },
    get transitionStatus() {
      return transitionStatus();
    },
  };

  return (
    <Show when={mounted()}>
      {(_mounted) => {
        onCleanup(() => {
          errorRef.current = null;
        });

        // Solid: `children` is an accessor so the spread re-inserts the message when it changes.
        const errorMessage = createMemo(() =>
          renderErrorMessage(rendered() ? error() : lastRendered()[1]),
        );

        // Solid: the element props are created when the error mounts (most errors never do).
        const elementProps = omit(componentProps, 'render', 'id', 'class', 'match', 'style');

        return useRenderElement('div', componentProps, {
          ref: (el: HTMLDivElement) => {
            errorRef.current = el;
          },
          state,
          props: [
            {
              get id() {
                return id();
              },
              children: errorMessage,
            },
            elementProps,
          ],
          stateAttributesMapping,
        });
      }}
    </Show>
  );
}

function renderErrorMessage(error: ErrorValue): JSX.Element {
  if (Array.isArray(error)) {
    return error.length > 1 ? (
      <ul>
        <For each={error}>{(message) => <li>{message}</li>}</For>
      </ul>
    ) : (
      error[0]
    );
  }
  return error;
}

export interface FieldErrorState extends FieldRootState {
  /**
   * The transition status of the component.
   */
  transitionStatus: TransitionStatus;
}

export interface FieldErrorProps extends BaseUIComponentProps<'div', FieldErrorState> {
  /**
   * Solid: narrowed from the JSX attribute type (which also accepts `false`).
   */
  id?: string | undefined;
  /**
   * Determines whether to show the error message according to the field's
   * [ValidityState](https://developer.mozilla.org/en-US/docs/Web/API/ValidityState).
   * Specifying `true` will always show the error message, and lets external libraries
   * control the visibility.
   */
  match?: boolean | keyof ValidityState | undefined;
}

export namespace FieldError {
  export type State = FieldErrorState;
  export type Props = FieldErrorProps;
}
