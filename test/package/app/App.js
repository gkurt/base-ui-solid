// Solid-only: no upstream counterpart (see ../README.md).
//
// The app the package check renders on the server and hydrates. It is written with
// `createComponent` instead of JSX so that it needs no Solid compiler: in the `compiled` mode,
// nothing in the app or the package goes through one.
import { createComponent as c } from '@solidjs/web';
import { Accordion } from '@gkurt/solid-base-ui/accordion';
import { Autocomplete } from '@gkurt/solid-base-ui/autocomplete';
import { Checkbox } from '@gkurt/solid-base-ui/checkbox';
import { Combobox } from '@gkurt/solid-base-ui/combobox';
import { Field } from '@gkurt/solid-base-ui/field';
import { Form } from '@gkurt/solid-base-ui/form';
import { Progress } from '@gkurt/solid-base-ui/progress';
import { Slider } from '@gkurt/solid-base-ui/slider';
import { Tabs } from '@gkurt/solid-base-ui/tabs';

function TabsDemo() {
  return c(Tabs.Root, {
    defaultValue: 'b',
    get children() {
      return [
        c(Tabs.List, {
          style: { position: 'relative', display: 'flex', gap: '8px' },
          get children() {
            return [
              c(Tabs.Tab, { value: 'a', style: { width: '60px' }, children: 'Tab A' }),
              c(Tabs.Tab, { value: 'b', style: { width: '80px' }, children: 'Tab B' }),
              c(Tabs.Indicator, { 'data-testid': 'indicator', renderBeforeHydration: true }),
            ];
          },
        }),
        c(Tabs.Panel, { value: 'a', children: 'Panel A' }),
        c(Tabs.Panel, { value: 'b', children: 'Panel B' }),
      ];
    },
  });
}

function FormDemo() {
  return c(Form, {
    'data-testid': 'form',
    get children() {
      return [
        c(Field.Root, {
          name: 'search',
          get children() {
            return c(Autocomplete.Root, {
              items: ['alpha', 'alpine'],
              get children() {
                return [
                  c(Autocomplete.Input, { 'data-testid': 'autocomplete' }),
                  c(Autocomplete.Portal, {
                    get children() {
                      return c(Autocomplete.Positioner, {});
                    },
                  }),
                ];
              },
            });
          },
        }),
        c(Field.Root, {
          name: 'fruit',
          get children() {
            return c(Combobox.Root, {
              items: ['Apple', 'Banana'],
              defaultValue: 'Banana',
              get children() {
                return c(Combobox.Input, { 'data-testid': 'combobox' });
              },
            });
          },
        }),
        c(Checkbox.Root, { name: 'agree', 'data-testid': 'checkbox' }),
      ];
    },
  });
}

function AccordionDemo() {
  return c(Accordion.Root, {
    get children() {
      return c(Accordion.Item, {
        value: 'one',
        get children() {
          return [
            c(Accordion.Header, {
              get children() {
                return c(Accordion.Trigger, { 'data-testid': 'accordion-trigger', children: 'One' });
              },
            }),
            c(Accordion.Panel, { 'data-testid': 'accordion-panel', children: 'Panel one' }),
          ];
        },
      });
    },
  });
}

function ValuesDemo() {
  return [
    c(Progress.Root, {
      value: 1234.5,
      max: 2000,
      'data-testid': 'progress',
      format: { maximumFractionDigits: 1 },
    }),
    c(Slider.Root, {
      defaultValue: 30,
      thumbAlignment: 'edge',
      style: { width: '100px' },
      get children() {
        return c(Slider.Control, {
          get children() {
            return c(Slider.Track, {
              get children() {
                return c(Slider.Thumb, { 'data-testid': 'thumb' });
              },
            });
          },
        });
      },
    }),
  ];
}

export function App() {
  return [c(TabsDemo, {}), c(FormDemo, {}), c(AccordionDemo, {}), c(ValuesDemo, {})];
}
