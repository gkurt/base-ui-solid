import type { JSX } from '@solidjs/web';
import { render } from '@solidjs/web';
import { installHarness, runOp } from '../shared/harness';
import { TableScenario } from './scenarios/table';
import { ComboboxScenario } from './scenarios/combobox';
import { FormScenario } from './scenarios/form';
import { OverlaysScenario } from './scenarios/overlays';
import { MicroScenario } from './scenarios/micro';
import '../shared/styles.css';

const scenarios: Record<string, (props: { n?: number; c?: number }) => JSX.Element> = {
  table: TableScenario,
  combobox: ComboboxScenario,
  form: FormScenario,
  overlays: OverlaysScenario,
  micro: MicroScenario,
};

const container = document.getElementById('app')!;
let dispose: (() => void) | null = null;

installHarness({
  framework: 'solid',
  mount(scenario, params) {
    dispose?.();
    const Scenario = scenarios[scenario];
    dispose = render(() => <Scenario {...params} />, container);
  },
  unmount() {
    dispose?.();
    dispose = null;
  },
  op: runOp,
});
