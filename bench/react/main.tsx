import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { installHarness, runOp } from '../shared/harness';
import { TableScenario } from './scenarios/table';
import { ComboboxScenario } from './scenarios/combobox';
import { FormScenario } from './scenarios/form';
import { OverlaysScenario } from './scenarios/overlays';
import { MicroScenario } from './scenarios/micro';
import '../shared/styles.css';

const scenarios: Record<string, React.ComponentType<{ n?: number; c?: number }>> = {
  table: TableScenario,
  combobox: ComboboxScenario,
  form: FormScenario,
  overlays: OverlaysScenario,
  micro: MicroScenario,
};

const root = createRoot(document.getElementById('app')!);
let key = 0;

installHarness({
  framework: 'react',
  mount(scenario, params) {
    const Scenario = scenarios[scenario];
    key += 1;
    root.render(<Scenario key={key} {...params} />);
  },
  unmount() {
    root.render(null);
  },
  op: runOp,
});
