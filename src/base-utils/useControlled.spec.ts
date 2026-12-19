// Port of packages/utils/src/useControlled.spec.ts
// Solid: `controlled` is an accessor, the value is an `Accessor`, and the setter takes a value or
// an updater (upstream's `React.Dispatch<React.SetStateAction<T>>`).
import type { Accessor } from 'solid-js';
import { expectType } from './testUtils';
import { useControlled } from './useControlled';

type SetStateAction<T> = T | ((prev: T) => T);

function AcceptsOptionalDefault(props: { open?: boolean; defaultOpen?: boolean }) {
  const [open, setOpen] = useControlled({
    controlled: () => props.open,
    default: props.defaultOpen,
    name: 'Popup',
  });

  expectType<Accessor<boolean | undefined>, typeof open>(open);
  expectType<(value: SetStateAction<boolean | undefined>) => void, typeof setOpen>(setOpen);
}

function AcceptsDefinedDefault(props: { open?: boolean }) {
  const [open, setOpen] = useControlled({
    controlled: () => props.open,
    default: false,
    name: 'Popup',
  });

  expectType<Accessor<boolean>, typeof open>(open);
  expectType<(value: SetStateAction<boolean>) => void, typeof setOpen>(setOpen);
}

function AcceptsOptionalDefaultWithExplicitType(props: { open?: boolean; defaultOpen?: boolean }) {
  const [open, setOpen] = useControlled<boolean>({
    controlled: () => props.open,
    default: props.defaultOpen,
    name: 'Popup',
  });

  expectType<Accessor<boolean | undefined>, typeof open>(open);
  expectType<(value: SetStateAction<boolean | undefined>) => void, typeof setOpen>(setOpen);
}

function AcceptsDefinedDefaultWithExplicitType(props: { open?: boolean }) {
  const [open, setOpen] = useControlled<boolean>({
    controlled: () => props.open,
    default: false,
    name: 'Popup',
  });

  expectType<Accessor<boolean>, typeof open>(open);
  expectType<(value: SetStateAction<boolean>) => void, typeof setOpen>(setOpen);
}

void AcceptsOptionalDefault;
void AcceptsDefinedDefault;
void AcceptsOptionalDefaultWithExplicitType;
void AcceptsDefinedDefaultWithExplicitType;
