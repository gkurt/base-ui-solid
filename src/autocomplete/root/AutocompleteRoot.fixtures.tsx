// Solid-only: server-rendered components for AutocompleteRoot.test.tsx (see
// test/ssr/ssrFixturesPlugin.ts).
import { Autocomplete } from '..';
import { Field } from '../../field';
import { Form } from '../../form';
import { Input } from '../../input';

const ITEMS = ['alpha', 'alpine'];

function Items() {
  return (
    <Autocomplete.List>
      {(item: string) => <Autocomplete.Item value={item}>{item}</Autocomplete.Item>}
    </Autocomplete.List>
  );
}

export function InlineAutocompleteForm() {
  return (
    <Form>
      <Field.Root name="search">
        <Autocomplete.Root items={ITEMS} inline>
          <Autocomplete.Input data-testid="input" />
          <Items />
        </Autocomplete.Root>
      </Field.Root>
      <button type="submit">Submit</button>
    </Form>
  );
}

export function OutsidePopupAutocompleteForm() {
  return (
    <Form>
      <Field.Root name="search">
        <Autocomplete.Root items={ITEMS}>
          <Autocomplete.InputGroup>
            <Autocomplete.Input data-testid="input" />
            <Autocomplete.Trigger>Open</Autocomplete.Trigger>
          </Autocomplete.InputGroup>
          <Autocomplete.Portal>
            <Autocomplete.Positioner>
              <Autocomplete.Popup>
                <Items />
              </Autocomplete.Popup>
            </Autocomplete.Positioner>
          </Autocomplete.Portal>
        </Autocomplete.Root>
      </Field.Root>
      <button type="submit">Submit</button>
    </Form>
  );
}

export function PopupInputAutocompleteForm() {
  return (
    <Form>
      <Field.Root name="search">
        <Autocomplete.Root items={ITEMS} defaultValue="alpha">
          <Autocomplete.Trigger>
            <Autocomplete.Value />
          </Autocomplete.Trigger>
          <Autocomplete.Portal>
            <Autocomplete.Positioner>
              <Autocomplete.Popup>
                <Autocomplete.Input
                  render={(props) => <Input {...(props as any)} data-testid="input" />}
                />
                <Items />
              </Autocomplete.Popup>
            </Autocomplete.Positioner>
          </Autocomplete.Portal>
        </Autocomplete.Root>
      </Field.Root>
      <button type="submit">Submit</button>
    </Form>
  );
}
